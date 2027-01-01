// 用法：node scripts/qa.mjs [--out=screenshots/qa.png] [--full] [--width=1440] [--height=1000]
// 先 npm run build；本脚本直接打开 file:// 的成品 index.html。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchSession } from './qa-lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value] = arg.replace(/^--/, '').split('=');
  return [key, value ?? true];
}));
const width = Number(args.width || 1440);
const height = Number(args.height || 1000);
const out = path.resolve(args.out || 'screenshots/qa.png');
const url = args.url || pathToFileURL(path.resolve('index.html')).href;

const browser = await launchSession({ width, height, port: Number(args.port || 9333) });
try {
  await browser.goto(url);
  await browser.sleep(600);
  const info = await browser.evaluate(`(() => {
    const api = window.__BAIYANSHAN__;
    const canvas = document.getElementById('arena');
    return {
      title: document.title,
      ready: document.documentElement.classList.contains('is-ready'),
      fallback: api?.fallback,
      renderer: api?.renderer?.constructor?.name,
      width: api?.renderer?.width,
      height: api?.renderer?.height,
      layout: api?.renderer?.layout,
      float: api?.renderer?.floatTargets,
      roster: document.querySelectorAll('.roster-button').length,
      match: api?.app?.matches?.[api.app.index]?.title,
      floatSupported: !!api?.renderer?.floatTargets,
      bootHidden: document.getElementById('boot-screen')?.hidden,
      bootError: document.getElementById('boot-error')?.textContent || '',
    };
  })()`);
  console.log(JSON.stringify(info, null, 2));
  await browser.screenshot(out, { fullPage: Boolean(args.full) });
  console.log('screenshot ->', out);
  if (browser.errors.length) {
    console.log('console/runtime errors:');
    for (const error of browser.errors) console.log(' -', error);
  }
} finally {
  await browser.close();
}
