// 主舞台渲染器：WebGL2 场景、HDR 泛光、五级 Bloom、电影感后处理、
// 实例化粒子、GPU 解析粒子、SDF 法器与灵珠。所有时间都来自对战时间，
// 因此暂停/拖动时间轴/导出视频时，画面是完全可复现的。

import { field, weaponry } from '../core/config.js';
import { closingWalls } from '../core/duel.js';
import { interpolate, frameAt } from '../core/timeline.js';
import { fighters } from '../data/fighters.js';
import {
  getWebGL2, GLProgram, RenderTarget, createQuad, createImageTexture,
  createCanvasTexture, hashString, loadImage,
} from './gl.js';
import { FULLSCREEN_VS } from './shaders/common.js';
import { BACKGROUND_FS, FLOOR_FS } from './shaders/surface.js';
import { ORB_VS, ORB_FS, WEAPON_VS, WEAPON_FS } from './shaders/orb.js';
import {
  AURA_FS, BEAM_FS, CORD_FS, SPRITE_VS, SPRITE_FS,
  MOTE_VS, MOTE_FS,
} from './shaders/effects.js';
import { BRIGHT_FS, DOWNSAMPLE_FS, BLUR_FS, COMPOSITE_FS } from './shaders/post.js';
import { SPRITES, drawGlyph } from './textures.js';
import { TrailBatch } from './trails.js';
import { ParticleBatch } from './particles.js';
import { linearRGB, orbStyle, ORB_VISUAL_SCALE } from './visuals.js';

const FIELD_W = field.width;
const FIELD_H = field.height;
const BLOOM_LEVELS = 5;

const JADE_A = linearRGB('#2f5145');
const JADE_B = linearRGB('#0a1c17');
const GOLD = linearRGB('#e3b47d');

