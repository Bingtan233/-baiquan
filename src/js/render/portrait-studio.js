// 灵珠头像室：用同一个 SDF 灵珠着色器（DIRECT 宏）渲染高分辨率立绘，
// 再套入一张程序化绘制的暗色"灵龛"底图。头像只需生成一次，之后以 data URL 复用。

import {
  getWebGL2, GLProgram, createQuad, createCanvasTexture, mulberry32, hashString,
} from './gl.js';
import { ORB_VS, ORB_FS } from './shaders/orb.js';
import { drawGlyph } from './textures.js';
import { orbStyle, linearRGB, rgba } from './visuals.js';

const SIZE = 512;

function prepareStyle(f) {
  const style = orbStyle(f);
  style.colorLin = linearRGB(f.color);
  style.robeLin = linearRGB(f.robe);
  style.hairLin = linearRGB(f.hair);
  style.deepLin = linearRGB(style.deep);
  style.auraLin = linearRGB(style.aura);
  style.trailLin = linearRGB(style.trail);
  style.seed = (hashString(f.id) % 997) / 311;
  return style;
}

function paintShrine(ctx, f, style) {
  const rand = mulberry32(hashString(`${f.id}:shrine`));
  const g = ctx.createRadialGradient(SIZE * 0.5, SIZE * 0.53, 8, SIZE * 0.5, SIZE * 0.53, SIZE * 0.67);
  g.addColorStop(0, rgba(style.color, 0.62));
  g.addColorStop(0.30, rgba(style.robe, 0.42));
  g.addColorStop(0.65, 'rgba(8, 15, 13, 0.92)');
  g.addColorStop(1, '#060a09');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // 背后的大字水印。
  ctx.save();
  ctx.globalAlpha = 0.075;
  ctx.fillStyle = style.aura;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 360px "STKaiti","KaiTi","Songti SC","STSong","SimSun",serif';
  ctx.fillText(style.sigil, SIZE / 2, SIZE / 2 + 14);
  ctx.restore();

  // 岩台般的同心圆与金线。
  const cx = SIZE / 2, cy = SIZE * 0.535;
  for (const [r, w, alpha] of [[218, 1.6, 0.32], [203, 0.8, 0.22], [178, 0.8, 0.15]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = rgba('#e7bb80', alpha);
    ctx.lineWidth = w;
    ctx.stroke();
  }
  // 八道极淡的光线。
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const ray = ctx.createLinearGradient(0, 0, 0, -260);
    ray.addColorStop(0, rgba(style.aura, 0.16));
    ray.addColorStop(1, rgba(style.aura, 0));
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(-8, -166);
    ctx.lineTo(8, -166);
    ctx.lineTo(3, -264);
    ctx.lineTo(-3, -264);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 金粉与星屑。
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2;
    const r = 40 + rand() * 205;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * 0.92;
    const size = 0.6 + rand() * 2.0;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = rand() < 0.55 ? rgba('#f7d9a5', 0.24 + rand() * 0.35) : rgba(style.aura, 0.18 + rand() * 0.28);
    ctx.fill();
  }

  // 下方的薄雾，衬出灵珠底部的光晕。
  const mist = ctx.createLinearGradient(0, SIZE * 0.64, 0, SIZE);
  mist.addColorStop(0, 'rgba(3, 7, 6, 0)');
  mist.addColorStop(0.7, 'rgba(3, 7, 6, 0.45)');
  mist.addColorStop(1, 'rgba(2, 5, 4, 0.78)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // 内圈暖光。
  const rim = ctx.createRadialGradient(cx, cy, SIZE * 0.29, cx, cy, SIZE * 0.53);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

function fallbackOrb(ctx, f, style) {
  const cx = SIZE * 0.5, cy = SIZE * 0.52, r = 130;
  paintShrine(ctx, f, style);
  // 玻璃球的光影近似：中心亮、边缘暗、顶部高光。
  const halo = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.0);
  halo.addColorStop(0, rgba(style.aura, 0.25));
  halo.addColorStop(1, rgba(style.aura, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.08);
  g.addColorStop(0, style.color);
  g.addColorStop(0.4, style.robe);
  g.addColorStop(0.78, style.deep);
  g.addColorStop(1, '#050908');
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // 内部流纹。
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + 0.4;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.35, cy + Math.sin(a) * r * 0.35, r * (0.12 + (i % 4) * 0.055), 0, Math.PI * 2);
    ctx.strokeStyle = rgba(style.aura, 0.10 + (i % 3) * 0.04);
    ctx.lineWidth = r * 0.022;
    ctx.stroke();
  }
  // 发帽。
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.64, r * 0.82, r * 0.40, 0, 0, Math.PI * 2);
  ctx.fillStyle = f.hair;
  ctx.globalAlpha = 0.90;
  ctx.fill();
  ctx.globalAlpha = 1;
  // 眼睛。
  if (!f.dummy) {
    for (const dx of [-0.23, 0.23]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx * r, cy - 0.02 * r, r * 0.078, r * 0.12, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#0c1411';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + dx * r - r * 0.025, cy - r * 0.06, r * 0.022, 0, Math.PI * 2);
      ctx.fillStyle = '#fff4dc';
      ctx.fill();
    }
  }
  // 表面高光与边缘。
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.35, cy - r * 0.38, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,248,230,0.36)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = rgba(style.aura, 0.7);
  ctx.lineWidth = 3;
  ctx.stroke();
  // 印章字。
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#fff0d0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 132px "STKaiti","KaiTi","Songti SC","STSong","SimSun",serif';
  ctx.fillText(style.sigil, cx, cy + 8);
  ctx.restore();
}

