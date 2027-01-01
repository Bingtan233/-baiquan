// 应用入口：选好 WebGL2 / Canvas2D 舞台，铺开头像与赛程，然后启动控制器。
import backdropUrl from '../assets/arena-mountains.jpg';
import { firstSeed } from './core/config.js';
import { loadImage } from './render/gl.js';
import { StageRenderer } from './render/stage-renderer.js';
import { CanvasStageRenderer } from './render/canvas-stage.js';
import { ArenaOverlay } from './render/overlay.js';
import { PortraitStudio } from './render/portrait-studio.js';
import { AtlasUI } from './ui/atlas.js';
import { Sfx } from './audio/sfx.js';
import { App } from './ui/app.js';
import { byId } from './ui/dom.js';

const nextPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

function freshArenaCanvas(oldCanvas) {
  const canvas = document.createElement('canvas');
  canvas.id = 'arena';
  canvas.width = 960;
  canvas.height = 600;
  for (const attr of ['role', 'aria-label']) {
    if (oldCanvas.hasAttribute(attr)) canvas.setAttribute(attr, oldCanvas.getAttribute(attr));
  }
  oldCanvas.replaceWith(canvas);
  return canvas;
}

async function boot() {
  const bootScreen = byId('boot-screen');
  const bootStatus = byId('boot-status');
  const bootError = byId('boot-error');
  const arenaShell = document.querySelector('.arena-shell');
  try {
    bootStatus.textContent = '研墨铺纸，点灯……';
    const backdrop = await loadImage(backdropUrl);
    arenaShell.style.backgroundImage = `url("${backdropUrl}")`;

    let canvas = byId('arena');
    let renderer;
    let fallback = false;
    try {
      renderer = new StageRenderer(canvas, { backdrop });
      await renderer.init();
      if (!renderer.ready) throw new Error('WebGL 舞台未就绪');
    } catch (error) {
      console.warn('WebGL2 舞台不可用，切换到 Canvas2D 兼容渲染：', error);
      fallback = true;
      canvas = freshArenaCanvas(canvas);
      renderer = new CanvasStageRenderer(canvas, { backdrop, backdropUrl });
    }

    bootStatus.textContent = '唤醒灵珠，绘制六维图……';
    await nextPaint();
    const portraits = new PortraitStudio();
    const atlas = new AtlasUI(portraits);
    atlas.buildRoster();

    const overlay = new ArenaOverlay(byId('arena-overlay'));
    const sfx = new Sfx();
    const app = new App({ renderer, overlay, sfx, backdrop });
    app.init();

    if (fallback) {
      document.body.classList.add('is-fallback');
      byId('render-note').hidden = false;
      const badge = document.querySelector('.render-badge');
      if (badge) badge.textContent = 'CANVAS · FALLBACK';
    }

    bootStatus.textContent = '推演赛程：八人双循环，百余场对决……';
    await nextPaint();
    app.mount(firstSeed, false);

    bootStatus.textContent = '灵珠归位。';
    await nextPaint();
    bootScreen.classList.add('is-done');
    setTimeout(() => { bootScreen.hidden = true; }, 520);
    document.documentElement.classList.add('is-ready');
    // 调试与自动化入口：不参与游戏逻辑。
    window.__BAIYANSHAN__ = { app, renderer, atlas, portraits, sfx, fallback };
  } catch (error) {
    console.error(error);
    bootStatus.textContent = '启动时出了点岔子。';
    bootError.hidden = false;
    bootError.textContent = `${error.message || error}\n\n请刷新页面；若仍无法载入，请确认浏览器已启用 JavaScript，并尝试较新的 Chrome / Edge / Safari / Firefox。`;
  }
}

boot();
