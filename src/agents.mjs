import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const home = homedir();

export const AGENTS = Object.fromEntries(Object.entries({
  'claude-code': '.claude',
  codex: '.codex',
  openclaw: '.openclaw',
  cursor: '.cursor',
  antigravity: join('.gemini', 'config'),
  agents: '.agents',
}).map(([id, relativeDir]) => {
  const baseDir = join(home, relativeDir);
  return [id, { id, baseDir, skillsDir: join(baseDir, 'skills') }];
}));

export async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

export async function selectAgents(values = []) {
  if (values.length) {
    const ids = new Set(values.flatMap(value => value.split(',').map(id => id.trim())));
    return [...ids].map(id => {
      if (!Object.hasOwn(AGENTS, id)) {
        throw new Error(`Unknown agent. Choose from ${Object.keys(AGENTS).join(', ')}.`);
      }
      return AGENTS[id];
    });
  }

  const candidates = Object.values(AGENTS).filter(agent => agent.id !== 'agents');
  const detected = await Promise.all(candidates.map(agent => isDirectory(agent.baseDir)));
  const agents = candidates.filter((_, index) => detected[index]);
  return agents.length ? agents : [AGENTS.agents];
}
