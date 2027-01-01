import { GLProgram, mulberry32, hashString } from './gl.js';
import { PARTICLE_VS, PARTICLE_FS } from './shaders/effects.js';

const STRIDE = 15; // origin(2) velocity(2) meta(4) color(4) physics(2) seed(1)
const CAPACITY = 4096;

const GOLD = [0.78, 0.47, 0.19];
const WHITE = [1.0, 0.89, 0.72];
const DUST = [0.26, 0.29, 0.25];
const EMBER = [1.0, 0.42, 0.12];
const LEAF = [0.42, 0.80, 0.30];
const TEAL = [0.30, 0.72, 0.69];

function eventSeed(e) {
  return hashString(`${e.kind}|${e.time.toFixed(4)}|${e.index ?? 'x'}|${(e.x ?? 0).toFixed(2)}|${(e.y ?? 0).toFixed(2)}|${e.damage ?? 0}|${e.move ?? ''}`);
}

function pick(list, r) {
  return list[Math.min(list.length - 1, Math.floor(r * list.length))];
}

export class ParticleBatch {
  constructor(gl) {
    this.gl = gl;
    this.program = new GLProgram(gl, PARTICLE_VS, PARTICLE_FS, { label: 'particles' });
    this.data = new Float32Array(CAPACITY * STRIDE);
    this.list = [];
    this.count = 0;
    this.vao = gl.createVertexArray();
    const quad = gl.createBuffer();
    const inst = gl.createBuffer();
    this.instBuffer = inst;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const stride = STRIDE * 4;
    const add = (loc, size, offset) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(loc, 1);
    };
    add(1, 2, 0);
    add(2, 2, 8);
    add(3, 4, 16);
    add(4, 4, 32);
    add(5, 2, 48);
    add(6, 1, 56);
    gl.bindVertexArray(null);
  }

  add(originX, originY, vx, vy, start, life, size, shape, color, alpha, gravity, drag, seed) {
    if (this.list.length >= CAPACITY * STRIDE) return;
    this.list.push(
      originX, originY, vx, vy,
      start, life, size, shape,
      color[0], color[1], color[2], alpha,
      gravity, drag, seed,
    );
  }

  burst(x, y, count, opts, evTime, style, rand) {
    const colors = opts.colors || [style?.colorLin || GOLD, style?.auraLin || WHITE, WHITE];
    for (let i = 0; i < count; i++) {
      const a = opts.angle !== undefined
        ? opts.angle + (rand() - 0.5) * (opts.spread ?? 2.2)
        : rand() * Math.PI * 2;
      const speed = (opts.speedMin ?? 30) + rand() * ((opts.speedMax ?? 160) - (opts.speedMin ?? 30));
      const shape = opts.shape !== undefined ? opts.shape : (rand() < 0.48 ? 1 : 0);
      const life = (opts.lifeMin ?? 0.30) + rand() * ((opts.lifeMax ?? 0.72) - (opts.lifeMin ?? 0.30));
      this.add(
        x + (rand() - 0.5) * (opts.jitter ?? 2),
        y + (rand() - 0.5) * (opts.jitter ?? 2),
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        evTime, life,
        (opts.sizeMin ?? 1.2) + rand() * ((opts.sizeMax ?? 3.2) - (opts.sizeMin ?? 1.2)),
        shape,
        pick(colors, rand()),
        (opts.alpha ?? 0.85) * (0.65 + rand() * 0.35),
        opts.gravity ?? 180,
        opts.drag ?? 2.1,
        rand(),
      );
    }
  }

  collect({ recent, time, styles }) {
    this.list.length = 0;
    for (const e of recent) {
      const age = time - e.time;
      if (age < -0.02) continue;
      if (age > 1.1) continue;
      const style = e.index !== undefined ? styles[e.index] : null;
      const rand = mulberry32(eventSeed(e));
      const evTime = e.time;
      const x = e.x ?? 0, y = e.y ?? 0;
      switch (e.kind) {
        case 'cast': {
          // 起手时向四周散开的一圈元素光屑。
          this.burst(x, y, 18, {
            colors: [style?.auraLin || WHITE, style?.colorLin || GOLD, WHITE],
            speedMin: 30, speedMax: 150, gravity: -25, drag: 2.6,
            lifeMin: 0.35, lifeMax: 0.75, sizeMin: 1.0, sizeMax: 2.8, alpha: 0.65,
          }, evTime, style, rand);
          break;
        }
        case 'attack': {
          if (e.dodged) {
            this.burst(x, y, 9, {
              colors: [style?.auraLin || WHITE, [0.82, 0.76, 0.95]],
              speedMin: 15, speedMax: 70, gravity: -5, drag: 3.0,
              lifeMin: 0.28, lifeMax: 0.55, sizeMin: 1.0, sizeMax: 2.2, alpha: 0.5,
            }, evTime, style, rand);
            break;
          }
          if (!e.damage) {
            this.burst(x, y, 6, {
              colors: [WHITE, style?.auraLin || WHITE],
              speedMin: 20, speedMax: 90, gravity: 90, drag: 2.5,
              lifeMin: 0.2, lifeMax: 0.4, sizeMin: 0.9, sizeMax: 2.0, alpha: 0.55,
            }, evTime, style, rand);
            break;
          }
          const heavy = e.special || e.damage >= 10;
          const colorSet = [style?.colorLin || GOLD, style?.auraLin || WHITE, WHITE, GOLD];
          if (e.style === 'cut' || e.style === 'mine') colorSet.unshift(EMBER);
          this.burst(x, y, heavy ? 30 : 9, {
            colors: colorSet,
            speedMin: heavy ? 70 : 28, speedMax: heavy ? 330 : 140,
            gravity: heavy ? 300 : 160, drag: heavy ? 1.6 : 2.2,
            lifeMin: 0.22, lifeMax: heavy ? 0.72 : 0.48,
            sizeMin: heavy ? 1.4 : 0.9, sizeMax: heavy ? 3.8 : 2.2,
            alpha: heavy ? 0.95 : 0.68, spread: 5.8,
          }, evTime, style, rand);
          // 重击时补一圈慢速尘埃，让爆发更有体积。
          if (heavy) {
            this.burst(x, y, 12, {
              colors: [DUST, style?.deepLin || DUST, style?.robeLin || DUST],
              speedMin: 16, speedMax: 80, gravity: 55, drag: 3.4,
              lifeMin: 0.35, lifeMax: 0.72, sizeMin: 2.0, sizeMax: 4.8, alpha: 0.30,
            }, evTime, style, rand);
          }
          break;
        }
        case 'heal': {
          const colors = [style?.auraLin || TEAL, [1.0, 0.82, 0.44], [0.58, 0.95, 0.62]];
          this.burst(x, y, 20, {
            colors, angle: -Math.PI / 2, spread: 2.5,
            speedMin: 22, speedMax: 92, gravity: -35, drag: 1.7,
            lifeMin: 0.38, lifeMax: 0.82, sizeMin: 1.1, sizeMax: 3.0, alpha: 0.70, jitter: 14,
          }, evTime, style, rand);
          break;
        }
        case 'mode': {
          this.burst(x, y, 36, {
            colors: [LEAF, style?.auraLin || LEAF, GOLD],
            speedMin: 60, speedMax: 260, gravity: 95, drag: 2.1,
            lifeMin: 0.42, lifeMax: 0.85, sizeMin: 1.2, sizeMax: 3.2, alpha: 0.82,
          }, evTime, style, rand);
          break;
        }
        case 'haste': {
          this.burst(x, y, 13, {
            colors: [style?.auraLin || TEAL, WHITE],
            speedMin: 35, speedMax: 140, gravity: 0, drag: 3.1,
            lifeMin: 0.22, lifeMax: 0.46, sizeMin: 0.9, sizeMax: 2.0, alpha: 0.6, shape: 1,
          }, evTime, style, rand);
          break;
        }
        case 'wall': {
          this.burst(x, y, 3, {
            colors: [DUST, [0.42, 0.38, 0.29]],
            speedMin: 18, speedMax: 70, gravity: 160, drag: 2.8,
            lifeMin: 0.18, lifeMax: 0.38, sizeMin: 0.7, sizeMax: 1.8, alpha: 0.34, jitter: 4,
          }, evTime, style, rand);
          break;
        }
        case 'bump': {
          this.burst(x, y, 5, {
            colors: [DUST, [0.62, 0.54, 0.38]],
            speedMin: 22, speedMax: 88, gravity: 110, drag: 2.6,
            lifeMin: 0.2, lifeMax: 0.42, sizeMin: 0.8, sizeMax: 1.8, alpha: 0.42,
          }, evTime, style, rand);
          break;
        }
        case 'clash':
        case 'deflect': {
          this.burst(x, y, e.kind === 'clash' ? 20 : 18, {
            colors: [WHITE, GOLD, style?.auraLin || WHITE, EMBER],
            speedMin: 70, speedMax: 260, gravity: 190, drag: 2.0,
            lifeMin: 0.22, lifeMax: 0.55, sizeMin: 1.0, sizeMax: 2.8, alpha: 0.9,
          }, evTime, style, rand);
          break;
        }
        case 'bomb': {
          this.burst(x, y, 8, {
            colors: [EMBER, GOLD, WHITE],
            speedMin: 25, speedMax: 100, gravity: 120, drag: 2.0,
            lifeMin: 0.25, lifeMax: 0.5, sizeMin: 1.0, sizeMax: 2.4, alpha: 0.75,
          }, evTime, style, rand);
          break;
        }
        case 'blast': {
          this.burst(x, y, 26, {
            colors: [EMBER, GOLD, WHITE, [0.35, 0.22, 0.18]],
            speedMin: 50, speedMax: 230, gravity: 170, drag: 2.0,
            lifeMin: 0.3, lifeMax: 0.66, sizeMin: 1.4, sizeMax: 3.6, alpha: 0.85,
          }, evTime, style, rand);
          break;
        }
        default:
          break;
      }
    }
  }

  draw({ width, height, boardRect, time }) {
    this.count = Math.min(CAPACITY, Math.floor(this.list.length / STRIDE));
    if (!this.count) return;
    const gl = this.gl;
    this.program.use();
    this.program.v2('uResolution', width, height);
    this.program.v4('uBoardRect', boardRect[0], boardRect[1], boardRect[2], boardRect[3]);
    this.program.f('uTime', time);
    this.data.set(this.list.slice(0, this.count * STRIDE));
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * STRIDE));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.instBuffer);
  }
}
