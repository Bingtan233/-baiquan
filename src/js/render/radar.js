// 六维雷达图：使用高分屏渲染的 Canvas2D 图表。
import { atlasAxes, atlasMetrics } from '../core/config.js';
import { rgba } from './visuals.js';

export function atlasValues(fighter) {
  const raw = { ...fighter, ...atlasMetrics[fighter.id] };
  return atlasAxes.map((axis) => raw[axis.key]);
}

export function radar(canvas, group, { small = false, width = small ? 355 : 560, height = small ? 291 : 470 } = {}) {
  const quality = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
  canvas.width = Math.round(width * quality);
  canvas.height = Math.round(height * quality);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(quality, 0, 0, quality, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const radius = Math.min(width, height) * (small ? 0.326 : 0.32);
  const cx = width / 2, cy = height / 2;
  const at = (axis, fraction) => {
    const angle = (axis * Math.PI) / 3 - Math.PI / 2;
    return [cx + Math.cos(angle) * radius * fraction, cy + Math.sin(angle) * radius * fraction];
  };
  const path = (values) => {
    ctx.beginPath();
    values.forEach((value, i) => {
      const [x, y] = at(i, value);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  // 背景与中心暖光。
  const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.35);
  bloom.addColorStop(0, 'rgba(232,196,137,.11)');
  bloom.addColorStop(0.55, 'rgba(149,163,132,.045)');
  bloom.addColorStop(1, 'rgba(149,163,132,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, width, height);

  // 六边形网格。
  for (const level of [0.25, 0.5, 0.75, 1]) {
    path(Array(6).fill(level));
    ctx.strokeStyle = level === 1 ? 'rgba(190,178,144,.48)' : 'rgba(159,158,129,.25)';
    ctx.lineWidth = small ? 1.5 : 1.9;
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const [x, y] = at(i, 1);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(168,153,115,.30)';
    ctx.lineWidth = small ? 1.5 : 1.9;
    ctx.stroke();
    ctx.fillStyle = '#c2b58f';
    ctx.beginPath();
    ctx.arc(x, y, small ? 2.0 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 角色叠图。
  group.forEach((fighter, index) => {
    const normalized = atlasValues(fighter).map((value, i) => Math.min(1, value / atlasAxes[i].limit));
    path(normalized);
    ctx.save();
    if (index) ctx.setLineDash([9, 6]);
    ctx.fillStyle = rgba(fighter.color, index ? 0.10 : 0.20);
    ctx.fill();
    ctx.strokeStyle = fighter.color;
    ctx.lineWidth = small ? 2.5 : 3.2;
    ctx.lineJoin = 'round';
    ctx.shadowColor = fighter.color;
    ctx.shadowBlur = small ? 7 : 11;
    ctx.stroke();
    ctx.restore();
    for (const [i, value] of normalized.entries()) {
      if (value === 0) continue;
      const [x, y] = at(i, value);
      ctx.beginPath();
      ctx.arc(x, y, small ? 3.6 : 4.4, 0, Math.PI * 2);
      ctx.fillStyle = fighter.color;
      ctx.fill();
      ctx.strokeStyle = '#22261f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // 轴标签。
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${small ? 17 : 23}px "Microsoft YaHei","PingFang SC","Songti SC",sans-serif`;
  atlasAxes.forEach((axis, i) => {
    const [x, y] = at(i, small ? 1.28 : 1.22);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(18,25,22,.82)';
    ctx.strokeText(axis.name, x, y);
    ctx.fillStyle = small ? '#d8cbb5' : '#f0e2c4';
    ctx.fillText(axis.name, x, y);
  });
}
