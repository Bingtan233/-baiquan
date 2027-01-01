// 2D 标注层：血条药丸、状态灵点、闪避提示与伤害数字。
// 场景本体、光效与粒子都在 WebGL 里；这里只负责清晰的文字信息。
import { field } from '../core/config.js';
import { interpolate } from '../core/timeline.js';
import { orbStyle, rgba, ORB_VISUAL_SCALE } from './visuals.js';

const MAX_X = field.width;

function inFieldLayout(layout, x, y) {
  return [layout.x + x * layout.scale, layout.y + y * layout.scale];
}

function ellipsePip(ctx, x, y, r, fill, glow) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (glow) {
    ctx.strokeStyle = glow;
    ctx.lineWidth = Math.max(1, r * 0.55);
    ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  const rr = Math.min(r, h / 2, w / 2);
  ctx.roundRect(x, y, w, h, rr);
}

export function drawArenaOverlay(ctx, { match, time, recent, layout, dpr = 1, motion = true }) {
  const canvas = ctx.canvas;
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const unit = 1; // 坐标已经是设备像素，字号以 CSS px 乘 dpr 为准
  const fontUi = `${Math.max(1, dpr)}px`;
  const poses = interpolate(match, time);
  const cast = [match.left, match.right];

  // 状态灵点：颜色和位置沿用原版语义，但换成柔光圆点。
  const pips = (x, y, count, colors, radius = 2.4, spacing = 6.2) => {
    for (let k = 0; k < count; k++) {
      const px = x - ((count - 1) * spacing) / 2 + k * spacing;
      const [cx, cy] = inFieldLayout(layout, px, y);
      ellipsePip(ctx, cx, cy, radius * layout.scale, colors[k % colors.length], rgba('#0b100e', 0.8));
    }
  };

  // 血条药丸。
  for (let i = 0; i < 2; i++) {
    const p = poses[i];
    const f = cast[i];
    const style = orbStyle(f);
    const x = Math.max(32, Math.min(MAX_X - 32, p.x));
    const y = Math.max(17, p.y - (field.radius * ORB_VISUAL_SCALE + 12));
    const [cx, cy] = inFieldLayout(layout, x, y);
    ctx.font = `700 ${12 * dpr}px "Microsoft YaHei","PingFang SC",system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = String(p.hp);
    const tw = ctx.measureText(text).width;
    const padX = 7 * dpr;
    const w = Math.max(34 * dpr, tw + padX * 2 + 8 * dpr);
    const h = 17 * dpr;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 6 * dpr;
    ctx.fillStyle = 'rgba(10,16,14,.80)';
    roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(style.color, 0.62);
    ctx.lineWidth = 1 * dpr;
    roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - w / 2 + 8 * dpr, cy, 2.1 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = p.hp <= f.hp * 0.28 ? '#ff9e83' : style.color;
    ctx.fill();
    ctx.fillStyle = p.hp <= f.hp * 0.28 ? '#ffd2c2' : '#fff2da';
    ctx.fillText(text, cx + 3.5 * dpr, cy + 0.6 * dpr);
  }

  // 状态点与梨印。
  for (let i = 0; i < 2; i++) {
    const p = poses[i];
    const f = cast[i];
    const style = orbStyle(f);
    const top = field.radius * ORB_VISUAL_SCALE;
    if (p.marks) pips(p.x, p.y - top - 17, p.marks, ['#ffd9e4', '#c76a8c'], 2.2, 6.5);
    if (p.fateMarks) pips(p.x, p.y - top - 17, p.fateMarks, ['#ff9a86', '#e86f62'], 2.2, 6.3);
    if (p.skyMarks) pips(p.x, p.y - top - (p.fateMarks ? 24 : 17), p.skyMarks, ['#cdb8ff', '#9a83e8'], 2.2, 6.3);
    if (p.rainStacks) pips(p.x, p.y + top + 11, p.rainStacks, ['#8fe0e6', '#b8f4fa'], 2.0, 5.6);
    if (p.kingCharge) pips(p.x, p.y + top + 11, p.kingCharge, ['#ffd27a', '#f2b355'], 2.0, 6.2);
    if (p.wineStacks) pips(p.x, p.y + top + 11, p.wineStacks, ['#b7e39a', '#74b86b'], 2.0, 6.2);
    if (time < (p.pullDodgeUntil || 0)) {
      const [tx, ty] = inFieldLayout(layout, Math.max(54, Math.min(MAX_X - 54, p.x)), p.y + top + 28);
      ctx.font = `700 ${10.5 * dpr}px "Microsoft YaHei","PingFang SC",sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.2 * dpr;
      ctx.strokeStyle = 'rgba(12,18,15,.82)';
      ctx.fillStyle = '#ffd27a';
      const label = '闪避 80%';
      ctx.strokeText(label, tx, ty);
      ctx.fillText(label, tx, ty);
    }
  }

  // 伤害/回复飘字。先找到每个攻击者最新的一条，避免一帧蹦出多个数字。
  const latest = [0, 1].map((i) => {
    for (let k = recent.length - 1; k >= 0; k--) {
      const e = recent[k];
      if (e.kind === 'attack' && e.index === i && time - e.time < 0.65) return e;
    }
    return null;
  });
  for (const e of recent) {
    const age = time - e.time;
    const life = e.kind === 'attack' ? 0.72 : 0.25;
    if (age < 0 || age > life) continue;
    if (e.kind === 'attack' && latest[e.index] !== e) continue;
    if (e.kind !== 'attack' && e.kind !== 'heal') continue;
    const [px, py] = inFieldLayout(layout, e.x, e.y - 27 - age * 47);
    const tint = e.kind === 'attack' ? cast[e.index].color : e.kind === 'heal' ? '#ffe2a8' : '#a3c0af';
    let label;
    if (e.kind === 'heal') {
      label = `+${e.amount}`;
    } else {
      let total = e.damage;
      if (e.style === 'ray') {
        total = recent.reduce((sum, hit) => sum + (
          hit.castId === e.castId && hit.kind === 'attack' && time - hit.time < 0.65 ? hit.damage : 0
        ), 0);
      }
      label = e.dodged ? '闪避' : total ? `−${total}` : '格挡';
    }
    const heavy = e.kind === 'attack' && e.special && e.damage >= 10;
    const size = heavy ? 32 : e.kind === 'heal' ? 17 : e.kind === 'attack' && e.special ? 20 : 18;
    ctx.font = `800 ${size * dpr}px "Microsoft YaHei","PingFang SC","Songti SC",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const alpha = Math.min(1, (1 - age / life) * 1.6);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 4.2 * dpr;
    ctx.strokeStyle = 'rgba(10,16,14,.85)';
    ctx.strokeText(label, px, py);
    ctx.fillStyle = e.dodged ? '#d9c8f5' : e.kind === 'heal' ? '#ffe1a2' : heavy ? '#ffe29a' : '#fff3de';
    ctx.fillText(label, px, py);
    if (tint) {
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillStyle = tint;
      ctx.fillText(label, px, py);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export class ArenaOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize(width, height) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  draw({ match, time, recent, layout, dpr, motion = true }) {
    drawArenaOverlay(this.ctx, { match, time, recent, layout, dpr, motion });
  }
}
