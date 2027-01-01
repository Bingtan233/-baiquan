import { GLSL_UTIL } from './common.js';

// 远景：原站的云山试剑台，经压暗、染色、浮动雾带与柔和暗角处理。
export const BACKGROUND_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uPan;
${GLSL_UTIL}

vec3 sampleBackdrop(vec2 uv) {
  // 光栅图比例 3:2；cover 裁切，保证任何画布比例都铺满。
  float canvasAspect = uResolution.x / uResolution.y;
  float imageAspect = 1.5;
  vec2 scale = canvasAspect > imageAspect
    ? vec2(1.0, imageAspect / canvasAspect)
    : vec2(canvasAspect / imageAspect, 1.0);
  uv = (uv - 0.5) * scale + 0.5;
  float zoom = 1.028 + 0.006 * sin(uTime * 0.07);
  uv = (uv - 0.5) / zoom + 0.5 + uPan;
  // 一张 1536px 的图铺在 Retina 画布上，用 mip 级别做轻微景深软化。
  vec3 c = texture(uTex, uv, 1.1).rgb;
  vec2 t = vec2(0.0018, 0.0);
  c += texture(uTex, uv + t, 1.1).rgb;
  c += texture(uTex, uv - t, 1.1).rgb;
  return c / 3.0;
}

