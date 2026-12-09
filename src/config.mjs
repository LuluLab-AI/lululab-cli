import { randomUUID } from 'node:crypto';
import { chmod, mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const WEB_BASE_URL = process.env.LULULAB_WEB_URL || 'https://www.lululab.ai';
export const API_BASE_URL = process.env.LULULAB_API_BASE_URL || 'https://customer.lululab.ai';

const configDir = join(homedir(), '.lululab');
const configFile = 'config.json';
const skillsFile = 'installed-skills.json';

async function readJson(file, fallback, valid) {
  let source;
  try {
    source = await readFile(join(configDir, file), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }

  let value;
  try {
    value = JSON.parse(source);
  } catch {
    throw new Error(`Invalid JSON in ~/.lululab/${file}.`);
  }
  if (!valid(value)) throw new Error(`Invalid data in ~/.lululab/${file}.`);
  return value;
}

async function prepareConfigDir() {
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  await chmod(configDir, 0o700);
}

async function writeJson(file, value) {
  const temporary = join(configDir, `.${file}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await chmod(temporary, 0o600);
    await rename(temporary, join(configDir, file));
  } finally {
    await rm(temporary, { force: true });
  }
}

async function withConfigLock(file, operation) {
  await prepareConfigDir();
  const path = join(configDir, `${file}.lock`);
  let lock;
  try {
    lock = await open(path, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(`Another operation holds ~/.lululab/${file}.lock. Remove the lock only if that operation has stopped.`);
    }
    throw error;
  }

  try {
    return await operation();
  } finally {
    await lock.close();
    await rm(path, { force: true });
  }
}

function readConfig() {
  return readJson(configFile, {}, value => value && typeof value === 'object' && !Array.isArray(value));
}

export async function saveApiKey(apiKey) {
  await withConfigLock(configFile, async () => {
    const config = await readConfig();
    config.apiKey = apiKey;
    await writeJson(configFile, config);
  });
}

export async function clearApiKey() {
  await withConfigLock(configFile, async () => {
    const config = await readConfig();
    if (!Object.hasOwn(config, 'apiKey')) return;
    delete config.apiKey;
    await writeJson(configFile, config);
  });
}

export async function resolveCredentials() {
  const environmentKey = process.env.LULULAB_API_KEY?.trim();
  if (environmentKey) return { apiKey: environmentKey, source: 'LULULAB_API_KEY' };

  const config = await readConfig();
  const apiKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
  if (apiKey) return { apiKey, source: '~/.lululab/config.json' };
  return { apiKey: null, source: null };
}

export async function resolveApiKey() {
  return (await resolveCredentials()).apiKey;
}

export function maskApiKey(key) {
  if (!key) return '';
  if (key.length < 12 || /[^a-zA-Z0-9_-]/.test(key)) return '••••';
  return `${key.slice(0, 5)}••••${key.slice(-4)}`;
}

export function readInstalledSkills() {
  return readJson(skillsFile, [], value => Array.isArray(value) && value.every(entry =>
    entry && typeof entry.name === 'string' && typeof entry.path === 'string' &&
    typeof entry.installedAt === 'string'));
}

export function updateInstalledSkills(operation) {
  return withConfigLock(skillsFile, async () => {
    const installed = await readInstalledSkills();
    return operation(installed, next => writeJson(skillsFile, next));
  });
}
