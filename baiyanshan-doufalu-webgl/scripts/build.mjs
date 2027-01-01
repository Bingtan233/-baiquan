// 构建单文件 index.html：把模块化源码、CSS、背景图全部收拢到一个可直接双击的 HTML。
// 使用 esbuild CLI（而不是 Node API 的常驻服务），在受限的 CI / 沙盒环境里也能建设。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const buildDir = path.join(root, '.build');
fs.mkdirSync(buildDir, { recursive: true });

function resolveEsbuild() {
  const platform = process.platform;
  const arch = process.arch;
  const exe = platform === 'win32' ? 'esbuild.exe' : 'esbuild';
  const candidates = [
    process.env.ESBUILD_BINARY_PATH,
    path.join(root, 'node_modules', '@esbuild', `${platform}-${arch}`, platform === 'win32' ? exe : path.join('bin', exe)),
    path.join(root, 'node_modules', '.bin', platform === 'win32' ? 'esbuild.cmd' : 'esbuild'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function runEsbuild(args) {
  const binary = resolveEsbuild();
  if (!binary) {
    throw new Error('找不到 esbuild。请先在项目目录执行 npm install --ignore-scripts。');
  }
  const result = spawnSync(binary, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`esbuild 退出码 ${result.status}`);
}

runEsbuild([
  'src/js/main.js',
  '--bundle', '--format=iife', '--target=es2020', '--minify',
  '--charset=utf8', '--legal-comments=none', '--loader:.jpg=dataurl',
  `--outfile=${path.join(buildDir, 'app.js')}`,
  '--log-level=warning',
]);
runEsbuild([
  'src/styles/index.css',
  '--bundle', '--minify', '--charset=utf8', '--loader:.jpg=dataurl',
  `--outfile=${path.join(buildDir, 'app.css')}`,
  '--log-level=warning',
]);

const [js, css, template] = await Promise.all([
  fsp.readFile(path.join(buildDir, 'app.js'), 'utf8'),
  fsp.readFile(path.join(buildDir, 'app.css'), 'utf8'),
  fsp.readFile(path.join(src, 'index.html'), 'utf8'),
]);
if (!template.includes('<!-- APP_CSS -->') || !template.includes('<!-- APP_JS -->')) {
  throw new Error('src/index.html 缺少构建占位符');
}
// 内联脚本里若出现 </script> 会提前闭合标签；这里做一次安全转义。
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const html = template
  .replace('<!-- APP_CSS -->', () => `<style>${css}</style>`)
  .replace('<!-- APP_JS -->', () => `<script>${safeJs}</script>`);

await fsp.writeFile(path.join(root, 'index.html'), html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`[build] index.html  ${kb} KB  (JS ${(Buffer.byteLength(js, 'utf8') / 1024).toFixed(1)} KB, CSS ${(Buffer.byteLength(css, 'utf8') / 1024).toFixed(1)} KB)`);
