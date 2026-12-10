import { readFile } from 'node:fs/promises';
import { selectAgents } from './agents.mjs';
import { browserLogin, fetchCredits, manualLogin } from './auth.mjs';
import { clearApiKey, readInstalledSkills, resolveApiKey, resolveCredentials } from './config.mjs';
import { doctor, listInstalledSkills, showAccount, supportedNode } from './doctor.mjs';
import { addSkills, findSkill, OFFICIAL_SKILLS, updateSkills } from './skills.mjs';

const help = `LuluLab CLI

  lululab init [--all] [--agent <id>] [--manual] [--force]
  lululab login [--manual]
  lululab logout
  lululab whoami
  lululab skills list
  lululab skills add [name | --all] [--agent <id>]
  lululab skills update [--agent <id>]
  lululab doctor
  lululab --help | --version

Running lululab without a command runs init.
init and skills add install all 10 official Skills by default. --all is still accepted.
skills add <name> installs one Skill.
--agent accepts comma-separated IDs and may be repeated.
Agents: claude-code, codex, openclaw, cursor, antigravity, agents
`;

const optionsByCommand = {
  init: ['all', 'agent', 'manual', 'force'],
  login: ['manual'],
  logout: [],
  whoami: [],
  doctor: [],
  'skills list': [],
  'skills add': ['all', 'agent'],
  'skills update': ['agent'],
};

function parseArgs(args) {
  const positional = [];
  const options = { agent: [] };

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--agent' || arg.startsWith('--agent=')) {
      const id = arg === '--agent' ? args[++index] : arg.slice('--agent='.length);
      if (!id || id.startsWith('-')) throw new Error('--agent needs an agent ID.');
      options.agent.push(id);
    } else if (['--all', '--manual', '--force'].includes(arg)) {
      options[arg.slice(2)] = true;
    } else if (arg.startsWith('-')) {
      throw new Error('Unrecognized option. Run lululab --help.');
    } else {
      positional.push(arg);
    }
  }

  let command = positional.shift() ?? 'init';
  if (command === 'skills') command = `skills ${positional.shift() ?? ''}`;
  if (!Object.hasOwn(optionsByCommand, command)) {
    throw new Error('Unknown command. Run lululab --help.');
  }

  for (const [option, value] of Object.entries(options)) {
    const used = option === 'agent' ? value.length > 0 : value;
    if (used && !optionsByCommand[command].includes(option)) {
      throw new Error(`--${option} is unavailable for this command.`);
    }
  }
  if (positional.length > (command === 'skills add' ? 1 : 0)) {
    throw new Error('Unexpected arguments. Run lululab --help.');
  }
  if (options.all && positional.length) throw new Error('Choose a Skill name or --all.');
  return { command, options, name: positional[0] };
}

function printInstalls(installed) {
  for (const { name, path } of installed) console.log(`Installed ${name} at ${path}`);
}

async function login(manual) {
  if (manual) {
    await manualLogin();
  } else {
    await browserLogin({});
  }
  console.log('API key saved to ~/.lululab/config.json.');
  if (process.env.LULULAB_API_KEY?.trim()) {
    console.log('LULULAB_API_KEY takes precedence over the saved key.');
  }
}

async function install(options, name) {
  let skills = OFFICIAL_SKILLS;
  if (name !== undefined) {
    const skill = findSkill(name);
    if (!skill) throw new Error(`Unknown Skill. Available Skills: ${OFFICIAL_SKILLS.join(', ')}.`);
    skills = [skill];
  }
  const agents = await selectAgents(options.agent);
  console.log(`Target agents: ${agents.map(agent => agent.id).join(', ')}`);
  printInstalls(await addSkills(skills, agents, options));
}

async function init(options) {
  await install(options);
  const credentials = await resolveCredentials();
  let account;
  if (credentials.apiKey && !options.force) {
    try {
      account = { credentials, credits: await fetchCredits(credentials.apiKey) };
    } catch (error) {
      if (![401, 403].includes(error.status)) account = { credentials, creditError: error };
    }
  }

  if (!account) await login(options.manual);
  const healthy = await doctor(account);
  console.log('Open or restart your AI agent and ask it to use any installed LuluLab Skill (for example, LuluLab-Remix-Video).');
  return healthy ? 0 : 1;
}

export async function main(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(help);
    return 0;
  }
  if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
    const file = new URL('../package.json', import.meta.url);
    console.log(JSON.parse(await readFile(file, 'utf8')).version);
    return 0;
  }

  const { command, options, name } = parseArgs(args);
  if (!supportedNode && command !== 'doctor') throw new Error('Node.js 20 or newer is required.');

  switch (command) {
    case 'init':
      return init(options);
    case 'login':
      await login(options.manual);
      break;
    case 'logout':
      await clearApiKey();
      console.log('Signed out of the local configuration.');
      if (await resolveApiKey()) console.log('Unset LULULAB_API_KEY to clear the active environment key.');
      break;
    case 'whoami':
      return await showAccount() ? 0 : 1;
    case 'skills list':
      console.log('Available Skills (all installed by default):');
      for (const skill of OFFICIAL_SKILLS) console.log(`  ${skill}`);
      console.log('Installed Skills:');
      await listInstalledSkills(await readInstalledSkills());
      break;
    case 'skills add':
      await install(options, name);
      break;
    case 'skills update': {
      const agents = options.agent.length ? await selectAgents(options.agent) : undefined;
      const updated = await updateSkills(agents);
      printInstalls(updated);
      if (!updated.length) console.log('No recorded Skills to update for the selected agents.');
      break;
    }
    case 'doctor':
      return await doctor() ? 0 : 1;
  }
  return 0;
}