export class PortraitStudio {
  constructor() {
    this.cache = new Map();
    this.glCanvas = null;
    this.gl = null;
    this.available = false;
    try {
      this._initGL();
      this.available = true;
    } catch (error) {
      console.warn('灵珠头像室 WebGL 不可用，已启用 Canvas 回退：', error.message);
    }
  }

  _initGL() {
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.width = SIZE;
    this.glCanvas.height = SIZE;
    this.gl = getWebGL2(this.glCanvas, {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });
    this.program = new GLProgram(this.gl, ORB_VS, ORB_FS, { label: 'portrait-orb', defines: '#define DIRECT 1' });
    this.quad = createQuad(this.gl);
    this.glyphs = new Map();
  }

  urlFor(fighter) {
    if (this.cache.has(fighter.id)) return this.cache.get(fighter.id);
    const style = prepareStyle(fighter);
    let url;
    if (this.available) {
      try {
        url = this._renderGL(fighter, style);
      } catch (error) {
        console.warn('WebGL 头像失败，切换 Canvas 回退：', error.message);
        this.available = false;
      }
    }
    if (!url) url = this._renderFallback(fighter, style);
    this.cache.set(fighter.id, url);
    return url;
  }

  _renderGL(f, style) {
    const gl = this.gl;
    const glyphKey = `${f.id}:glyph`;
    if (!this.glyphs.has(glyphKey)) {
      this.glyphs.set(glyphKey, createCanvasTexture(gl, drawGlyph(style.sigil), 256, 256, { srgb: false, mipmap: true }));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const p = this.program.use();
    p.v2('uResolution', SIZE, SIZE);
    p.v2('uCenterPx', SIZE * 0.5, SIZE * 0.515);
    p.f('uRadiusPx', 136);
    p.f('uTime', 0.9);
    p.f('uSeed', style.seed);
    p.v3a('uColor', style.colorLin);
    p.v3a('uRobe', style.robeLin);
    p.v3a('uHair', style.hairLin);
    p.v3a('uDeep', style.deepLin);
    p.v3a('uAura', style.auraLin);
    p.f('uFacing', 1);
    p.f('uCharge', 0.34);
    p.f('uShield', 0);
    p.f('uWine', 0);
    p.f('uHurt', 0);
    p.f('uOpacity', 1);
    p.i('uLook', style.lookId);
    p.f('uDummy', style.dummy ? 1 : 0);
    p.f('uGlyphAmt', 0.70);
    p.texture('uGlyph', 0, this.glyphs.get(glyphKey));
    this.quad.draw();

    const out = document.createElement('canvas');
    out.width = SIZE;
    out.height = SIZE;
    const ctx = out.getContext('2d');
    paintShrine(ctx, f, style);
    ctx.drawImage(this.glCanvas, 0, 0);
    return out.toDataURL('image/png');
  }

  _renderFallback(f, style) {
    const out = document.createElement('canvas');
    out.width = SIZE;
    out.height = SIZE;
    const ctx = out.getContext('2d');
    fallbackOrb(ctx, f, style);
    return out.toDataURL('image/png');
  }
}
