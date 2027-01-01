// 轻量 CDP 浏览器会话工具，供 scripts/qa.mjs 与开发期截图脚本复用。
// 不依赖 Playwright / Puppeteer；只需要本机已安装 Chrome 或 Edge。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      } else if (message.method) {
        for (const handler of this.handlers.get(message.method) || []) handler(message.params);
      }
    });
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    const cdp = new CDP(ws);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return cdp;
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }

  close() { this.ws.close(); }
}

export async function launchSession({ width = 1440, height = 1000, port = 9333 } = {}) {
  const browserPath = findBrowser();
  if (!browserPath) throw new Error('未找到 Chrome 或 Edge；请设置 CHROME_PATH');
  const profile = path.join(root, '.qa-chrome-profile');
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  const child = spawn(browserPath, [
    '--headless=new',
    '--no-sandbox',
    '--hide-scrollbars',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--window-size=' + width + ',' + height,
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 100; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) {
        version = await response.json();
        break;
      }
    } catch (error) { /* retry */ }
    await sleep(150);
  }
  if (!version) {
    try { child.kill(); } catch (error) { /* ignore */ }
    throw new Error('浏览器调试端口未就绪');
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((t) => t.type === 'page') || targets[0];
  const page = await CDP.connect(target.webSocketDebuggerUrl);
  const browser = await CDP.connect(version.webSocketDebuggerUrl);

  const errors = [];
  page.on('Runtime.exceptionThrown', (p) => errors.push(`JS: ${p.exceptionDetails?.exception?.description || p.exceptionDetails?.text}`));
  page.on('Log.entryAdded', (p) => {
    if (p.entry.level === 'error') errors.push(`LOG: ${p.entry.text}`);
  });
  page.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') errors.push('CONSOLE: ' + p.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
  });
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Log.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const evaluate = async (expression, awaitPromise = true) => {
    const result = await page.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };

  async function goto(url) {
    await page.send('Page.navigate', { url });
    for (let i = 0; i < 240; i++) {
      await sleep(250);
      try {
        const state = await evaluate(`(() => {
          const boot = document.getElementById('boot-screen');
          const error = document.getElementById('boot-error');
          return {
            hidden: !!boot && boot.hidden,
            error: !!error && !error.hidden ? error.textContent : '',
            ready: document.readyState,
          };
        })()`);
        if (state.error) throw new Error(`页面启动失败：${state.error}`);
        if (state.hidden) return;
      } catch (error) {
        if (error.message.startsWith('页面启动失败')) throw error;
      }
    }
    throw new Error('页面启动超时');
  }

  async function screenshot(outPath, { fullPage = false } = {}) {
    let params = { format: 'png', fromSurface: true };
    if (fullPage) {
      const metrics = await page.send('Page.getLayoutMetrics');
      const size = metrics.cssContentSize || metrics.contentSize;
      params = {
        ...params,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: width, height: Math.min(size.height, 5000), scale: 1 },
      };
    }
    const shot = await page.send('Page.captureScreenshot', params);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  }

  async function close() {
    try { await browser.send('Browser.close'); } catch (error) { /* ignore */ }
    try { child.kill(); } catch (error) { /* ignore */ }
    await sleep(250);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) { /* ignore */ }
  }

  return { page, browser, child, evaluate, goto, screenshot, errors, close, sleep };
}
