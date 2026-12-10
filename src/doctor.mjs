import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { isDirectory } from './agents.mjs';
import { fetchCredits } from './auth.mjs';
import { maskApiKey, readInstalledSkills, resolveCredentials } from './config.mjs';

export const supportedNode = Number(process.versions.node.split('.')[0]) >= 20;

const ffmpegInstall = {
  darwin: 'brew install ffmpeg',
  win32: 'winget install Gyan.FFmpeg',
  linux: 'sudo apt install ffmpeg',
};

async function onPath(command) {
  const windows = process.platform === 'win32';
  const extensions = windows ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const folder of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const path = join(windows ? folder.replace(/^"|"$/g, '') : folder, command + extension);
      try {
        await access(path, constants.X_OK);
        if ((await stat(path)).isFile()) return true;
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) throw error;
      }
    }
  }
  return false;
}

export async function listInstalledSkills(installed) {
  let healthy = true;
  if (!installed.length) {
    console.log('No LuluLab Skills recorded. Run lululab init or lululab skills add to install official Skills.');
    return false;
  }
  for (const { name, path } of installed) {
    const present = await isDirectory(path) && await stat(join(path, 'SKILL.md'))
      .then(file => file.isFile(), error => {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
        throw error;
      });
    console.log(`${present ? 'OK' : 'MISSING'}  ${name}  ${path}`);
    healthy &&= present;
  }
  return healthy;
}

export async function showAccount({ credentials, credits, creditError } = {}) {
  const { apiKey, source } = credentials ?? await resolveCredentials();
  if (!apiKey) {
    console.log('MISSING  API key. Run lululab login.');
    return false;
  }
  console.log(`API key  ${maskApiKey(apiKey)} (${source})`);
  try {
    if (creditError) throw creditError;
    const { balance } = credits ?? await fetchCredits(apiKey);
    console.log(`OK  Available credits: ${balance}`);
    return true;
  } catch (error) {
    console.log(`ERROR  ${error.message}`);
    return false;
  }
}

export async function doctor(account) {
  console.log(`${supportedNode ? 'OK' : 'ERROR'}  Node.js ${process.versions.node} (requires >=20)`);
  const [ffmpeg, ffprobe, installed] = await Promise.all([
    onPath('ffmpeg'),
    onPath('ffprobe'),
    readInstalledSkills(),
  ]);
  const accountHealthy = await showAccount(account);
  console.log(`${ffmpeg ? 'OK' : 'MISSING'}  ffmpeg on PATH`);
  console.log(`${ffprobe ? 'OK' : 'MISSING'}  ffprobe on PATH`);
  if (!ffmpeg || !ffprobe) {
    console.log(ffmpegInstall[process.platform] || 'Install FFmpeg and add it to PATH.');
  }
  const skillsHealthy = await listInstalledSkills(installed);
  return supportedNode && accountHealthy && ffmpeg && ffprobe && skillsHealthy;
}
