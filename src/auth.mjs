import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { API_BASE_URL, saveApiKey, WEB_BASE_URL } from './config.mjs';

const officialOrigins = new Set([
  'https://www.lululab.ai',
  'https://lululab.ai',
  'https://cn.lululab.ai',
]);

function endpoint(base, route) {
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('LuluLab service URLs must use HTTP or HTTPS without credentials.');
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${route}`;
  url.search = '';
  url.hash = '';
  return url;
}

function allowedOrigin(origin, webOrigin) {
  return typeof origin === 'string' && (origin === webOrigin || officialOrigins.has(origin) ||
    /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(origin));
}

function validApiKey(key) {
  return typeof key === 'string' && !/[\x00-\x1f\x7f]/.test(key) &&
    (key.startsWith('luk') || key.length >= 16);
}

function openBrowser(url) {
  let command;
  let args;
  const options = { stdio: 'ignore', detached: true };
  if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (process.platform === 'win32') {
    command = 'cmd.exe';
    args = ['/d', '/v:off', '/c', 'start "" "%LULULAB_CLI_AUTH_URL%"'];
    options.windowsVerbatimArguments = true;
    options.env = { ...process.env, LULULAB_CLI_AUTH_URL: url };
  } else {
    command = 'xdg-open';
    args = [url];
  }

  const browser = spawn(command, args, options);
  browser.once('error', () => console.error('Open the authorization link in your browser.'));
  browser.once('exit', code => {
    if (code) console.error('Open the authorization link in your browser.');
  });
  browser.unref();
}

function reply(response, status, body, callback) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Connection: 'close',
  });
  response.end(body ? JSON.stringify(body) : undefined, callback);
}

async function readCallback(request) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 8192) throw new Error('Callback body is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function browserLogin({
  webUrl = WEB_BASE_URL,
  // The browser page issues the key. The CLI uses apiUrl for its separate credit check.
  apiUrl = API_BASE_URL,
  timeoutMs = 300_000,
} = {}) {
  const url = endpoint(webUrl, 'cli-auth');
  endpoint(apiUrl, 'credits');
  const state = randomBytes(32).toString('hex');
  let saving = false;
  let timer;

  const server = createServer();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url.search = `port=${server.address().port}&state=${state}&device=${encodeURIComponent(hostname())}`;

    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser authorization timed out. Run lululab login --manual to enter a key.')), timeoutMs);
      server.on('error', reject);
      server.on('request', async (request, response) => {
        if (request.url !== '/callback') {
          reply(response, 404, { ok: false });
          return;
        }
        const { origin } = request.headers;
        if (!allowedOrigin(origin, url.origin)) {
          reply(response, 403, { ok: false });
          return;
        }
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Vary', 'Origin');

        if (request.method === 'OPTIONS') {
          response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
          response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
          if (request.headers['access-control-request-private-network'] === 'true') {
            response.setHeader('Access-Control-Allow-Private-Network', 'true');
          }
          reply(response, 204);
          return;
        }

        if (request.method !== 'POST') {
          response.setHeader('Allow', 'POST, OPTIONS');
          reply(response, 405, { ok: false });
          return;
        }
        const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
        if (contentType !== 'application/json') {
          reply(response, 415, { ok: false });
          return;
        }

        let data;
        try {
          data = await readCallback(request);
        } catch {
          reply(response, 400, { ok: false });
          return;
        }
        const suppliedState = data?.state;
        if (typeof suppliedState !== 'string' || !/^[a-f0-9]{64}$/.test(suppliedState) ||
            !timingSafeEqual(Buffer.from(suppliedState, 'hex'), Buffer.from(state, 'hex'))) {
          reply(response, 403, { ok: false });
          return;
        }

        const apiKey = typeof data.apiKey === 'string' ? data.apiKey.trim() : null;
        if (!validApiKey(apiKey)) {
          reply(response, 400, { ok: false });
          return;
        }
        if (saving) {
          reply(response, 409, { ok: false });
          return;
        }

        saving = true;
        clearTimeout(timer);
        try {
          await saveApiKey(apiKey);
        } catch {
          reply(response, 500, { ok: false });
          reject(new Error('Could not save the API key to ~/.lululab/config.json.'));
          return;
        }

        if (response.destroyed) {
          resolve();
          return;
        }
        response.once('close', resolve);
        reply(response, 200, { ok: true }, resolve);
      });

      console.log(`Authorize LuluLab in your browser:\n${url.href}`);
      openBrowser(url.href);
    });
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

export async function manualLogin({ webUrl = WEB_BASE_URL } = {}) {
  console.log(`Get an API key at ${endpoint(webUrl, 'keys').href}.`);
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const muted = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const input = createInterface({ input: process.stdin, output: muted, terminal, historySize: 0 });
  let key;
  try {
    process.stdout.write('API key: ');
    key = await new Promise((resolve, reject) => {
      input.once('close', () => reject(new Error('API key entry canceled.')));
      input.once('SIGINT', () => input.close());
      input.question('', resolve);
    });
  } finally {
    input.close();
    if (terminal) process.stdout.write('\n');
  }
  key = key.trim();
  if (!validApiKey(key)) throw new Error('Invalid API key.');
  await saveApiKey(key);
}

export class CreditsError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function parseCreditCents(value) {
  if (typeof value !== 'string' &&
      (typeof value !== 'number' || !Number.isSafeInteger(Math.trunc(value)))) return null;
  const text = String(value);
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match || match[0] !== text) return null;
  const [, whole, fraction = ''] = match;
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function formatCreditCents(cents) {
  const whole = cents / 100n;
  const remainder = cents % 100n;
  if (remainder === 0n) return String(whole);
  const fraction = String(remainder).padStart(2, '0').replace(/0$/, '');
  return `${whole}.${fraction}`;
}

export async function fetchCredits(apiKey, apiUrl = API_BASE_URL) {
  const url = endpoint(apiUrl, 'credits');
  const signal = AbortSignal.timeout(15_000);
  let balanceCents = 0n;
  let count = 0;

  for (let page = 1; page <= 10_000; page++) {
    url.searchParams.set('page', String(page));
    url.searchParams.set('pageSize', '100');
    let response;
    try {
      response = await fetch(url, {
        headers: { Authorization: apiKey, Accept: 'application/json' },
        redirect: 'error',
        signal,
      });
    } catch {
      throw new CreditsError('Could not reach the LuluLab credits endpoint.');
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new CreditsError(`The LuluLab credits endpoint returned HTTP ${response.status}.`, response.status);
    }
    const result = await response.json().catch(() => null);
    const total = result?.total;
    if (!Number.isSafeInteger(total) || total < 0 || !Array.isArray(result.items)) {
      throw new CreditsError('The LuluLab credits endpoint returned invalid pagination.');
    }

    for (const account of result.items) {
      const cents = parseCreditCents(account?.creditsBalanceExact ?? account?.creditsBalance);
      if (cents === null) {
        throw new CreditsError('The LuluLab credits endpoint returned an invalid balance.');
      }
      balanceCents += cents;
    }

    count += result.items.length;
    if (count >= total) return { balance: formatCreditCents(balanceCents), accounts: count };
    if (!result.items.length) break;
  }
  throw new CreditsError('The LuluLab credits endpoint returned incomplete pagination.');
}
