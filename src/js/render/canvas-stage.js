// Canvas2D 兼容舞台：没有 WebGL2 时的降级渲染。
// 保留玄玉台、灵珠、简化法器与阵法，所有游戏逻辑与标注层都照常工作。
import { field, weaponry } from '../core/config.js';
import { closingWalls } from '../core/duel.js';
import { interpolate, frameAt } from '../core/timeline.js';
import { orbStyle, rgba } from './visuals.js';

const FIELD_W = field.width;
const FIELD_H = field.height;

function fitBoard(width, height, dpr) {
  const sx = width / dpr, sy = height / dpr;
  const padX = Math.max(16, sx * 0.03) * dpr;
  const padTop = Math.max(12, sy * 0.025) * dpr;
  const padBottom = Math.max(26, sy * 0.055) * dpr;
  const availW = Math.max(8, width - padX * 2);
  const availH = Math.max(8, height - padTop - padBottom);
  const scale = Math.min(availW / FIELD_W, availH / FIELD_H);
  const w = FIELD_W * scale, h = FIELD_H * scale;
  return { x: (width - w) / 2, y: padTop + (availH - h) / 2, w, h, scale };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

function lastEvent(list, predicate) {
  for (let i = list.length - 1; i >= 0; i--) if (predicate(list[i])) return list[i];
  return null;
}

function drawBoard(ctx, time) {
  const inset = closingWalls(time);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.72)';
  ctx.shadowBlur = 34;
  ctx.fillStyle = '#0b1b16';
  roundRect(ctx, 0, 0, FIELD_W, FIELD_H, 20);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, 0, 0, FIELD_W, FIELD_H, 20);
  ctx.clip();
  const base = ctx.createLinearGradient(0, 0, FIELD_W, FIELD_H);
  base.addColorStop(0, '#325548');
  base.addColorStop(0.5, '#1d3a30');
  base.addColorStop(1, '#0f221c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);

  // 错缝青砖。
  ctx.lineWidth = 1;
  for (let row = 0; row < 16; row++) {
    const y = 17 + row * 32;
    if (y > FIELD_H - 17) break;
    const off = row % 2 ? 23.5 : 0;
    for (let col = -1; col < 14; col++) {
      const x = 17 + off + col * 47;
      ctx.fillStyle = row % 3 === 0 ? 'rgba(220,235,200,.025)' : 'rgba(5,16,12,.05)';
      ctx.fillRect(x + 1, y + 1, 45, 30);
      ctx.strokeStyle = 'rgba(10,25,20,.25)';
      ctx.strokeRect(x + 0.5, y + 0.5, 45, 30);
    }
  }

  // 金线内盘。
  ctx.save();
  ctx.translate(FIELD_W / 2, FIELD_H / 2);
  ctx.strokeStyle = 'rgba(227,180,125,.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 143, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(227,180,125,.18)';
  ctx.beginPath();
  ctx.arc(0, 0, 82, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 48; i++) {
    ctx.save();
    ctx.rotate((i / 48) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(148, 0);
    ctx.lineTo(i % 3 === 0 ? 158 : 154, 0);
    ctx.stroke();
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2 + 0.39);
    ctx.beginPath();
    ctx.moveTo(92, 0);
    ctx.lineTo(103, 0);
    ctx.strokeStyle = 'rgba(227,180,125,.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(227,180,125,.42)';
    ctx.save();
    ctx.translate(132, 0);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();

  // 外框与暗角。
  ctx.strokeStyle = '#d8ad72';
  ctx.lineWidth = 2.2;
  roundRect(ctx, 5, 5, FIELD_W - 10, FIELD_H - 10, 17);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(7,15,12,.7)';
  ctx.lineWidth = 3;
  roundRect(ctx, 12, 12, FIELD_W - 24, FIELD_H - 24, 12);
  ctx.stroke();
  const edge = ctx.createRadialGradient(FIELD_W / 2, FIELD_H / 2, 150, FIELD_W / 2, FIELD_H / 2, 340);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);

  // 缩圈。
  if (inset > 0.01) {
    const rim = 17 + inset;
    ctx.fillStyle = 'rgba(12,8,6,.55)';
    ctx.fillRect(0, 0, FIELD_W, rim);
    ctx.fillRect(0, FIELD_H - rim, FIELD_W, rim);
    ctx.fillRect(0, rim, rim, FIELD_H - rim * 2);
    ctx.fillRect(FIELD_W - rim, rim, rim, FIELD_H - rim * 2);
    ctx.strokeStyle = 'rgba(238,146,108,.82)';
    ctx.lineWidth = 2;
    ctx.strokeRect(rim, rim, FIELD_W - rim * 2, FIELD_H - rim * 2);
  }
  ctx.restore();
}

