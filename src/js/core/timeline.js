import { sampleRate } from './config.js';

// 在 30fps 快照之间做线性插值，供渲染与 HUD 使用。
export function interpolate(match, time) {
  if (time >= match.duration) return match.ending;
  const pointer = time * sampleRate;
  const index = Math.floor(pointer);
  const part = pointer - index;
  const frame = match.frames[index];
  const next = match.frames[index + 1] || frame;
  return frame.map((b, i) => ({
    ...b,
    x: b.x + (next[i].x - b.x) * part,
    y: b.y + (next[i].y - b.y) * part,
    angle: b.angle + (next[i].angle - b.angle) * part,
  }));
}

// 取当前时间之前、仍在效果寿命内的帧对象（用于重建技能层）。
export function frameAt(match, time) {
  const count = match.frames.length;
  if (!count) return { objects: [], fan: null, bombs: [] };
  return match.frames[Math.min(count - 1, Math.max(0, Math.floor(time * sampleRate)))];
}

// 回放窗口里的事件只保留 0.78s，供特效与飘字使用。
export function recentEvents(match, time, cursor, window = 0.78) {
  const out = [];
  for (let i = cursor - 1; i >= 0; i--) {
    if (time - match.events[i].time >= window) break;
    out.unshift(match.events[i]);
  }
  return out;
}
