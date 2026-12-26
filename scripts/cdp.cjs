// Minimal Chrome DevTools Protocol driver for testing the web app headlessly.
// Usage: node scripts/cdp.cjs <scenario>   (scenario lives in scripts/scenarios.cjs)
// No dependencies: Node has a global WebSocket and fetch.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9223;
const ROOT = 'C:\\Hisabuna Kitabuna\\cashbook';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForJson(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error(`CDP not reachable: ${url}`);
}

async function main() {
  const scenarioName = process.argv[2] || 'smoke';
  const { scenarios } = require('./scenarios.cjs');
  const scenario = scenarios[scenarioName];
  if (!scenario) throw new Error(`Unknown scenario ${scenarioName}`);

  const profile = path.join(process.env.TEMP, `cb-cdp-${Date.now()}`);
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=390,844', 'about:blank',
  ], { stdio: 'ignore' });

  const errors = [];
  const requests = [];
  try {
    await waitForJson(`http://localhost:${PORT}/json/version`);
    const target = await (await fetch(`http://localhost:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

    let nextId = 1;
    const pending = new Map();
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        errors.push(`EXCEPTION: ${d.exception?.description || d.text}`);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
        errors.push(`CONSOLE ${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      }
      if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (['error', 'warning'].includes(e.level)) errors.push(`LOG ${e.level}: ${e.text} ${e.url || ''}`);
      }
      if (msg.method === 'Network.responseReceived') {
        const r = msg.params.response;
        requests.push(`${r.status} ${r.url}`);
      }
    };

    await send('Runtime.enable');
    await send('Network.enable');
    await send('Log.enable');
    await send('Page.enable');
    // Scenario exports are captured in memory; never let the headless browser
    // drop copies into the developer's Downloads folder.
    try { await send('Browser.setDownloadBehavior', { behavior: 'deny' }); }
    catch { await send('Page.setDownloadBehavior', { behavior: 'deny' }); }
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scenario.colorScheme || 'light' }] });

    const evaluate = async (expression) => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result.value;
    };

    await send('Page.navigate', { url: 'http://localhost:8787/' });
    await sleep(1200);

    const result = await scenario.run({ evaluate, send, sleep, errors });

    // Optional binary artifacts from the scenario: { __files: [{ name, base64 }], __dir }
    const files = (result && result.__files) || [];
    const fileDir = (result && result.__dir) || 'out';
    for (const f of files) {
      const outDir = path.join(ROOT, 'tests', fileDir);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, f.name), Buffer.from(f.base64, 'base64'));
    }
    if (result && result.__files) delete result.__files;
    if (result && result.__dir) delete result.__dir;

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const outDir = path.join(ROOT, 'tests', 'screens');
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, `${scenarioName}.png`);
    fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));

    console.log(JSON.stringify({ scenario: scenarioName, result, errors, requests, screenshot: outFile }, null, 2));
    ws.close();
  } finally {
    chrome.kill();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