function drawWeapon(ctx, f, style, x, y, angle, innerRadius = field.radius - 3) {
  const reach = weaponry[f.id]?.reach || 60;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const near = innerRadius;
  const root = near + 13;
  const glow = ctx.createLinearGradient(near, -8, reach, 8);
  glow.addColorStop(0, '#b4946d');
  glow.addColorStop(0.45, '#d9e3e0');
  glow.addColorStop(0.8, '#eef6f3');
  glow.addColorStop(1, style.color);
  ctx.lineCap = 'round';
  // 刀柄与护手。
  ctx.strokeStyle = '#2a1d13';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(near - 2, 0);
  ctx.lineTo(root + 2, 0);
  ctx.stroke();
  ctx.strokeStyle = '#b4824f';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(near, 0);
  ctx.lineTo(root, 0);
  ctx.stroke();
  ctx.fillStyle = '#d8a865';
  ctx.fillRect(root - 4, -9, 7, 18);
  // 刃。
  ctx.shadowColor = style.color;
  ctx.shadowBlur = 10;
  ctx.fillStyle = glow;
  ctx.strokeStyle = '#111a17';
  ctx.lineWidth = 1.6;
  if (f.weapon === 'fan') {
    ctx.beginPath();
    ctx.moveTo(root, 0);
    ctx.lineTo(reach - 10, -16);
    ctx.quadraticCurveTo(reach + 3, 0, reach - 10, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    for (const yy of [-9, -4, 0, 4, 9]) {
      ctx.strokeStyle = style.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(root + 2, 0);
      ctx.lineTo(reach - 5, yy);
      ctx.stroke();
    }
  } else if (f.weapon === 'staff') {
    ctx.strokeStyle = '#a67e52';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(near, 0);
    ctx.lineTo(reach - 5, 0);
    ctx.stroke();
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.arc(reach - 6, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = style.robe;
    ctx.beginPath();
    ctx.arc(reach - 13, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const wide = f.weapon === 'great' ? 10 : f.weapon === 'saber' ? 7 : 5.5;
    ctx.beginPath();
    if (f.weapon === 'great') {
      ctx.moveTo(root, -wide);
      ctx.lineTo(reach - 12, -wide + 2);
      ctx.lineTo(reach, 0);
      ctx.lineTo(reach - 12, wide - 2);
      ctx.lineTo(root, wide);
    } else if (f.weapon === 'saber') {
      ctx.moveTo(root, -5);
      ctx.quadraticCurveTo(reach - 12, -8, reach, -14);
      ctx.lineTo(reach - 4, 3);
      ctx.lineTo(reach - 16, 8);
      ctx.lineTo(root, 5);
    } else {
      ctx.moveTo(root, -5);
      ctx.lineTo(reach - 9, -4);
      ctx.lineTo(reach, 0);
      ctx.lineTo(reach - 9, 4);
      ctx.lineTo(root, 5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawOrb(ctx, f, style, pose, attrs, time) {
  const r = field.radius;
  const x = pose.x, y = pose.y;
  const charge = attrs.charge;
  const alpha = pose.hp > 0 ? 1 : 0.48;
  ctx.save();
  ctx.globalAlpha = alpha;

  // 空气辉光。
  const halo = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.6);
  halo.addColorStop(0, rgba(style.aura, 0.23 + (charge ? 0.10 : 0)));
  halo.addColorStop(0.5, rgba(style.color, 0.10));
  halo.addColorStop(1, rgba(style.color, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
  ctx.fill();

  // 球后饰物。
  if (style.look === 'hood') {
    ctx.fillStyle = f.robe;
    ctx.strokeStyle = '#101814';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y - 1, r * 1.30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (style.look === 'ribbon') {
    ctx.strokeStyle = '#191311';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 10);
    ctx.bezierCurveTo(x - 26, y - 18, x - 42, y - 6 + Math.sin(time * 2.4) * 3, x - 50, y - 12);
    ctx.stroke();
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 15);
    ctx.bezierCurveTo(x - 20, y - 29, x - 37, y - 22, x - 43, y - 30 + Math.cos(time * 2.0) * 2);
    ctx.strokeStyle = '#191311';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#f2a18d';
    ctx.lineWidth = 4.5;
    ctx.stroke();
  }

  // 球体。
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  const body = ctx.createRadialGradient(x - r * 0.36, y - r * 0.40, 2, x + r * 0.10, y + r * 0.15, r * 1.3);
  body.addColorStop(0, style.color);
  body.addColorStop(0.26, f.robe);
  body.addColorStop(0.68, style.deep);
  body.addColorStop(1, '#040a08');
  ctx.fillStyle = body;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  // 内部流纹。
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(time * 0.3 + i * 1.7) * 5, y + Math.cos(time * 0.26 + i) * 4, r * (0.46 - i * 0.07), r * (0.20 + i * 0.025), i * 0.8 + time * 0.08, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(style.aura, 0.13);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  // 印章。
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#fff1d4';
  ctx.font = '700 27px "STKaiti","KaiTi","Songti SC","SimSun",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(style.sigil, x, y + 3);
  ctx.restore();

  if (!f.dummy) {
    // 发帽与刘海。
    ctx.fillStyle = f.hair;
    ctx.beginPath();
    ctx.moveTo(x - r, y - r * 0.28);
    ctx.bezierCurveTo(x - r * 0.6, y - r * 1.18, x + r * 0.6, y - r * 1.18, x + r, y - r * 0.28);
    ctx.quadraticCurveTo(x + r * 0.3, y - r * 0.50, x - r * 0.15, y - r * 0.54);
    ctx.quadraticCurveTo(x - r * 0.55, y - r * 0.42, x - r, y - r * 0.28);
    ctx.closePath();
    ctx.fill();
    // 眼睛。
    const blink = Math.abs(((time + style.sigil.charCodeAt(0) * 0.31) % 4.2) - 0.08) < 0.09;
    const face = style.look === 'hat' ? 0 : 0;
    const eyeH = blink ? r * 0.03 : r * 0.115;
    ctx.fillStyle = '#101611';
    for (const dx of [-r * 0.24, r * 0.24]) {
      ctx.beginPath();
      ctx.ellipse(x + dx, y - 1, r * 0.075, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!blink) {
        ctx.beginPath();
        ctx.arc(x + dx - r * 0.025, y - r * 0.045, r * 0.022, 0, Math.PI * 2);
        ctx.fillStyle = '#fff2d8';
        ctx.fill();
        ctx.fillStyle = '#101611';
      }
    }
    // 嘴。
    ctx.strokeStyle = rgba(style.color, 0.75);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y + 2, 5.5, 0.25, Math.PI - 0.25);
    ctx.stroke();
  }
  ctx.restore(); // clip

  // 外轮廓与高光。
  ctx.strokeStyle = 'rgba(12,18,14,.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = rgba(style.aura, charge ? 0.85 : 0.55);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, r + 0.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,248,229,.40)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.34, y - r * 0.42, r * 0.27, r * 0.13, -0.6, 0, Math.PI * 2);
  ctx.fill();

  // 头饰。
  ctx.strokeStyle = '#161b16';
  ctx.lineWidth = 2;
  if (style.look === 'hat') {
    ctx.fillStyle = '#cba776';
    ctx.beginPath();
    ctx.moveTo(x - 30, y - 8);
    ctx.lineTo(x + 30, y - 8);
    ctx.lineTo(x + 9, y - 36);
    ctx.lineTo(x - 9, y - 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.95);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 22, y - 12);
    ctx.lineTo(x + 22, y - 12);
    ctx.stroke();
  } else if (style.look === 'crown') {
    ctx.fillStyle = '#e5b56e';
    ctx.beginPath();
    ctx.moveTo(x - 15, y - 18);
    ctx.lineTo(x - 15, y - 34);
    ctx.lineTo(x - 7, y - 28);
    ctx.lineTo(x, y - 39);
    ctx.lineTo(x + 7, y - 28);
    ctx.lineTo(x + 15, y - 34);
    ctx.lineTo(x + 15, y - 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(x, y - 21, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (style.look === 'bun') {
    ctx.fillStyle = f.hair;
    ctx.beginPath();
    ctx.arc(x - 2, y - 27, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#f0c274';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 21, y - 30);
    ctx.lineTo(x + 13, y - 23);
    ctx.stroke();
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(x + 14, y - 23, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (style.look === 'beard') {
    ctx.fillStyle = f.hair;
    ctx.beginPath();
    ctx.moveTo(x - 15, y + 13);
    ctx.lineTo(x + 15, y + 13);
    ctx.quadraticCurveTo(x + 4, y + 35, x, y + 37);
    ctx.quadraticCurveTo(x - 4, y + 35, x - 15, y + 13);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = f.hair;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 9, y + 5);
    ctx.quadraticCurveTo(x - 2, y + 8, x, y + 7);
    ctx.quadraticCurveTo(x + 2, y + 8, x + 9, y + 5);
    ctx.stroke();
  } else if (style.look === 'veil') {
    ctx.fillStyle = rgba(f.color, 0.36);
    roundRect(ctx, x - 17, y + 4, 34, 19, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,202,132,.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(x, y - 12, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (style.look === 'flower') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = '#ffe4ea';
      ctx.beginPath();
      ctx.arc(x - 12 + Math.cos(a) * 6, y - 19 + Math.sin(a) * 6, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(94,39,55,.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#f2c16f';
    ctx.beginPath();
    ctx.arc(x - 12, y - 19, 2.8, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = '#ffe4ea';
      ctx.beginPath();
      ctx.arc(x + 12 + Math.cos(a) * 4, y - 21 + Math.sin(a) * 4, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style.look === 'dummy') {
    ctx.strokeStyle = '#f5dcb4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = f.color;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f1d39f';
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 聚气环与护盾。
  if (charge && !f.dummy) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.8);
    ctx.strokeStyle = rgba(style.aura, 0.62);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  if (attrs.shield) {
    ctx.strokeStyle = rgba('#a9dce8', 0.45);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, r + 12, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (style.look === 'hood') {
    ctx.strokeStyle = rgba(f.robe, 0.92);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y - 1, r + 4, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAura(ctx, x, y, radius, progress, color, aura, mode) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (mode === 'pool') {
    const g = ctx.createRadialGradient(x, y, 2, x, y, radius);
    g.addColorStop(0, rgba(aura, 0.02));
    g.addColorStop(0.72, rgba(color, 0.15));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const wave = ((performance.now() / 6000 + i * 0.33) % 1);
      ctx.strokeStyle = rgba(color, (1 - wave) * 0.4);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.1 + wave * 0.9), 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mode === 'ring') {
    const rad = radius * progress;
    ctx.strokeStyle = rgba(color, (1 - progress * 0.6) * 0.7);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, rad), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(aura, 0.7 * (1 - progress * 0.6));
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, rad), 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'seal') {
    ctx.strokeStyle = rgba(color, 0.6);
    ctx.lineWidth = 1.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(progress * 3.0);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * Math.PI * 2);
      ctx.translate(radius * 0.72, 0);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = rgba(aura, 0.75);
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.restore();
    }
    ctx.restore();
  } else if (mode === 'tremor') {
    const rad = radius * progress;
    ctx.strokeStyle = rgba(color, 0.7 * (1 - progress * 0.5));
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rr = rad * (i % 2 ? 0.99 : 1.04);
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (mode === 'impact') {
    const rad = radius * progress;
    ctx.strokeStyle = rgba(color, (1 - progress) * 0.9);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, rad), 0, Math.PI * 2);
    ctx.stroke();
    const flash = ctx.createRadialGradient(x, y, 0, x, y, Math.max(2, rad * 0.8));
    flash.addColorStop(0, rgba('#fff2d2', (1 - progress) * 0.4));
    flash.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = flash;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, rad * 0.8), 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'ember') {
    const r = radius * (0.8 + 0.2 * Math.sin(performance.now() / 90));
    ctx.fillStyle = rgba('#ffd077', 0.85);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#ff8a38', 0.22);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export class CanvasStageRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    this.ready = true;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.layout = { x: 0, y: 0, w: 1, h: 1, scale: 1 };
    this.ctx = canvas.getContext('2d');
  }

  async init() { return this; }

  resize(cssWidth, cssHeight, dpr = 1) {
    let ratio = Math.min(dpr || 1, 2);
    if (cssWidth * cssHeight * ratio * ratio > 3_400_000) ratio = Math.sqrt(3_400_000 / Math.max(1, cssWidth * cssHeight));
    this.width = Math.max(2, Math.round(cssWidth * ratio));
    this.height = Math.max(2, Math.round(cssHeight * ratio));
    this.dpr = this.width / cssWidth;
    if (this.canvas.width !== this.width) this.canvas.width = this.width;
    if (this.canvas.height !== this.height) this.canvas.height = this.height;
    this.layout = fitBoard(this.width, this.height, this.dpr);
  }

  setPointer() {}

  render(match, time, recent = []) {
    if (!match || !match.frames?.length) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate(this.layout.x, this.layout.y);
    ctx.scale(this.layout.scale, this.layout.scale);
    drawBoard(ctx, time);

    const cast = [match.left, match.right];
    const styles = cast.map((f) => orbStyle(f));
    const poses = interpolate(match, time);
    const frame = frameAt(match, time);
    const objects = frame.objects || [];

    // 阵法与技能。
    for (const o of objects) {
      if (time < o.start) continue;
      const st = styles[o.index === 1 ? 1 : 0];
      if (o.kind === 'pool') drawAura(ctx, o.x, o.y, o.radius, 0.5, st.color, st.aura, 'pool');
      else if (o.kind === 'mine') drawAura(ctx, o.x, o.y, o.radius, (time - o.start) / Math.max(0.01, o.armed - o.start), st.color, st.aura, 'seal');
      else if (o.kind === 'bloom') drawAura(ctx, o.x, o.y, 24, (time - o.start) / Math.max(0.01, o.armed - o.start), st.color, st.aura, 'seal');
      else if (o.kind === 'gate') {
        drawAura(ctx, o.x, o.y, o.radius * 1.8, 0.6, st.color, st.aura, 'seal');
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.rotate(o.angle);
        ctx.fillStyle = '#3a2015';
        ctx.strokeStyle = '#c9914e';
        ctx.lineWidth = 1.6;
        roundRect(ctx, -8, -34, 17, 68, 3);
        ctx.fill();
        ctx.stroke();
        for (let yy = -28; yy < 30; yy += 16) {
          ctx.fillStyle = '#9f6c34';
          ctx.fillRect(-9, yy, 19, 5);
        }
        ctx.restore();
      } else if (o.kind === 'ripple' || o.kind === 'echo') {
        drawAura(ctx, o.x, o.y, o.radius, (time - o.start) / Math.max(0.01, o.end - o.start), st.color, st.aura, 'ring');
      } else if (o.kind === 'tremor') {
        drawAura(ctx, o.x, o.y, o.radius, (time - o.start) / Math.max(0.01, o.end - o.start), st.color, st.aura, 'tremor');
      } else if (o.kind === 'flask') {
        ctx.fillStyle = '#7fa15b';
        ctx.strokeStyle = '#172415';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(o.x, o.y + 5, 10, 0, Math.PI * 2);
        ctx.arc(o.x, o.y - 6, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b65041';
        ctx.fillRect(o.x - 7, o.y - 4, 14, 3);
      } else if (o.kind === 'cord') {
        const a = poses[0], b = poses[1];
        ctx.strokeStyle = rgba(st.color, 0.4);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo((a.x + b.x) / 2 + 8 * Math.sin(time * 8), (a.y + b.y) / 2, b.x, b.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffe0c4';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (o.kind === 'ray' || o.kind === 'cut') {
        if (time < o.armed) {
          ctx.save();
          ctx.setLineDash([10, 7]);
          ctx.strokeStyle = rgba(st.color, 0.75);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(o.x, o.y);
          ctx.lineTo(o.x + Math.cos(o.angle) * o.length, o.y + Math.sin(o.angle) * o.length);
          ctx.stroke();
          ctx.restore();
        }
      } else if (['shot', 'hook', 'feather', 'rebound', 'sword'].includes(o.kind)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const tail = o.kind === 'rebound' ? 66 : o.kind === 'sword' ? 46 : o.kind === 'feather' ? 52 : 46;
        const grad = ctx.createLinearGradient(o.x - Math.cos(o.angle) * tail, o.y - Math.sin(o.angle) * tail, o.x, o.y);
        grad.addColorStop(0, rgba(st.color, 0));
        grad.addColorStop(1, rgba(st.aura, 0.85));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(o.x - Math.cos(o.angle) * tail, o.y - Math.sin(o.angle) * tail);
        ctx.lineTo(o.x, o.y);
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.rotate(o.angle);
        ctx.fillStyle = st.aura;
        ctx.strokeStyle = '#0d1512';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-6, -5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 拖尾残影。
    for (let k = 0; k < 5; k++) {
      const tt = Math.max(0, time - 0.025 * (k + 1));
      const old = interpolate(match, tt);
      for (let i = 0; i < 2; i++) {
        ctx.fillStyle = rgba(styles[i].color, 0.035 + (4 - k) * 0.012);
        ctx.beginPath();
        ctx.arc(old[i].x, old[i].y, field.radius - k * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 法器与灵珠。
    for (let i = 0; i < 2; i++) {
      const f = cast[i];
      const p = poses[i];
      const st = styles[i];
      const minCost = Math.min(...f.skills.map((s) => s.cost));
      const charge = !f.dummy && (p.qi || 0) >= minCost;
      if (!f.dummy && f.id !== 'heart') {
        const count = f.id === 'pear' ? Math.max(1, p.swords || 1) : 1;
        for (let k = 0; k < count; k++) drawWeapon(ctx, f, st, p.x, p.y, p.angle + (count > 1 ? (k * Math.PI * 2) / count : 0));
      }
      const hurt = lastEvent(recent, (e) => e.kind === 'attack' && e.index !== i && e.damage && time - e.time >= 0 && time - e.time < 0.19);
      drawOrb(ctx, f, st, p, {
        charge,
        shield: (p.shield || 0) > 0,
        hurt: hurt ? 1 : 0,
      }, time);
      if (hurt) {
        ctx.fillStyle = rgba('#fff1db', (1 - (time - hurt.time) / 0.19) * 0.35);
        ctx.beginPath();
        ctx.arc(p.x, p.y, field.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 前方光效。
    const fan = frame.fan;
    if (fan) {
      ctx.save();
      ctx.translate(fan.x, fan.y);
      ctx.rotate(fan.spinAngle);
      ctx.fillStyle = rgba('#ffb3d8', 0.80);
      ctx.strokeStyle = '#ffe5b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, fan.radius + 8, -Math.PI * 0.72, Math.PI * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const o of objects) {
      if (time < o.start) continue;
      if (o.kind === 'ray' || o.kind === 'cut') {
        if (time < o.armed) continue;
        const st = styles[o.index === 1 ? 1 : 0];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const len = o.kind === 'ray' ? (o.stop || o.length) : o.length;
        const ex = o.x + Math.cos(o.angle) * len, ey = o.y + Math.sin(o.angle) * len;
        const grad = ctx.createLinearGradient(o.x, o.y, ex, ey);
        grad.addColorStop(0, rgba('#fff4d8', 0.82));
        grad.addColorStop(0.4, rgba(st.color, 0.42));
        grad.addColorStop(1, rgba(st.color, 0));
        ctx.strokeStyle = grad;
        ctx.lineCap = 'round';
        ctx.lineWidth = o.kind === 'cut' ? o.radius * 2.2 : o.radius * 1.15;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = rgba('#fffbe8', 0.8);
        ctx.lineWidth = o.kind === 'cut' ? 5 : 3;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (frame.fan) {
      const fan = frame.fan;
      drawAura(ctx, fan.x, fan.y, fan.radius * 2.2, 0.4, styles[fan.owner === 1 ? 1 : 0].color, styles[fan.owner === 1 ? 1 : 0].aura, 'seal');
    }
    if (frame.bombs) {
      for (const bomb of frame.bombs) drawAura(ctx, bomb.x, bomb.y, 16, 0, '#ffb45f', '#ffe2a6', 'ember');
    }
    for (const e of recent) {
      const age = time - e.time;
      if (age < 0 || age > 0.46) continue;
      if (e.kind === 'attack' && e.special && e.damage) {
        const st = styles[e.index === 1 ? 1 : 0];
        drawAura(ctx, e.x, e.y, e.damage >= 10 ? 150 : 108, age / 0.46, st.color, st.aura, 'impact');
      }
    }
    ctx.restore();
  }

  dispose() {}
}
