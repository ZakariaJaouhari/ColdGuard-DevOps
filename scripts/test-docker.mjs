import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const id = randomBytes(6).toString('hex');
const project = 'coldguard-test-' + id;
const port = process.env.COLDGUARD_TEST_PORT || '18088';
const base = 'http://127.0.0.1:' + port;
const env = { ...process.env, COLDGUARD_PORT: port, COLDGUARD_DB_PASSWORD: randomBytes(32).toString('hex') };
const deviceId = 'TEST-' + id;
const reading = { deviceId, temperature: 4.75, humidity: 56, battery: 91 };
const cwd = fileURLToPath(new URL('../', import.meta.url));

const standalone = spawnSync('docker-compose', ['version', '--short'], { encoding: 'utf8' });
const useStandalone = standalone.status === 0 && /^v?2\./.test(standalone.stdout);

const files = ['-f', 'docker-compose.yml'];
if (env.COLDGUARD_SHA) files.push('-f', 'docker-compose.ci.yml');

function compose(...args) {
  const command = useStandalone ? 'docker-compose' : 'docker';
  const prefix = useStandalone ? [] : ['compose'];
  return execFileSync(command, [...prefix, ...files, '-p', project, ...args], {
    cwd, env, encoding: 'utf8', stdio: ['ignore', args[0] === 'exec' ? 'pipe' : 'inherit', 'inherit'],
    timeout: args[0] === 'exec' ? 15000 : 900000,
  });
}

async function request(path, status = 200, options = {}) {
  // Compose replaces Nginx while the Node process is still running.
  // Never reuse an HTTP socket from the previous container.
  const headers = new Headers(options.headers);
  headers.set('Connection', 'close');
  const res = await fetch(base + path, { ...options, headers, signal: AbortSignal.timeout(8000) });
  assert.equal(res.status, status, path + ' HTTP ' + res.status);
  return res;
}

async function checkReading() {
  // This isolated dev database contains the built-in demonstration account.
  const login = await request('/api/auth/login', 200, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@hospital.com', password: 'admin123' }),
  });
  const { token } = await login.json();
  assert.ok(token);
  const response = await request('/api/fridges/' + deviceId + '/readings?limit=1', 200, {
    headers: { Authorization: 'Bearer ' + token },
  });
  const [saved] = await response.json();
  assert.equal(saved?.deviceId, deviceId);
  assert.equal(saved.temperature, reading.temperature);
  return saved.id;
}

async function checkRealtime() {
  const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws', 'v12.stomp');
  let subscribed = false;
  let received = false;
  let failure;
  ws.onopen = () => ws.send('CONNECT\naccept-version:1.2\nhost:localhost\nheart-beat:0,0\n\n\0');
  ws.onerror = () => { failure = new Error('Connexion WebSocket impossible'); };
  ws.onmessage = ({ data }) => {
    try {
      const frame = String(data).replaceAll('\r', '').trimStart();
      if (frame.startsWith('CONNECTED')) {
        ws.send('SUBSCRIBE\nid:smoke\ndestination:/topic/readings\nack:auto\n\n\0');
        subscribed = true;
      } else if (frame.startsWith('MESSAGE')) {
        const event = JSON.parse(frame.split('\n\n')[1].split('\0')[0]);
        received = event.deviceId === deviceId && event.temperature === reading.temperature;
      } else if (frame.startsWith('ERROR')) throw new Error('Erreur STOMP');
    } catch (error) { failure = error; }
  };
  try {
    for (let i = 0; i < 30 && !received; i++) {
      await sleep(500);
      if (failure) throw failure;
      if (subscribed && !received && i % 4 === 1) {
        compose('exec', '-T', 'mqtt', 'mosquitto_pub', '-h', '127.0.0.1', '-q', '1',
          '-t', 'hospital/dev/fridges/' + deviceId + '/telemetry', '-m', JSON.stringify(reading));
      }
    }
    assert.ok(received, 'Mesure MQTT absente du flux WebSocket STOMP');
  } finally { ws.close(); }
}

assert.equal(typeof WebSocket, 'function', 'Node.js 22 requis');
compose('config', '--quiet');
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  throw new Error('Moteur Docker inaccessible. Vérifier Docker Desktop et les droits sur son socket.');
}
try {
  compose('up', '-d', '--build', '--wait', '--wait-timeout', '240');
  for (const service of ['mysql', 'mqtt', 'backend', 'frontend']) {
    assert.match(compose('exec', '-T', service, 'id', '-u').trim(), /^[1-9]\d*$/, service + ' root');
  }
  compose('exec', '-T', 'frontend', 'nginx', '-t');
  const html = await (await request('/')).text();
  assert.match(html, /id="root"/);
  assert.equal(await (await request('/dashboard')).text(), html);
  await (await request(html.match(/src="(\/assets\/[^"]+\.js)"/)[1])).arrayBuffer();
  await (await request('/api/fridges', 401)).arrayBuffer();
  console.log('OK : utilisateurs non root, Nginx, React, REST');
  await checkRealtime();
  const savedId = await checkReading();
  assert.ok(savedId);
  console.log('OK : MQTT → Spring Boot → WebSocket et MySQL → REST');
  compose('down');
  compose('up', '-d', '--no-build', '--wait', '--wait-timeout', '240');
  assert.equal(await checkReading(), savedId);
  console.log('OK : mesure conservée après recréation des conteneurs');
} finally {
  // Only the random test project and its disposable volume are removed.
  compose('down', '--volumes');
}