function lastEvent(list, predicate) {
  for (let i = list.length - 1; i >= 0; i--) if (predicate(list[i])) return list[i];
  return null;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export class StageRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    this.exportMode = Boolean(options.exportMode);
    this.floatTargets = false;
    this.ready = false;
    this.programs = {};
    this.textures = {};
    this.styles = new Map();
    this.width = 0;
    this.height = 0;
    this.cssWidth = 0;
    this.cssHeight = 0;
    this.dpr = 1;
    this.layout = { x: 0, y: 0, w: 1, h: 1, scale: 1 };
    this.inset = 0;
    this.pan = [0, 0];
    this.time = 0;
    this._orbPos = new Float32Array(4);
    this._orbCol = new Float32Array(6);
    this._orbStrength = new Float32Array(2);
  }

  async init() {
    const gl = getWebGL2(this.canvas, {
      alpha: false,
      preserveDrawingBuffer: this.exportMode,
    });
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) {
      // 兼容 RGBA8 回退（泛光与 HDR 会弱一点，但游戏仍能运行）。
      this.floatTargets = false;
    } else {
      this.floatTargets = true;
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    this.quad = createQuad(gl);
    this._buildStyles();
    this._compilePrograms();

    this.backdrop = this.options.backdrop || await loadImage(this.options.backdropUrl);
    this.textures.backdrop = createImageTexture(gl, this.backdrop, { srgb: true, mipmap: true });
    this._buildGlyphTextures();
    this._buildSpriteTextures();

    this.trails = new TrailBatch(gl);
    this.particles = new ParticleBatch(gl);
    this.ready = true;
  }

  _buildStyles() {
    this.styles = new Map();
    for (const f of fighters) {
      const base = orbStyle(f);
      base.colorLin = linearRGB(f.color);
      base.robeLin = linearRGB(f.robe);
      base.hairLin = linearRGB(f.hair);
      base.deepLin = linearRGB(base.deep);
      base.auraLin = linearRGB(base.aura);
      base.trailLin = linearRGB(base.trail);
      base.seed = (hashString(f.id) % 997) / 311;
      this.styles.set(f.id, base);
    }
  }

  _compilePrograms() {
    const gl = this.gl;
    const P = (vs, fs, label) => new GLProgram(gl, vs, fs, { label });
    this.programs = {
      background: P(FULLSCREEN_VS, BACKGROUND_FS, 'background'),
      floor: P(FULLSCREEN_VS, FLOOR_FS, 'floor'),
      orb: P(ORB_VS, ORB_FS, 'orb'),
      weapon: P(WEAPON_VS, WEAPON_FS, 'weapon'),
      aura: P(FULLSCREEN_VS, AURA_FS, 'aura'),
      beam: P(FULLSCREEN_VS, BEAM_FS, 'beam'),
      cord: P(FULLSCREEN_VS, CORD_FS, 'cord'),
      sprite: P(SPRITE_VS, SPRITE_FS, 'sprite'),
      motes: P(MOTE_VS, MOTE_FS, 'motes'),
      bright: P(FULLSCREEN_VS, BRIGHT_FS, 'bright'),
      downsample: P(FULLSCREEN_VS, DOWNSAMPLE_FS, 'downsample'),
      blur: P(FULLSCREEN_VS, BLUR_FS, 'blur'),
      composite: P(FULLSCREEN_VS, COMPOSITE_FS, 'composite'),
    };
  }

  _buildGlyphTextures() {
    for (const f of fighters) {
      const style = this.styles.get(f.id);
      this.textures[`glyph:${f.id}`] = createCanvasTexture(
        this.gl, drawGlyph(style.sigil), 256, 256, { srgb: false, mipmap: true },
      );
    }
  }

  _buildSpriteTextures() {
    for (const [name, spec] of Object.entries(SPRITES)) {
      this.textures[`sprite:${name}`] = createCanvasTexture(
        this.gl, spec.draw, spec.width, spec.height, { srgb: spec.srgb !== false, mipmap: true },
      );
    }
  }

  // ---------- 尺寸、坐标与 FBO ----------
  resize(cssWidth, cssHeight, dpr = 1) {
    if (!this.ready) return;
    const maxPixels = this.exportMode ? 6_000_000 : 3_400_000;
    let ratio = Math.min(dpr || 1, this.options.pixelRatioCap || 2.0);
    if (cssWidth * cssHeight * ratio * ratio > maxPixels) {
      ratio = Math.sqrt(maxPixels / Math.max(1, cssWidth * cssHeight));
    }
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.width = Math.max(2, Math.round(cssWidth * ratio));
    this.height = Math.max(2, Math.round(cssHeight * ratio));
    this.dpr = this.width / cssWidth;
    if (this.canvas.width !== this.width) this.canvas.width = this.width;
    if (this.canvas.height !== this.height) this.canvas.height = this.height;
    this.layout = this._fitBoard();
    this._ensureTargets();
  }

  _fitBoard() {
    const W = this.width, H = this.height, dpr = this.dpr;
    const sx = W / dpr, sy = H / dpr;
    const padX = Math.max(16, sx * 0.03) * dpr;
    const padTop = Math.max(12, sy * 0.025) * dpr;
    const padBottom = Math.max(26, sy * 0.055) * dpr;
    const availW = Math.max(8, W - padX * 2);
    const availH = Math.max(8, H - padTop - padBottom);
    const scale = Math.min(availW / FIELD_W, availH / FIELD_H);
    const w = FIELD_W * scale;
    const h = FIELD_H * scale;
    const x = (W - w) / 2;
    const y = padTop + (availH - h) / 2;
    return { x, y, w, h, scale };
  }

  _ensureTargets() {
    if (!this.scene) {
      try {
        this._createTargets(this.floatTargets);
      } catch (error) {
        if (this.floatTargets) {
          this.floatTargets = false;
          this._createTargets(false);
        } else {
          throw error;
        }
      }
      return;
    }
    try {
      this.scene.resize(this.width, this.height);
      let bw = this.width, bh = this.height;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        bw = Math.max(1, Math.floor(bw / 2));
        bh = Math.max(1, Math.floor(bh / 2));
        this.bloom[i].resize(bw, bh);
        this.temp[i].resize(bw, bh);
      }
    } catch (error) {
      if (!this.floatTargets) throw error;
      this.floatTargets = false;
      this._createTargets(false);
    }
  }

  _createTargets(useFloat) {
    this._disposeTargets();
    this.scene = new RenderTarget(this.gl, this.width, this.height, { float: useFloat, label: 'scene' });
    this.bloom = [];
    this.temp = [];
    let bw = this.width, bh = this.height;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      bw = Math.max(1, Math.floor(bw / 2));
      bh = Math.max(1, Math.floor(bh / 2));
      this.bloom.push(new RenderTarget(this.gl, bw, bh, { float: useFloat, label: `bloom-${i}` }));
      this.temp.push(new RenderTarget(this.gl, bw, bh, { float: useFloat, label: `temp-${i}` }));
    }
  }

  _disposeTargets() {
    if (this.scene) this.scene.dispose();
    if (this.bloom) for (const t of this.bloom) t.dispose();
    if (this.temp) for (const t of this.temp) t.dispose();
    this.scene = null;
    this.bloom = [];
    this.temp = [];
  }

  fieldToPx(x, y) {
    const l = this.layout;
    return [l.x + x * l.scale, l.y + y * l.scale];
  }

  setPointer(nx, ny) {
    // 鼠标视差：只移一点，不抢主角。
    this.pan[0] = -clamp(nx, -1, 1) * 0.0045;
    this.pan[1] = -clamp(ny, -1, 1) * 0.003;
  }

  // ---------- GL 状态 ----------
  _blend(mode) {
    const gl = this.gl;
    if (mode === 'none') {
      gl.disable(gl.BLEND);
    } else {
      gl.enable(gl.BLEND);
      if (mode === 'add') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  _scissorField(x0, y0, x1, y1, pad = 0) {
    const l = this.layout;
    const s = l.scale;
    let left = l.x + (Math.min(x0, x1) - pad) * s;
    let top = l.y + (Math.min(y0, y1) - pad) * s;
    let right = l.x + (Math.max(x0, x1) + pad) * s;
    let bottom = l.y + (Math.max(y0, y1) + pad) * s;
    left = clamp(left, 0, this.width);
    top = clamp(top, 0, this.height);
    right = clamp(right, 0, this.width);
    bottom = clamp(bottom, 0, this.height);
    const w = Math.max(0, Math.ceil(right - left));
    const h = Math.max(0, Math.ceil(bottom - top));
    this.gl.enable(this.gl.SCISSOR_TEST);
    this.gl.scissor(Math.floor(left), Math.floor(this.height - bottom), w, h);
  }

  _clearScissor() {
    this.gl.disable(this.gl.SCISSOR_TEST);
  }

  // ---------- 对局渲染入口 ----------
  render(match, time, recent = []) {
    if (!this.ready || !match || !match.frames || !match.frames.length) return;
    time = clamp(time, 0, match.duration);
    this.time = time;
    const gl = this.gl;
    const cast = [match.left, match.right];
    const styles = cast.map((f) => this.styles.get(f.id));
    const poses = interpolate(match, time);
    const frame = frameAt(match, time);
    const objects = frame.objects || [];

    // 先把所有状态准备好，再做一次干净的多通道绘制。
    const attrs = cast.map((f, i) => {
      const p = poses[i];
      const minCost = Math.min(...f.skills.map((s) => s.cost));
      const hurt = lastEvent(recent, (e) => e.kind === 'attack' && e.index !== i && e.damage && time - e.time >= 0 && time - e.time < 0.19);
      return {
        charge: !f.dummy && (p.qi || 0) >= minCost,
        shield: (p.shield || 0) > 0,
        wine: Boolean(p.wineMode),
        hurt: hurt ? 1 - (time - hurt.time) / 0.19 : 0,
        opacity: p.hp > 0 ? 1 : 0.46,
        px: this.fieldToPx(p.x, p.y),
      };
    });

    // 地面反射数据。
    for (let i = 0; i < 2; i++) {
      const p = poses[i], st = styles[i];
      this._orbPos[i * 2] = p.x;
      this._orbPos[i * 2 + 1] = p.y;
      this._orbCol[i * 3] = st.colorLin[0];
      this._orbCol[i * 3 + 1] = st.colorLin[1];
      this._orbCol[i * 3 + 2] = st.colorLin[2];
      this._orbStrength[i] = p.hp > 0 ? 1 : 0.35;
    }

    // 预计算拖尾/粒子，渲染里只需要绑定与绘制。
    this.trails.collect({ match, time, recent, poses, cast, styles, frame });
    this.particles.collect({ recent, time, styles });

    this.scene.bind();
    this._blend('none');
    this._clearScissor();
    gl.clearColor(0.008, 0.014, 0.012, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    this._drawBackground(time);
    this._drawFloor(time, poses, styles, attrs);
    this._drawMotes(time);
    this._drawBackAuras(time, cast, styles, poses, objects);
    this._drawBackProjectiles(time, cast, styles, poses, objects);
    this._drawTrails();
    this._drawWeapons(cast, styles, poses, attrs);
    this._drawOrbs(cast, styles, poses, attrs, time);
    this._drawFrontEffects(time, recent, cast, styles, poses, objects, frame);
    this._drawParticles(time);
    this._finishFrame(time, recent, poses);

    this._clearScissor();
    this._blend('none');
  }

  _drawBackground(time) {
    const p = this.programs.background.use();
    this._blend('none');
    p.texture('uTex', 0, this.textures.backdrop);
    p.v2('uResolution', this.width, this.height);
    p.f('uTime', time);
    p.v2('uPan', this.pan[0], this.pan[1]);
    this.quad.draw();
  }

  _drawFloor(time, poses, styles, attrs) {
    const l = this.layout;
    const p = this.programs.floor.use();
    this._blend('alpha');
    this._scissorField(0, 0, FIELD_W, FIELD_H, 70);
    p.v2('uResolution', this.width, this.height);
    p.v4('uBoardRect', l.x, l.y, l.w, l.h);
    p.f('uTime', time);
    p.f('uInset', closingWalls(time));
    p.v3a('uJadeA', JADE_A);
    p.v3a('uJadeB', JADE_B);
    p.v3a('uGold', GOLD);
    p.v2a('uOrbPos', this._orbPos);
    p.v3a('uOrbCol', this._orbCol);
    p.v1a('uOrbStrength', this._orbStrength);
    this.quad.draw();
    this._clearScissor();
    // 地板绘制结束时恢复 alpha 状态即可，后续 pass 自己设置混合模式。
  }

  _drawMotes(time) {
    const gl = this.gl;
    this._blend('add');
    const p = this.programs.motes.use();
    p.v2('uResolution', this.width, this.height);
    p.v4('uBoardRect', this.layout.x, this.layout.y, this.layout.w, this.layout.h);
    p.f('uTime', time);
    p.v3a('uGold', GOLD);
    p.v3a('uTeal', [0.22, 0.58, 0.52]);
    gl.bindVertexArray(this.quad.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 48);
    gl.bindVertexArray(null);
  }

  _castObjectColors(o, cast, styles) {
    const idx = o.index === 1 ? 1 : 0;
    return { style: styles[idx], fighter: cast[idx] };
  }

  _drawAura(mode, x, y, radius, progress, alpha, style, time, scissorRadius = radius, seed = 0) {
    const l = this.layout;
    const gl = this.gl;
    const p = this.programs.aura.use();
    this._blend('add');
    this._scissorField(x - scissorRadius, y - scissorRadius, x + scissorRadius, y + scissorRadius, 26);
    p.v2('uResolution', this.width, this.height);
    p.v4('uBoardRect', l.x, l.y, l.w, l.h);
    p.v2('uCenter', x, y);
    p.f('uRadius', radius);
    p.f('uProgress', progress);
    p.f('uTime', time);
    p.f('uSeed', seed);
    p.f('uAlpha', alpha);
    p.i('uMode', mode);
    p.v3a('uColor', style.colorLin);
    p.v3a('uAura', style.auraLin);
    this.quad.draw();
    this._clearScissor();
  }

  _drawBeam(mode, x, y, angle, length, width, strength, style, time, seed, scissor = true) {
    const l = this.layout;
    const p = this.programs.beam.use();
    this._blend('add');
    if (scissor) {
      const ex = x + Math.cos(angle) * length;
      const ey = y + Math.sin(angle) * length;
      const pad = width * 2.4 + 46;
      this._scissorField(Math.min(x, ex), Math.min(y, ey), Math.max(x, ex), Math.max(y, ey), pad);
    }
    p.v2('uResolution', this.width, this.height);
    p.v4('uBoardRect', l.x, l.y, l.w, l.h);
    p.v2('uStart', x, y);
    p.f('uAngle', angle);
    p.f('uLength', length);
    p.f('uWidth', width);
    p.f('uTime', time);
    p.f('uSeed', seed);
    p.f('uStrength', strength);
    p.i('uMode', mode);
    p.v3a('uColor', style.colorLin);
    p.v3a('uAura', style.auraLin);
    this.quad.draw();
    if (scissor) this._clearScissor();
  }

  _drawCord(poses, style, time, seed) {
    const a = poses[0], b = poses[1];
    const p = this.programs.cord.use();
    this._blend('add');
    this._scissorField(a.x, a.y, b.x, b.y, 26);
    p.v2('uResolution', this.width, this.height);
    p.v4('uBoardRect', this.layout.x, this.layout.y, this.layout.w, this.layout.h);
    p.v2('uA', a.x, a.y);
    p.v2('uB', b.x, b.y);
    p.f('uTime', time);
    p.f('uSeed', seed);
    p.v3a('uColor', style.colorLin);
    p.v3a('uAura', style.auraLin);
    this.quad.draw();
    this._clearScissor();
  }

  _drawBackAuras(time, cast, styles, poses, objects) {
    for (const o of objects) {
      if (time < o.start) continue;
      const { style } = this._castObjectColors(o, cast, styles);
      switch (o.kind) {
        case 'pool': {
          const radius = o.radius;
          const r = Math.min(radius, 1200);
          this._drawAura(0, o.x, o.y, radius, 0, 0.80, style, time, r, style.seed);
          break;
        }
        case 'mine': {
          const prog = clamp((time - o.start) / Math.max(0.01, o.armed - o.start), 0, 1);
          this._drawAura(3, o.x, o.y, o.radius, prog, 0.78, style, time, o.radius * 1.25, style.seed);
          break;
        }
        case 'bloom': {
          const prog = clamp((time - o.start) / Math.max(0.01, o.armed - o.start), 0, 1);
          this._drawAura(3, o.x, o.y, 24, prog, 0.68, style, time, 36, style.seed);
          break;
        }
        case 'gate': {
          const prog = clamp((time - o.start) / 0.52, 0, 1);
          this._drawAura(3, o.x, o.y, o.radius * 1.75, 0.62 + prog * 0.35, 0.34, style, time, o.radius * 2.1, style.seed);
          break;
        }
        case 'ripple':
        case 'echo': {
          const prog = clamp((time - o.start) / Math.max(0.01, o.end - o.start), 0, 1);
          this._drawAura(1, o.x, o.y, o.radius, prog, 0.86, style, time, o.radius * 1.08, style.seed);
          break;
        }
        case 'tremor': {
          const prog = clamp((time - o.start) / Math.max(0.01, o.end - o.start), 0, 1);
          this._drawAura(2, o.x, o.y, o.radius, prog, 0.90, style, time, o.radius * 1.08, style.seed);
          break;
        }
        case 'flask': {
          this._drawAura(0, o.x, o.y, o.radius * 2.1, 0, 0.34, style, time, o.radius * 2.1, style.seed);
          break;
        }
        case 'cord': {
          this._drawCord(poses, style, time, style.seed);
          break;
        }
        case 'ray':
        case 'cut': {
          if (time < o.armed) {
            const length = o.kind === 'ray' ? o.length : o.length;
            this._drawBeam(3, o.x, o.y, o.angle, length, o.radius, 0.92, style, time, style.seed);
          }
          break;
        }
        case 'shot': case 'hook': case 'feather': case 'rebound': case 'sword': {
          const tailLength = o.kind === 'feather' ? 54 : o.kind === 'rebound' ? 66 : o.kind === 'hook' ? 60 : o.kind === 'sword' ? 46 : 48;
          const tailWidth = o.kind === 'rebound' ? 10 : 7;
          const sx = o.x - Math.cos(o.angle) * tailLength;
          const sy = o.y - Math.sin(o.angle) * tailLength;
          this._drawBeam(2, sx, sy, o.angle, tailLength, tailWidth, 0.82, style, time, style.seed, false);
          // 剑尾需要贴合场地边界，直接按坐标画小段，不需要整幅裁剪。
          break;
        }
        default:
          break;
      }
    }
  }

  _drawSprite(name, x, y, halfW, halfH, angle, tint = [1, 1, 1, 1], alpha = 1, boost = 1.25, units = 'field') {
    const l = this.layout;
    const gl = this.gl;
    const p = this.programs.sprite.use();
    this._blend('alpha');
    const [cx, cy] = units === 'px' ? [x, y] : this.fieldToPx(x, y);
    p.v2('uResolution', this.width, this.height);
    p.v2('uCenterPx', cx, cy);
    const scale = units === 'px' ? 1 : l.scale;
    p.v2('uHalfPx', halfW * scale, halfH * scale);
    p.f('uAngle', angle);
    p.v4('uTint', tint[0], tint[1], tint[2], tint[3]);
    p.f('uAlpha', alpha);
    p.f('uBoost', boost);
    p.texture('uTex', 0, this.textures[`sprite:${name}`]);
    this.quad.draw();
  }

  _drawWeaponAt(x, y, angle, reach, weaponId, style, charge, pxCenter = null, scale = null, near = field.radius * ORB_VISUAL_SCALE - 3) {
    const gl = this.gl;
    const p = this.programs.weapon.use();
    this._blend('alpha');
    const center = pxCenter || this.fieldToPx(x, y);
    const sc = scale || this.layout.scale;
    p.v2('uResolution', this.width, this.height);
    p.v2('uCenterPx', center[0], center[1]);
    p.f('uScale', sc);
    p.f('uAngle', angle);
    p.v4('uLocalRect', near - 5, -27, reach + 14, 27);
    p.f('uReach', reach);
    p.f('uNear', near);
    p.i('uType', weaponId);
    p.f('uCharge', charge ? 1 : 0);
    p.f('uTime', this.time);
    p.v3a('uColor', style.colorLin);
    p.v3a('uRobe', style.robeLin);
    p.f('uFade', 1);
    this.quad.draw();
  }

  _drawBackProjectiles(time, cast, styles, poses, objects) {
    for (const o of objects) {
      if (time < o.start) continue;
      const { style, fighter } = this._castObjectColors(o, cast, styles);
      switch (o.kind) {
        case 'gate': {
          const f = (o.radius || 32) / 32;
          this._drawSprite('gate', o.x, o.y, 22 * f, 46 * f, o.angle, [1, 1, 1, 1], 1, 1.30);
          break;
        }
        case 'mine': {
          const spin = time * 0.75 + (style.seed || 0);
          const alpha = time < o.armed ? 0.96 : 0.66;
          this._drawSprite('umbrella', o.x, o.y, o.radius * 1.39, o.radius * 1.39, spin, [1, 1, 1, 1], alpha, 1.28);
          break;
        }
        case 'flask': {
          const bob = Math.sin(time * 5 + style.seed) * 1.2;
          this._drawSprite('gourd', o.x, o.y + bob, o.radius * 0.92, o.radius * 1.4, 0.15, [1, 1, 1, 1], 1, 1.1);
          break;
        }
        case 'shot': {
          this._drawSprite('petal', o.x, o.y, o.radius * 0.66, o.radius * 1.65, o.angle + Math.PI / 2, [1, 1, 1, 1], 1, 1.38);
          break;
        }
        case 'feather': {
          this._drawSprite('feather', o.x, o.y, o.radius * 0.78, o.radius * 1.9, o.angle + Math.PI / 2, [1, 1, 1, 1], 1, 1.45);
          break;
        }
        case 'sword': {
          this._drawWeaponAt(o.x, o.y, o.angle, 46, 0, style, true, null, null, -8);
          break;
        }
        case 'hook': {
          this._drawWeaponAt(o.x, o.y, o.angle, 47, 1, style, true, null, null, -9);
          break;
        }
        case 'rebound': {
          this._drawWeaponAt(o.x, o.y, o.angle, 44, 2, style, true, null, null, -10);
          break;
        }
        default:
          break;
      }
    }
  }

  _drawTrails() {
    this._blend('add');
    this.trails.draw({
      width: this.width,
      height: this.height,
      boardRect: [this.layout.x, this.layout.y, this.layout.w, this.layout.h],
    });
  }

  _drawWeapons(cast, styles, poses, attrs) {
    for (let i = 0; i < 2; i++) {
      const f = cast[i], pose = poses[i], style = styles[i];
      if (f.dummy || f.id === 'heart') continue;
      const count = f.id === 'pear' ? Math.max(1, pose.swords || 1) : 1;
      const reach = weaponry[f.id].reach;
      for (let k = 0; k < count; k++) {
        const angle = pose.angle + (count > 1 ? (k * Math.PI * 2) / count : 0);
        this._drawWeaponAt(pose.x, pose.y, angle, reach, style.weaponId, style, attrs[i].charge);
      }
    }
  }

  _drawOrbs(cast, styles, poses, attrs, time) {
    const gl = this.gl;
    const p = this.programs.orb.use();
    this._blend('alpha');
    for (let i = 0; i < 2; i++) {
      const f = cast[i], st = styles[i], pose = poses[i], a = attrs[i];
      p.v2('uResolution', this.width, this.height);
      p.v2('uCenterPx', a.px[0], a.px[1]);
      p.f('uRadiusPx', field.radius * ORB_VISUAL_SCALE * this.layout.scale);
      p.f('uTime', time);
      p.f('uSeed', st.seed);
      p.v3a('uColor', st.colorLin);
      p.v3a('uRobe', st.robeLin);
      p.v3a('uHair', st.hairLin);
      p.v3a('uDeep', st.deepLin);
      p.v3a('uAura', st.auraLin);
      p.f('uFacing', i === 0 ? 1 : -1);
      p.f('uCharge', a.charge ? 1 : 0);
      p.f('uShield', a.shield ? 1 : 0);
      p.f('uWine', a.wine ? 1 : 0);
      p.f('uHurt', a.hurt);
      p.f('uOpacity', a.opacity);
      p.i('uLook', st.lookId);
      p.f('uDummy', st.dummy ? 1 : 0);
      p.f('uGlyphAmt', 0.70);
      p.texture('uGlyph', 0, this.textures[`glyph:${f.id}`]);
      this.quad.draw();
    }
  }

  _drawFanProjectile(fan, style, time) {
    if (!fan) return;
    const glow = fan.mode === 'skill2' || fan.phase === 'stuck' ? 1.30 : 1.12;
    this._drawSprite('fan', fan.x, fan.y, fan.radius * 2.35, fan.radius * 2.35, fan.spinAngle, [1, 1, 1, 1], 1, glow);
    // 扇心的一圈灵光，帮助判断它是否仍被握着。
    const auraR = fan.radius * 2.1;
    const mode = fan.phase === 'stuck' && fan.explosionAt > 0 ? 3 : 0;
    const prog = fan.phase === 'stuck' && fan.explosionAt > 0
      ? clamp(1 - (fan.explosionAt - time) / 2.0, 0, 1) : 0.4;
    this._drawAura(mode, fan.x, fan.y, auraR, prog, 0.38, style, time, auraR * 1.2, style.seed);
  }

  _drawFrontEffects(time, recent, cast, styles, poses, objects, frame) {
    // 进行中的大招：风线与落旒斩。
    for (const o of objects) {
      if (time < o.start) continue;
      if (o.kind !== 'ray' && o.kind !== 'cut') continue;
      if (time < o.armed) continue;
      if (o.kind === 'cut') {
        const { style } = this._castObjectColors(o, cast, styles);
        const fade = clamp((o.end - time) * 5.2, 0.25, 1);
        this._drawBeam(1, o.x, o.y, o.angle, o.length, o.radius, fade, style, time, style.seed);
      } else {
        const { style } = this._castObjectColors(o, cast, styles);
        const len = o.stop ? Math.min(o.length, o.stop) : o.length;
        const fade = clamp((o.end - time) * 5.2, 0.35, 1);
        this._drawBeam(0, o.x, o.y, o.angle, len, o.radius, fade, style, time, style.seed);
      }
    }

    // 门的火花与反震环。
    for (const o of objects) {
      if (o.kind !== 'gate') continue;
      if (o.spark && time - o.spark < 0.34) {
        const { style } = this._castObjectColors(o, cast, styles);
        const prog = clamp((time - o.spark) / 0.34, 0, 1);
        this._drawAura(1, o.x, o.y, 80, prog, 0.86, style, time, 92, style.seed);
        this._drawAura(1, o.x, o.y, 48, prog, 0.7, style, time, 54, style.seed + 1.7);
      }
    }
    // 伞阵炸开。
    for (const o of objects) {
      if (o.kind !== 'mine' || !o.fired) continue;
      const age = time - o.armed;
      if (age >= 0 && age < 0.28) {
        const { style } = this._castObjectColors(o, cast, styles);
        this._drawAura(4, o.x, o.y, 86, clamp(age / 0.28, 0, 1), 0.9, style, time, 92, style.seed);
      }
    }
    // 心念扇与雷钉。
    if (frame.fan) {
      const owner = frame.fan.owner === 1 ? 1 : 0;
      this._drawFanProjectile(frame.fan, styles[owner], time);
    }
    if (frame.bombs) {
      for (const bomb of frame.bombs) {
        const st = styles[bomb.owner === 1 ? 1 : 0] || styles[0];
        this._drawAura(5, bomb.x, bomb.y, 16, 0, 0.86, st, time, 26, st.seed + bomb.x * 0.01);
      }
    }

    // 命中爆点与反震环。所有位置只来自事件，不依赖帧序号。
    for (const e of recent) {
      const age = time - e.time;
      if (age < 0) continue;
      if (e.kind === 'attack' && e.special && e.damage && age <= 0.46) {
        const st = styles[e.index === 1 ? 1 : 0];
        const heavy = e.damage >= 10 || e.style === 'cut' || e.style === 'mine';
        this._drawAura(
          4, e.x, e.y, heavy ? 160 : 112, clamp(age / 0.46, 0, 1), 0.92,
          st, time, heavy ? 166 : 118, st.seed,
        );
        if (heavy) {
          this._drawAura(1, e.x, e.y, 54, clamp(age / 0.32, 0, 1), 0.55, st, time, 60, st.seed + 2.2);
        }
      } else if (e.kind === 'blast' && e.exploded && age <= 0.36) {
        const st = styles[e.index === 1 ? 1 : 0];
        this._drawAura(4, e.x, e.y, 96, clamp(age / 0.36, 0, 1), 0.80, st, time, 102, st.seed);
      } else if (e.kind === 'mode' && age <= 0.5) {
        const st = styles[e.index === 1 ? 1 : 0];
        this._drawAura(2, e.x, e.y, 150, clamp(age / 0.5, 0, 1), 0.7, st, time, 160, st.seed);
      } else if (e.kind === 'deflect' && age <= 0.28) {
        const st = styles[e.index === 1 ? 1 : 0];
        this._drawAura(4, e.x, e.y, 70, clamp(age / 0.28, 0, 1), 0.7, st, time, 76, st.seed);
      }
    }
  }

  _drawParticles(time) {
    this._blend('add');
    this.particles.draw({
      width: this.width,
      height: this.height,
      boardRect: [this.layout.x, this.layout.y, this.layout.w, this.layout.h],
      time,
    });
  }

  // ---------- 泛光与合成 ----------
  _finishFrame(time, recent, poses) {
    const gl = this.gl;
    this._clearScissor();
    this._blend('none');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);

    // 1) 高光提取到半分辨率。
    this.bloom[0].bind();
    let p = this.programs.bright.use();
    p.texture('uScene', 0, this.scene.texture);
    p.v2('uTexel', 1 / this.width, 1 / this.height);
    this.quad.draw();

    // 2) 逐级下采样。
    p = this.programs.downsample.use();
    for (let i = 1; i < BLOOM_LEVELS; i++) {
      this.bloom[i].bind();
      p.texture('uTex', 0, this.bloom[i - 1].texture);
      p.v2('uTexel', 1 / this.bloom[i - 1].width, 1 / this.bloom[i - 1].height);
      this.quad.draw();
    }

    // 3) 每一级做可分离高斯模糊（H → V）。
    p = this.programs.blur.use();
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const src = this.bloom[i];
      const tmp = this.temp[i];
      tmp.bind();
      p.texture('uTex', 0, src.texture);
      p.v2('uDir', 1 / src.width, 0);
      this.quad.draw();
      src.bind();
      p.texture('uTex', 0, tmp.texture);
      p.v2('uDir', 0, 1 / tmp.height);
      this.quad.draw();
    }

    // 4) 合成、冲击波、暗角、颗粒与色域转换。
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    p = this.programs.composite.use();
    p.texture('uScene', 0, this.scene.texture);
    for (let i = 0; i < BLOOM_LEVELS; i++) p.texture(`uBloom${i}`, i + 1, this.bloom[i].texture);
    p.v2('uResolution', this.width, this.height);
    p.f('uTime', time);
    p.f('uBloomStrength', 0.92);
    p.f('uExposure', 1.02);

    const heavy = lastEvent(recent, (e) => e.kind === 'attack' && e.special && e.damage >= 10 && time - e.time >= 0 && time - e.time <= 0.46)
      || lastEvent(recent, (e) => e.kind === 'blast' && e.exploded && time - e.time >= 0 && time - e.time <= 0.36);
    let shockCenter = [0.5, 0.5], shockRadius = 0.1, shockStrength = 0, shake = [0, 0], flash = 0;
    if (heavy) {
      const age = time - heavy.time;
      const maxAge = heavy.kind === 'blast' ? 0.36 : 0.46;
      const u = clamp(age / maxAge, 0, 1);
      const [sx, sy] = this.fieldToPx(heavy.x, heavy.y);
      shockCenter = [sx / this.width, 1 - sy / this.height];
      const worldRadius = 20 + (heavy.kind === 'blast' ? 90 : 138) * Math.pow(u, 0.72);
      shockRadius = worldRadius * this.layout.scale / this.height;
      shockStrength = Math.pow(1 - u, 1.35);
      if (age < 0.25) {
        const amp = 0.0028 * (1 - age / 0.25);
        shake = [Math.sin(age * 112 + heavy.x * 0.07) * amp, Math.cos(age * 89 + heavy.y * 0.05) * amp];
      }
      flash = age < 0.16 ? (1 - age / 0.16) * 0.20 : 0;
    }
    p.v2('uShockCenter', shockCenter[0], shockCenter[1]);
    p.f('uShockRadius', shockRadius);
    p.f('uShockStrength', shockStrength);
    p.v2('uShake', shake[0], shake[1]);
    p.f('uFlash', flash);
    this.quad.draw();
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    this._disposeTargets();
    if (this.trails) this.trails.dispose();
    if (this.particles) this.particles.dispose();
    if (this.quad) this.quad.dispose();
    for (const t of Object.values(this.textures)) {
      if (typeof t === 'object') gl.deleteTexture(t);
    }
    for (const p of Object.values(this.programs)) gl.deleteProgram(p.program);
    // 释放上下文，反复导出 MP4 时不会把浏览器的 WebGL 上下文额度耗光。
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.ready = false;
  }
}
