import { execFile } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import { promisify } from 'node:util';
import { AGENTS } from './agents.mjs';
import { updateInstalledSkills } from './config.mjs';

export const DEFAULT_SKILL = 'LuluLab-Remix-Video';
export const OFFICIAL_SKILLS = [
  DEFAULT_SKILL,
  'LuluLab-Product-Video',
  'LuluLab-Product-Image',
  'LuluLab-Product-Image-Recreation',
  'LuluLab-Video-Translate',
  'Lululab-brand-ad',
  'Lululab-local-store',
  'Lululab-video-generation',
  'Lululab-image-generation',
  'Lululab-video-enhance',
  'Lululab-video-subtitle-remover',
  'Lululab-video-watermark-remover',
];

const legacyRemix = 'LuluLab-Recreate-Video';
const officialRepo = 'LuluLab-Skills';
const run = promisify(execFile);
const excluded = name => ['.git', '.ds_store'].includes(name.toLowerCase());

export function findSkill(name) {
  const key = name.toLowerCase();
  return key === legacyRemix.toLowerCase()
    ? DEFAULT_SKILL
    : OFFICIAL_SKILLS.find(skill => skill.toLowerCase() === key);
}

async function entryAt(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

async function githubFetch(url, accept) {
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: accept, 'User-Agent': 'lululab-cli' },
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error('Could not reach GitHub to download LuluLab Skills.');
  }
  if (response.ok || response.status === 404) return response;
  await response.body?.cancel();
  throw new Error(`GitHub download failed (HTTP ${response.status}).`);
}

function contentsUrl(repo, path) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/LuluLab-AI/${repo}/contents/${encoded}?ref=main`;
}

function skillPaths(name, standalone) {
  const names = name === DEFAULT_SKILL ? [name, legacyRemix] : [name];
  const paths = names.flatMap(folder => [folder, `skills/${folder}`]);
  return standalone ? [...paths, ''] : paths;
}

function safeFilename(name) {
  return typeof name === 'string' && name !== '.' && name !== '..' &&
    !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) && name.length > 0;
}

async function downloadContents(repo, path, destination, entries) {
  if (!entries) {
    const response = await githubFetch(contentsUrl(repo, path), 'application/vnd.github+json');
    if (response.status === 404) {
      await response.body?.cancel();
      return false;
    }
    entries = await response.json();
  }
  if (!Array.isArray(entries)) return false;

  await mkdir(destination, { recursive: true });
  for (const entry of entries) {
    if (!safeFilename(entry.name)) throw new Error('GitHub returned an invalid skill filename.');
    if (excluded(entry.name)) continue;
    const child = join(destination, entry.name);
    if (entry.type === 'dir') {
      const childPath = [path, entry.name].filter(Boolean).join('/');
      if (!await downloadContents(repo, childPath, child)) {
        throw new Error('A skill folder disappeared from GitHub during download.');
      }
      continue;
    }
    if (entry.type !== 'file' || !entry.download_url) {
      throw new Error('GitHub returned an unsupported skill file.');
    }
    const url = new URL(entry.download_url);
    if (url.origin !== 'https://raw.githubusercontent.com') {
      throw new Error('GitHub returned an unexpected file download URL.');
    }
    const response = await githubFetch(url, 'application/octet-stream');
    if (response.status === 404) {
      await response.body?.cancel();
      throw new Error('A skill file disappeared from GitHub during download.');
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(child, {
      flags: 'wx',
      mode: entry.name.endsWith('.sh') ? 0o755 : 0o644,
    }));
  }
  return true;
}

async function findViaContents(repo, paths, destination) {
  for (const path of paths) {
    const response = await githubFetch(contentsUrl(repo, path), 'application/vnd.github+json');
    if (response.status === 404) {
      await response.body?.cancel();
      continue;
    }
    const entries = await response.json();
    if (!Array.isArray(entries) || !entries.some(entry => entry.name === 'SKILL.md' && entry.type === 'file')) {
      continue;
    }
    await downloadContents(repo, path, destination, entries);
    return destination;
  }
  return null;
}

async function downloadArchive(repo, workspace) {
  const url = `https://codeload.github.com/LuluLab-AI/${repo}/tar.gz/refs/heads/main`;
  const response = await githubFetch(url, 'application/octet-stream');
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }

  const archive = join(workspace, `${repo}.tar.gz`);
  const destination = join(workspace, repo);
  await mkdir(destination);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive, { flags: 'wx' }));
  try {
    await run('tar', ['-xzf', archive, '-C', destination]);
  } catch {
    throw new Error(`Could not extract the official ${repo} archive with tar.`);
  }
  const folders = await readdir(destination, { withFileTypes: true });
  if (folders.length !== 1 || !folders[0].isDirectory()) {
    throw new Error(`Unexpected archive layout for ${repo}.`);
  }
  return join(destination, folders[0].name);
}

