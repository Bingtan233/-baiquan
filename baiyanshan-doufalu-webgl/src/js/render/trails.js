import { field, weaponry } from '../core/config.js';
import { ORB_VISUAL_SCALE } from './visuals.js';
import { interpolate } from '../core/timeline.js';
import { GLProgram } from './gl.js';
import { TRAIL_VS, TRAIL_FS } from './shaders/effects.js';

const TRAIL_STRIDE = 7; // pos(2) + rgba(4) + edge(1)
const TRAIL_SAMPLES = 8;
const TRAIL_WINDOW = 0.16;

function rgba(linear, alpha) {
  return [linear[0], linear[1], linear[2], alpha];
}

function addRibbon(data, points) {
  // points: oldest → newest，每点 {x,y,halfWidth,color:[r,g,b,a]}
  if (points.length < 2) return;
  const v = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const aL = { x: a.x + nx * a.halfWidth, y: a.y + ny * a.halfWidth };
    const aR = { x: a.x - nx * a.halfWidth, y: a.y - ny * a.halfWidth };
    const bL = { x: b.x + nx * b.halfWidth, y: b.y + ny * b.halfWidth };
    const bR = { x: b.x - nx * b.halfWidth, y: b.y - ny * b.halfWidth };
    const tri = (p, edge, color) => {
      v.push(p.x, p.y, color[0], color[1], color[2], color[3], edge);
    };
    tri(aL, -1, a.color); tri(aR, 1, a.color); tri(bL, -1, b.color);
    tri(aR, 1, a.color); tri(bR, 1, b.color); tri(bL, -1, b.color);
  }
  for (let i = 0; i < v.length; i++) data.push(v[i]);
}

function addFan(data, samples, inner, outer) {
  // samples: oldest → newest，每点 {x,y,angle,color:[r,g,b,a]}
  if (samples.length < 2) return;
  const vertex = (s, radius) => {
    const x = s.x + Math.cos(s.angle) * radius;
    const y = s.y + Math.sin(s.angle) * radius;
    return [x, y, s.color[0], s.color[1], s.color[2], s.color[3], 0];
  };
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const aInner = vertex(a, inner), aOuter = vertex(a, outer);
    const bInner = vertex(b, inner), bOuter = vertex(b, outer);
    for (const v of [aInner, aOuter, bInner, aOuter, bOuter, bInner]) {
      for (const n of v) data.push(n);
    }
  }
}

export class TrailBatch {
  constructor(gl) {
    this.gl = gl;
    this.program = new GLProgram(gl, TRAIL_VS, TRAIL_FS, { label: 'trails' });
    this.capacity = 16384;
    this.data = new Float32Array(this.capacity * TRAIL_STRIDE);
    this.count = 0;
    this.vao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, TRAIL_STRIDE * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, TRAIL_STRIDE * 4, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, TRAIL_STRIDE * 4, 24);
    gl.bindVertexArray(null);
  }

  collect({ match, time, recent, poses, cast, styles, frame }) {
    this.count = 0;
    const list = [];
    // 取回一小段历史位置/角度，直接向 GPU 送条带。
    const history = [];
    for (let k = 0; k < TRAIL_SAMPLES; k++) {
      const tt = Math.max(0, time - TRAIL_WINDOW * (1 - k / (TRAIL_SAMPLES - 1)));
      history.push(interpolate(match, tt));
    }

    // 灵珠的拖尾：宽晕 + 细白芯。
    for (let i = 0; i < 2; i++) {
      const poseNow = poses[i];
      if (!poseNow || poseNow.hp <= 0) continue;
      const points = history.map((h, k) => h[i]);
      const first = points[0], last = points[points.length - 1];
      const moved = Math.hypot(last.x - first.x, last.y - first.y);
      if (moved < 6) continue;
      const style = styles[i];
      const color = style.trailLin;
      const ribbon = [];
      const core = [];
      for (let k = 0; k < points.length; k++) {
        const t = k / (points.length - 1);
        ribbon.push({
          ...points[k],
          halfWidth: 3.2 + t * 8.2,
          color: rgba(color, 0.015 + t * 0.11),
        });
        core.push({
          ...points[k],
          halfWidth: 1.0 + t * 2.5,
          color: rgba(style.auraLin, 0.0 + t * 0.055),
        });
      }
      addRibbon(list, ribbon);
      addRibbon(list, core);
      // 疾行时把拖尾稍微抬亮。
      if (moved > 70) {
        const bright = ribbon.map((p, k) => ({ ...p, halfWidth: p.halfWidth * 0.65, color: rgba(style.auraLin, 0.0 + (k / (points.length - 1)) * 0.05) }));
        addRibbon(list, bright);
      }
    }

    // 法器挥动的扇形残影。
    for (let i = 0; i < 2; i++) {
      const f = cast[i];
      if (f.dummy || f.id === 'heart') continue;
      const swordCount = f.id === 'pear' ? Math.max(1, poses[i]?.swords || 1) : 1;
      const attackBoost = recent.some((e) => e.kind === 'attack' && e.index === i && time - e.time < 0.25) ? 1 : 0;
      const charged = (poses[i]?.qi || 0) >= Math.min(...f.skills.map((s) => s.cost));
      const baseAlpha = 0.008 + attackBoost * 0.15 + (charged ? 0.005 : 0);
      const reach = weaponry[f.id].reach;
      const inner = field.radius * ORB_VISUAL_SCALE - 2;
      for (let s = 0; s < swordCount; s++) {
        const offset = swordCount > 1 ? (s * Math.PI * 2) / swordCount : 0;
        const samples = history.map((h, k) => {
          const p = h[i];
          const t = k / (history.length - 1);
          return {
            x: p.x, y: p.y, angle: p.angle + offset,
            color: rgba(styles[i].trailLin, 0.006 + t * baseAlpha),
          };
        });
        addFan(list, samples, inner, reach);
      }
    }

    const max = Math.min(this.capacity, Math.floor(list.length / TRAIL_STRIDE));
    this.data.set(list.slice(0, max * TRAIL_STRIDE));
    this.count = max;
  }

  draw({ width, height, boardRect }) {
    if (!this.count) return;
    const gl = this.gl;
    this.program.use();
    this.program.v2('uResolution', width, height);
    this.program.v4('uBoardRect', boardRect[0], boardRect[1], boardRect[2], boardRect[3]);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * TRAIL_STRIDE));
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
  }
}
