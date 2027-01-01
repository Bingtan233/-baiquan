// 程序化贴图：灵珠印章字与法器插画（伞、门、葫芦、风羽、花瓣、折扇）。
// 画布只在第一次初始化时生成纹理，之后全部以 WebGL 纹理参与 HDR 渲染。

function glow(ctx, color, blur = 28) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function clearShadow(ctx) {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
}

export function drawGlyph(glyph) {
  return (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(size * 0.78)}px "STKaiti","KaiTi","Noto Serif SC","Songti SC","STSong","SimSun",serif`;
    // 轻微的朱砂晕，令印章在琉璃里有"化开"的感觉。
    ctx.fillStyle = '#ffffff';
    glow(ctx, '#ffffff', size * 0.06);
    ctx.fillText(glyph, size / 2, size / 2 + size * 0.035);
    clearShadow(ctx);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(glyph, size / 2, size / 2 + size * 0.035);
    ctx.restore();
  };
}

export function drawUmbrella(ctx, w, h) {
  const cx = w / 2, cy = h / 2, R = w * 0.36;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.35);
  halo.addColorStop(0, 'rgba(255,180,220,.34)');
  halo.addColorStop(0.55, 'rgba(255,113,183,.13)');
  halo.addColorStop(1, 'rgba(255,113,183,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 伞面：十二瓣，每瓣一个扇形。
  const petals = 12;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 1) / petals) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, a0, a1);
    ctx.closePath();
    const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    g.addColorStop(0, i % 2 ? '#ffe6f1' : '#ffd0e4');
    g.addColorStop(0.45, i % 2 ? '#ff9cc7' : '#f57eae');
    g.addColorStop(0.82, i % 2 ? '#c2457d' : '#aa346a');
    g.addColorStop(1, '#7c234c');
    ctx.fillStyle = g;
    glow(ctx, '#ff9fcd', 15);
    ctx.fill();
    clearShadow(ctx);
    ctx.strokeStyle = 'rgba(69,19,45,.72)';
    ctx.lineWidth = w * 0.006;
    ctx.stroke();
  }

  // 伞骨与纸面纹理。
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.strokeStyle = 'rgba(255,222,174,.66)';
    ctx.lineWidth = w * 0.008;
    ctx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996;
    const r = R * (0.35 + (i % 5) * 0.11);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, R * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,235,245,.3)';
    ctx.fill();
  }

  // 金边、伞顶与高光。
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = '#f4c373';
  ctx.lineWidth = w * 0.018;
  glow(ctx, '#ffd58c', 22);
  ctx.stroke();
  clearShadow(ctx);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.17, 0, Math.PI * 2);
  const hub = ctx.createRadialGradient(cx - 8, cy - 8, 2, cx, cy, R * 0.2);
  hub.addColorStop(0, '#fffbd8');
  hub.addColorStop(0.45, '#f6c874');
  hub.addColorStop(1, '#8c4a20');
  ctx.fillStyle = hub;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,12,8,.85)';
  ctx.lineWidth = w * 0.01;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.065, 0, Math.PI * 2);
  ctx.fillStyle = '#4b2418';
  ctx.fill();

  // 高光弧。
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.62, -2.5, -1.45);
  ctx.strokeStyle = 'rgba(255,245,250,.38)';
  ctx.lineWidth = w * 0.018;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

export function drawGate(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const x = w * 0.28, y = h * 0.06, bw = w * 0.44, bh = h * 0.82;
  // 门框辉光。
  const glowGrad = ctx.createLinearGradient(0, y, 0, y + bh);
  glowGrad.addColorStop(0, 'rgba(255,203,130,.42)');
  glowGrad.addColorStop(0.5, 'rgba(255,157,92,.20)');
  glowGrad.addColorStop(1, 'rgba(255,203,130,.40)');
  ctx.fillStyle = glowGrad;
  glow(ctx, '#ffbd7e', 34);
  ctx.fillRect(x - w * 0.04, y - h * 0.025, bw + w * 0.08, bh + h * 0.05);
  clearShadow(ctx);

  // 门板。
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, w * 0.05);
  const wood = ctx.createLinearGradient(x, y, x + bw, y + bh);
  wood.addColorStop(0, '#5a2f1f');
  wood.addColorStop(0.45, '#3a1c14');
  wood.addColorStop(1, '#24100c');
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = '#18110c';
  ctx.lineWidth = w * 0.018;
  ctx.stroke();

  // 木纹。
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 28; i++) {
    const lx = x + (i / 28) * bw + ((i * 37) % 19) * 0.8;
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.bezierCurveTo(lx + 10, y + bh * 0.3, lx - 12, y + bh * 0.7, lx + 4, y + bh);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,192,120,.12)' : 'rgba(11,6,4,.24)';
    ctx.lineWidth = w * 0.008;
    ctx.stroke();
  }
  // 门缝。
  ctx.beginPath();
  ctx.moveTo(w * 0.5, y + h * 0.02);
  ctx.lineTo(w * 0.5, y + bh);
  ctx.strokeStyle = 'rgba(10,6,4,.7)';
  ctx.lineWidth = w * 0.016;
  ctx.stroke();
  ctx.restore();

  // 金箍与门钉。
  for (const fy of [0.18, 0.52, 0.82]) {
    const by = y + bh * fy;
    ctx.fillStyle = '#a96f2f';
    ctx.fillRect(x - w * 0.02, by, bw + w * 0.04, h * 0.032);
    ctx.strokeStyle = 'rgba(255,225,160,.48)';
    ctx.lineWidth = w * 0.008;
    ctx.beginPath();
    ctx.moveTo(x, by + h * 0.006);
    ctx.lineTo(x + bw, by + h * 0.006);
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const dx = x + bw * (0.12 + i * 0.19);
      ctx.beginPath();
      ctx.arc(dx, by + h * 0.017, w * 0.014, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe2a4';
      ctx.fill();
    }
  }

  // 门心符牌。
  const seal = ctx.createRadialGradient(w * 0.5, y + bh * 0.34, 3, w * 0.5, y + bh * 0.34, w * 0.13);
  seal.addColorStop(0, 'rgba(255,228,162,.9)');
  seal.addColorStop(1, 'rgba(255,163,92,.05)');
  ctx.fillStyle = seal;
  ctx.beginPath();
  ctx.arc(w * 0.5, y + bh * 0.34, w * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,124,.8)';
  ctx.lineWidth = w * 0.012;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w * 0.5, y + bh * 0.34, w * 0.055, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffe7b0';
  ctx.stroke();

  // 门槛与高光。
  ctx.fillStyle = 'rgba(255,213,140,.25)';
  ctx.fillRect(x, y + h * 0.025, bw, h * 0.012);
  ctx.fillRect(x, y + bh - h * 0.02, bw, h * 0.012);

  ctx.restore();
}

export function drawGourd(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const cx = w * 0.5;
  const halo = ctx.createRadialGradient(cx, h * 0.52, 10, cx, h * 0.52, w * 0.48);
  halo.addColorStop(0, 'rgba(188,255,150,.30)');
  halo.addColorStop(0.55, 'rgba(126,215,112,.11)');
  halo.addColorStop(1, 'rgba(60,120,70,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 葫芦的两节肚。
  const lower = { x: cx, y: h * 0.62, r: w * 0.19 };
  const upper = { x: cx, y: h * 0.37, r: w * 0.125 };
  const body = new Path2D();
  body.arc(lower.x, lower.y, lower.r, 0, Math.PI * 2);
  body.moveTo(upper.x + upper.r, upper.y);
  body.arc(upper.x, upper.y, upper.r, 0, Math.PI * 2);

  glow(ctx, '#c4ff9e', 24);
  ctx.fillStyle = '#6f9c4e';
  ctx.fill(body);
  clearShadow(ctx);
  const g = ctx.createRadialGradient(cx - w * 0.1, h * 0.48, 10, cx, h * 0.55, w * 0.26);
  g.addColorStop(0, '#e0f7b7');
  g.addColorStop(0.30, '#a9d587');
  g.addColorStop(0.70, '#5f8e4d');
  g.addColorStop(1, '#354f31');
  ctx.fillStyle = g;
  ctx.fill(body);
  ctx.strokeStyle = 'rgba(24,34,18,.85)';
  ctx.lineWidth = w * 0.022;
  ctx.stroke(body);

  // 高光与藤叶。
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.075, h * 0.48, w * 0.035, h * 0.09, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(243,255,214,.42)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, h * 0.27);
  ctx.quadraticCurveTo(cx + w * 0.20, h * 0.12, cx + w * 0.32, h * 0.20);
  ctx.quadraticCurveTo(cx + w * 0.18, h * 0.22, cx + w * 0.04, h * 0.32);
  ctx.closePath();
  ctx.fillStyle = '#4f8245';
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,34,17,.8)';
  ctx.lineWidth = w * 0.012;
  ctx.stroke();

  // 红绳与金塞。
  ctx.fillStyle = '#9d3f35';
  ctx.fillRect(cx - upper.r * 0.9, h * 0.27, upper.r * 1.8, h * 0.032);
  ctx.fillStyle = '#f0c36f';
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.035, h * 0.225, w * 0.07, h * 0.055, w * 0.02);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,18,10,.8)';
  ctx.lineWidth = w * 0.012;
  ctx.stroke();

  // 飘带。
  ctx.beginPath();
  ctx.moveTo(cx - upper.r * 0.8, h * 0.29);
  ctx.bezierCurveTo(cx - w * 0.26, h * 0.38, cx - w * 0.08, h * 0.43, cx - w * 0.22, h * 0.52);
  ctx.strokeStyle = '#c05648';
  ctx.lineWidth = w * 0.024;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

export function drawFeather(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const cx = w * 0.5;
  const halo = ctx.createRadialGradient(cx, h * 0.5, 8, cx, h * 0.5, w * 0.46);
  halo.addColorStop(0, 'rgba(214,195,255,.28)');
  halo.addColorStop(1, 'rgba(160,120,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.moveTo(cx, h * 0.93);
  ctx.bezierCurveTo(cx - w * 0.30, h * 0.72, cx - w * 0.26, h * 0.34, cx - w * 0.02, h * 0.08);
  ctx.bezierCurveTo(cx + w * 0.25, h * 0.30, cx + w * 0.28, h * 0.66, cx, h * 0.93);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx, h * 0.08, cx, h * 0.93);
  g.addColorStop(0, '#fff8ff');
  g.addColorStop(0.32, '#e7d8ff');
  g.addColorStop(0.68, '#b7a2f6');
  g.addColorStop(1, '#6a59ad');
  ctx.fillStyle = g;
  glow(ctx, '#c8b5ff', 30);
  ctx.fill();
  clearShadow(ctx);
  ctx.strokeStyle = 'rgba(32,22,58,.8)';
  ctx.lineWidth = w * 0.018;
  ctx.stroke();

  // 羽轴与羽枝。
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.92);
  ctx.bezierCurveTo(cx + w * 0.015, h * 0.65, cx - w * 0.01, h * 0.34, cx, h * 0.11);
  ctx.strokeStyle = '#fff7ea';
  ctx.lineWidth = w * 0.022;
  ctx.lineCap = 'round';
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const t = 0.18 + i * 0.06;
    const y = h * (0.93 - t * 0.84);
    const spread = w * (0.04 + 0.17 * Math.sin(t * Math.PI));
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx - spread * 0.65, y - h * 0.035, cx - spread, y - h * 0.075);
    ctx.strokeStyle = 'rgba(73,54,122,.38)';
    ctx.lineWidth = w * 0.007;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx + spread * 0.65, y - h * 0.032, cx + spread, y - h * 0.07);
    ctx.stroke();
  }
  // 发光羽尖。
  const tip = ctx.createRadialGradient(cx, h * 0.12, 0, cx, h * 0.12, w * 0.16);
  tip.addColorStop(0, 'rgba(255,255,255,.75)');
  tip.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = tip;
  ctx.fillRect(0, 0, w, h * 0.3);

  ctx.restore();
}

export function drawPetal(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const cx = w * 0.5;
  const halo = ctx.createRadialGradient(cx, h * 0.5, 4, cx, h * 0.5, w * 0.42);
  halo.addColorStop(0, 'rgba(255,205,225,.30)');
  halo.addColorStop(1, 'rgba(255,164,200,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.moveTo(cx, h * 0.92);
  ctx.bezierCurveTo(cx - w * 0.36, h * 0.70, cx - w * 0.27, h * 0.30, cx - w * 0.02, h * 0.08);
  ctx.bezierCurveTo(cx + w * 0.28, h * 0.27, cx + w * 0.34, h * 0.68, cx, h * 0.92);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx, h * 0.08, cx, h * 0.92);
  g.addColorStop(0, '#fffafb');
  g.addColorStop(0.35, '#ffe1e8');
  g.addColorStop(0.72, '#ffb3c8');
  g.addColorStop(1, '#d46d8f');
  ctx.fillStyle = g;
  glow(ctx, '#ffc7db', 28);
  ctx.fill();
  clearShadow(ctx);
  ctx.strokeStyle = 'rgba(79,23,43,.8)';
  ctx.lineWidth = w * 0.018;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, h * 0.92);
  ctx.bezierCurveTo(cx - w * 0.03, h * 0.66, cx + w * 0.02, h * 0.36, cx, h * 0.12);
  ctx.strokeStyle = 'rgba(255,248,220,.8)';
  ctx.lineWidth = w * 0.014;
  ctx.lineCap = 'round';
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const t = 0.2 + i * 0.1;
    const y = h * (0.92 - t * 0.76);
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx - w * 0.09, y - h * 0.04, cx - w * 0.16, y - h * 0.085);
    ctx.strokeStyle = 'rgba(255,250,238,.36)';
    ctx.lineWidth = w * 0.008;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx + w * 0.09, y - h * 0.04, cx + w * 0.16, y - h * 0.085);
    ctx.stroke();
  }
  // 高光。
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.09, h * 0.4, w * 0.04, h * 0.12, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.44)';
  ctx.fill();
  ctx.restore();
}

export function drawFan(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const cx = w * 0.46, cy = h * 0.52;
  const R = w * 0.36;
  const spread = 1.05;
  const halo = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.4);
  halo.addColorStop(0, 'rgba(255,196,228,.32)');
  halo.addColorStop(1, 'rgba(255,120,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 扇面（向右打开的折扇）。
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, R, -spread, spread);
  ctx.closePath();
  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R);
  g.addColorStop(0, '#fff7fb');
  g.addColorStop(0.22, '#ffd4e6');
  g.addColorStop(0.68, '#ff8ec2');
  g.addColorStop(1, '#a13d6f');
  ctx.fillStyle = g;
  glow(ctx, '#ffa5d3', 26);
  ctx.fill();
  clearShadow(ctx);
  ctx.strokeStyle = 'rgba(53,12,34,.88)';
  ctx.lineWidth = w * 0.016;
  ctx.stroke();

  // 扇骨。
  for (let i = 0; i <= 12; i++) {
    const a = -spread + (i / 12) * spread * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R * 0.98, cy + Math.sin(a) * R * 0.98);
    ctx.strokeStyle = i === 0 || i === 12 ? 'rgba(255,220,160,.86)' : 'rgba(93,28,59,.45)';
    ctx.lineWidth = w * 0.011;
    ctx.stroke();
  }
  // 扇钉与金边。
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.026, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe8b4';
  ctx.fill();
  ctx.strokeStyle = '#6a331d';
  ctx.lineWidth = w * 0.012;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, R, -spread, spread);
  ctx.strokeStyle = 'rgba(255,214,145,.82)';
  ctx.lineWidth = w * 0.013;
  ctx.stroke();

  ctx.restore();
}

export const SPRITES = {
  gate: { draw: drawGate, width: 256, height: 512, srgb: true },
  umbrella: { draw: drawUmbrella, width: 512, height: 512, srgb: true },
  gourd: { draw: drawGourd, width: 256, height: 384, srgb: true },
  feather: { draw: drawFeather, width: 256, height: 512, srgb: true },
  petal: { draw: drawPetal, width: 256, height: 512, srgb: true },
  fan: { draw: drawFan, width: 512, height: 512, srgb: true },
};