async function findInArchive(root, paths) {
  for (const path of paths) {
    if (path.startsWith('skills/') && !(await entryAt(join(root, 'skills')))?.isDirectory()) continue;
    const candidate = join(root, path);
    if ((await entryAt(candidate))?.isDirectory() &&
        (await entryAt(join(candidate, 'SKILL.md')))?.isFile()) {
      return candidate;
    }
  }
  return null;
}

async function createSkillDownloader(workspace) {
  let hasTar = true;
  try {
    await run('tar', ['--version']);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EACCES') {
      // Some tar implementations do not support --version.
      if (typeof error.code !== 'number') throw error;
    } else {
      hasTar = false;
    }
  }

  const archives = new Map();
  return async (name, preferCollection) => {
    const repositories = name === DEFAULT_SKILL
      ? (preferCollection ? [officialRepo, DEFAULT_SKILL] : [DEFAULT_SKILL, officialRepo])
      : [officialRepo];

    for (const repo of repositories) {
      const paths = skillPaths(name, repo !== officialRepo);
      if (hasTar) {
        if (!archives.has(repo)) archives.set(repo, await downloadArchive(repo, workspace));
        const root = archives.get(repo);
        const source = root && await findInArchive(root, paths);
        if (source) return source;
      } else {
        const source = await findViaContents(repo, paths, join(workspace, name));
        if (source) return source;
      }
    }
    throw new Error(`The official repositories do not contain ${name}.`);
  };
}

async function installSkill(source, name, skillsDir, commit) {
  const target = join(skillsDir, name);
  await mkdir(skillsDir, { recursive: true });
  const workspace = await mkdtemp(join(skillsDir, '.lululab-install-'));
  const staged = join(workspace, 'new');
  const backup = join(workspace, 'previous');
  let previousMoved = false;
  let published = false;
  let recoveryRequired = false;
  try {
    await cp(source, staged, {
      recursive: true,
      filter: async path => {
        if (excluded(basename(path))) return false;
        const entry = await lstat(path);
        if (!entry.isDirectory() && !entry.isFile()) {
          throw new Error(`The ${name} package contains an unsupported file type.`);
        }
        return true;
      },
    });
    if (await entryAt(target)) {
      await rename(target, backup);
      previousMoved = true;
    }
    await rename(staged, target);
    published = true;
    await commit({ name, path: target, installedAt: new Date().toISOString() });
  } catch (error) {
    try {
      if (published) await rename(target, staged);
      if (previousMoved) {
        await rename(backup, target);
      }
    } catch {
      recoveryRequired = true;
      throw new Error(`Could not restore ${target}. Check the installation files in ${workspace}.`);
    }
    throw error;
  } finally {
    if (!recoveryRequired) {
      await rm(workspace, { recursive: true, force: true });
    }
  }
}

async function installTargets(selectTargets, preferCollection) {
  return updateInstalledSkills(async (installed, save) => {
    const targets = selectTargets(installed);
    if (!targets.length) return [];

    const workspace = await mkdtemp(join(tmpdir(), 'lululab-cli-'));
    try {
      const download = await createSkillDownloader(workspace);
      const sources = new Map();
      for (const { name } of targets) {
        if (!sources.has(name)) sources.set(name, await download(name, preferCollection));
      }

      const results = [];
      for (const { name, skillsDir } of targets) {
        await installSkill(sources.get(name), name, skillsDir, async entry => {
          const next = installed.filter(existing => existing.path !== entry.path);
          next.push(entry);
          await save(next);
          installed = next;
          results.push(entry);
        });
      }
      return results;
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
}

export function addSkills(names, agents, { all = false } = {}) {
  return installTargets(() => agents.flatMap(({ skillsDir }) =>
    names.map(name => ({ name, skillsDir }))), all);
}

export function updateSkills(agents = Object.values(AGENTS)) {
  return installTargets(installed => installed.flatMap(entry => {
    const name = findSkill(entry.name);
    const agent = name && agents.find(({ skillsDir }) => join(skillsDir, name) === entry.path);
    return agent ? [{ name, skillsDir: agent.skillsDir }] : [];
  }), false);
}