void main() {
  // vUv 在 FBO 中自下而上；重采样成自顶向下，保证山景不出错。
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 col = sampleBackdrop(uv);

  // 令背景退后：压暗、去饱和、把高光染成暖金、暗部推向青墨。
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 0.82);
  col *= 0.50;
  col *= vec3(0.82, 0.95, 0.92);
  col += vec3(0.010, 0.030, 0.027) * (1.0 - lum);

  // 缓慢流动的雾带。
  float fog = fbm2(vec2(uv.x * 2.7 + uTime * 0.004, uv.y * 1.25 - uTime * 0.002));
  fog = smoothstep(0.38, 0.86, fog) * smoothstep(0.98, 0.38, uv.y);
  col += vec3(0.038, 0.060, 0.055) * fog * 0.55;

  // 顶部暗幕，托出 HUD 与标题；底部沉入墨色。
  col *= 1.0 - 0.28 * smoothstep(0.55, 0.0, uv.y);
  col *= 1.0 - 0.34 * smoothstep(0.62, 1.0, uv.y);

  // 椭圆暗角，中心留给玉盘。
  vec2 d = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  float vig = smoothstep(0.94, 0.28, length(d * vec2(1.0, aspect * 0.82) * 1.35));
  col *= mix(0.46, 1.0, vig);

  // 轻微颗粒，避免大面积渐变出现色带。
  col += (hash21(gl_FragCoord.xy + floor(uTime * 24.0)) - 0.5) / 255.0;

  outColor = vec4(col, 1.0);
}
`;

// 玄玉斗法台：程序化砖纹、金线、暗纹、缩圈与灵珠柔光/倒影。
export const FLOOR_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform float uTime;
uniform float uInset;
uniform vec3 uJadeA;
uniform vec3 uJadeB;
uniform vec3 uGold;
uniform vec2 uOrbPos[2];
uniform vec3 uOrbCol[2];
uniform float uOrbStrength[2];
${GLSL_UTIL}

const vec2 FIELD = vec2(520.0, 420.0);

float sdDiamond(vec2 p, float r) {
  return (abs(p.x) + abs(p.y) - r) * 0.70710678;
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec2 g = (screen - uBoardRect.xy) / uBoardRect.zw * FIELD;
  vec2 centered = g - FIELD * 0.5;

  float d = sdRoundBox(centered, FIELD * 0.5, 20.0);
  float aa = max(fwidth(d) * 1.1, 0.35);
  float inside = 1.0 - smoothstep(-aa, aa, d);

  // 台外：柔和投影 + 极细的青色边光，让玉盘从山景里浮起来。
  float outside = max(d, 0.0);
  float shadow = exp(-outside / 23.0) * 0.62 * (1.0 - smoothstep(0.0, 58.0, outside));
  vec3 outsideCol = vec3(0.0);
  outsideCol += vec3(0.03, 0.09, 0.075) * exp(-outside / 7.0) * 0.35;

  if (inside <= 0.001) {
    outColor = vec4(outsideCol, max(shadow, exp(-outside / 7.0) * 0.10));
    return;
  }

  // 基础玉色：纵向的微妙渐变。
  vec3 col = mix(uJadeB, uJadeA, 0.55 + 0.45 * centered.y / FIELD.y);

  // 错缝青砖。
  float row = floor(g.y / 32.0);
  vec2 tg = vec2(g.x + mod(row, 2.0) * 23.5, g.y);
  vec2 tf = fract(tg / vec2(47.0, 32.0));
  vec2 td = abs(tf - 0.5) * vec2(47.0, 32.0);
  float seam = 1.0 - smoothstep(0.25, 1.25, min(td.x, td.y));
  vec2 tileId = floor(tg / vec2(47.0, 32.0));
  float tileN = hash21(tileId + vec2(4.7, 9.1));
  col *= 0.88 + tileN * 0.19;
  col *= 1.0 - 0.30 * seam;

  // 玉石脉络。
  vec2 q = g * 0.0115;
  float n1 = fbm2(q + vec2(2.7, 8.1));
  float vein = pow(1.0 - abs(n1 * 2.0 - 1.0), 11.0);
  col += uJadeA * vein * 0.34;
  float cloud = fbm2(q * 2.1 + vec2(1.2, 2.4));
  col *= 0.90 + 0.18 * cloud;

  // 台面受光：左上偏亮、右下沉。
  float side = 0.5 + 0.5 * dot(centered / FIELD, vec2(-0.65, -0.76));
  col *= 0.86 + side * 0.28;

  // 近边缘压暗，形成倒角。
  col *= mix(0.62, 1.0, smoothstep(-105.0, -14.0, d));

  // 金线内盘：三道环、刻度与八条暗纹。
  float r = length(centered);
  float ang = atan(centered.y, centered.x);
  float ring1 = smoothstep(1.35, 0.25, abs(r - 143.0));
  float ring2 = smoothstep(0.85, 0.15, abs(r - 138.0)) * 0.38;
  float ring3 = smoothstep(0.65, 0.10, abs(r - 82.0)) * 0.20;
  float ticks = 0.0;
  float tickAngle = abs(fract(ang / TAU * 48.0) - 0.5) * (TAU / 48.0) * r;
  ticks = smoothstep(1.25, 0.2, tickAngle) * smoothstep(142.0, 148.0, r) * (1.0 - smoothstep(160.0, 164.0, r));
  float spokes = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0;
    vec2 p = vec2(cos(a + 0.3927), sin(a + 0.3927));
    float arm = sdSegment(centered, p * 92.0, p * 130.0);
    float bud = sdDiamond(centered - p * 132.0, 5.5);
    spokes = max(spokes, smoothstep(1.25, 0.15, min(arm, bud)));
  }
  // 中央淡淡的八瓣莲心。
  float petals = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * TAU / 8.0;
    mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
    vec2 lp = rot * centered;
    petals = max(petals, smoothstep(1.2, 0.15, abs(length((lp - vec2(50.0, 0.0)) / vec2(23.0, 7.0)) - 1.0) * 7.0));
  }
  float inlay = ring1 * 0.95 + ring2 + ring3 + ticks * 0.48 + spokes * 0.50 + petals * 0.16;
  col += uGold * inlay * 0.22;
  // 金线的辉光，单独抬一点，让后处理能抓到。
  col += uGold * ring1 * 0.075;

  // 四角小方胜。
  vec2 corner = abs(centered) - (FIELD * 0.5 - vec2(30.0));
  float cornerMark = smoothstep(1.6, 0.2, sdDiamond(corner, 9.0));
  cornerMark += smoothstep(1.2, 0.2, abs(sdDiamond(corner, 15.0)) - 1.0) * 0.35;
  col += uGold * cornerMark * 0.50;

  // 外框：亮金线 + 内侧墨线 + 一圈冷色倒角高光。
  float rim = smoothstep(2.0, 0.25, abs(d + 4.5));
  float darkLine = smoothstep(2.8, 0.35, abs(d + 12.0));
  float bevel = smoothstep(2.0, 0.2, abs(d + 19.0));
  col = mix(col, uGold * 0.95, rim * 0.86);
  col = mix(col, vec3(0.008, 0.012, 0.010), darkLine * 0.55);
  col += vec3(0.06, 0.11, 0.09) * bevel * 0.34;

  // 缩圈：圈外沉入暗色，交界处亮起暖线。
  float rimInset = 17.0 + uInset;
  float wallD = min(min(g.x - rimInset, FIELD.x - rimInset - g.x), min(g.y - rimInset, FIELD.y - rimInset - g.y));
  float outsideLine = 1.0 - smoothstep(-1.0, 4.0, wallD);
  col *= mix(1.0, 0.42, outsideLine);
  float wallLine = smoothstep(1.8, 0.15, abs(wallD));
  col += mix(uGold, vec3(1.0, 0.45, 0.30), 0.35) * wallLine * (0.25 + 0.75 * smoothstep(0.0, 2.5, uInset));
  // 缩圈内侧的焦痕。
  col *= 1.0 - 0.15 * smoothstep(12.0, 0.0, wallD) * step(0.01, uInset);

  // 灵珠落影、倒影与贴地辉光。
  for (int i = 0; i < 2; i++) {
    vec2 op = uOrbPos[i];
    float strength = uOrbStrength[i];
    vec2 shp = (g - (op + vec2(3.5, 7.0))) / vec2(20.0, 11.0);
    float shadowOrb = exp(-dot(shp, shp) * 1.25);
    col *= 1.0 - 0.42 * shadowOrb * strength;
    vec2 rp = (g - (op + vec2(0.0, 30.0))) / vec2(25.0, 41.0);
    float refl = exp(-dot(rp, rp) * 1.65);
    col += uOrbCol[i] * refl * 0.13 * strength;
    vec2 hp = (g - op) / vec2(66.0, 58.0);
    float halo = exp(-dot(hp, hp) * 1.7);
    col += uOrbCol[i] * halo * 0.075 * strength;
  }

  // 表面细碎的光斑与颗粒。
  float dust = smoothstep(0.82, 0.98, fbm2(g * 0.04 + vec2(uTime * 0.01, 0.0)));
  col += vec3(0.10, 0.14, 0.095) * dust * 0.25;
  col += (hash21(screen + floor(uTime * 24.0)) - 0.5) / 255.0;

  // 台沿的冷暖高光：上沿偏金、下沿偏青。
  float topLight = smoothstep(1.0, 0.0, centered.y / FIELD.y) * smoothstep(-6.0, 0.0, d);
  col += vec3(1.0, 0.77, 0.44) * topLight * 0.12;
  col += vec3(0.04, 0.11, 0.10) * smoothstep(0.0, 1.0, centered.y / FIELD.y) * 0.20;

  outColor = vec4(col * inside + outsideCol * (1.0 - inside), mix(max(shadow, exp(-outside / 7.0) * 0.10), 1.0, inside));
}
`;
