import { GLSL_UTIL } from './common.js';

// 灵珠：一个在片元着色器里"实时建模"的玻璃球。
// 球体、内部星云、表面釉光、面相、头饰、灵纹、护盾、聚气环都在这里完成。
export const ORB_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uResolution;
uniform vec2 uCenterPx;
uniform float uRadiusPx;
out vec2 vP;
void main() {
  vP = aPos * 2.36;
  vec2 px = uCenterPx + vP * uRadiusPx;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
}
`;

export const ORB_FS = `#version 300 es
precision highp float;
in vec2 vP;
out vec4 outColor;
uniform float uTime;
uniform float uSeed;
uniform float uRadiusPx;
uniform vec3 uColor;
uniform vec3 uRobe;
uniform vec3 uHair;
uniform vec3 uDeep;
uniform vec3 uAura;
uniform float uFacing;
uniform float uCharge;
uniform float uShield;
uniform float uWine;
uniform float uHurt;
uniform float uOpacity;
uniform int uLook;
uniform float uDummy;
uniform sampler2D uGlyph;
uniform float uGlyphAmt;
${GLSL_UTIL}

const vec3 INK = vec3(0.012, 0.016, 0.014);
const vec3 GOLD = vec3(0.78, 0.47, 0.19);
const vec3 GOLD_HI = vec3(1.0, 0.82, 0.50);
const vec3 SKIN = vec3(0.86, 0.47, 0.30);
const vec3 HAT_TAN = vec3(0.62, 0.41, 0.20);
const vec3 PETAL = vec3(1.0, 0.80, 0.86);

float paintMask(float d, float aa) {
  return 1.0 - smoothstep(-aa, aa, d);
}

void paint(inout vec3 col, inout float alpha, float d, float aa, vec3 color) {
  float m = paintMask(d, aa);
  col = mix(col, color, m);
  alpha = max(alpha, m);
}

float sdRibbon(vec2 p, vec2 a, vec2 b, float phase, float t) {
  float d = 1.0e5;
  float inv = 1.0 / 5.0;
  for (int i = 0; i < 5; i++) {
    float t0 = float(i) * inv;
    float t1 = float(i + 1) * inv;
    vec2 pa = mix(a, b, t0) + vec2(0.0, 0.09 * sin(t0 * 6.6 + phase + t * 2.4));
    vec2 pb = mix(a, b, t1) + vec2(0.0, 0.09 * sin(t1 * 6.6 + phase + t * 2.4));
    d = min(d, sdCapsule(p, pa, pb, mix(0.16, 0.065, t0)));
  }
  return d;
}

float sdFlower(vec2 p, vec2 c, float radius, float petalR, int petals) {
  float d = 1.0e5;
  for (int i = 0; i < 5; i++) {
    float a = float(i) * TAU / 5.0 - 1.5707;
    if (i >= petals) break;
    d = min(d, sdCircle(p, c + vec2(cos(a), sin(a)) * radius, petalR));
  }
  return smin(d, sdCircle(p, c, petalR * 0.48), 0.045);
}

vec3 orbPaletteGradient(float y) {
  float t = clamp((y + 1.2) / 2.4, 0.0, 1.0);
  return mix(GOLD_HI, GOLD, t);
}

void main() {
  float aa = max(1.35 / uRadiusPx, 0.0035);
  vec2 p = vP;
  float r = length(p);
  float r2 = dot(p, p);

  // 先铺一层冷色空气辉光，它在球体后面。
  vec3 col = uAura * (0.24 + 0.25 * uCharge);
  float alpha = exp(-max(r - 0.92, 0.0) * 4.6) * (0.20 + 0.28 * uCharge);
  // 少许围绕灵珠的浮尘。
  float ang = atan(p.y, p.x);
  float motes = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ma = uSeed * 6.4 + fi * 2.094 + uTime * (0.25 + fi * 0.07) + ang;
    vec2 mp = vec2(cos(ma), sin(ma)) * (1.55 + 0.18 * fi);
    float md = length(p - mp);
    motes += exp(-md * md * 90.0) * (0.55 + 0.45 * sin(uTime * 3.0 + fi * 1.7 + uSeed));
  }
  alpha = max(alpha, motes * 0.42);
  col += uAura * motes * 0.7;

  // ---------- 球后饰物 ----------
  // 红绸（桃子）：前缀在左后方，随呼吸微飘。
  if (uLook == 4) {
    float r1 = sdRibbon(p, vec2(-0.45, -0.55), vec2(-1.82, -0.18), 0.0, uTime);
    float r2 = sdRibbon(p, vec2(-0.40, -0.40), vec2(-1.62, -0.98), 2.2, uTime);
    float rd = min(r1, r2);
    paint(col, alpha, rd - 0.055, aa, INK);
    float rm = paintMask(rd, aa);
    vec3 ribbonCol = mix(uColor * 0.72, uColor, smoothstep(-1.8, -0.4, p.x));
    ribbonCol += vec3(1.0, 0.72, 0.52) * smoothstep(0.25, 0.0, abs(rd)) * 0.35;
    col = mix(col, ribbonCol, rm);
    alpha = max(alpha, rm);
  }
  // 兜帽（青山）：球外的披风轮廓。
  if (uLook == 9) {
    float cape = sdCircle(p, vec2(0.0, -0.03), 1.32);
    float capeTail = sdTriangle(p, vec2(-0.96, 0.78), vec2(-0.55, 1.32), vec2(-1.25, 1.30));
    cape = smin(cape, capeTail, 0.12);
    paint(col, alpha, cape - 0.045, aa, INK);
    float cm = paintMask(cape, aa);
    vec3 capeCol = mix(uRobe * 0.35, uRobe * 1.15, smoothstep(-1.4, 0.9, p.y));
    capeCol += uColor * smoothstep(1.35, 1.05, r) * 0.22;
    col = mix(col, capeCol, cm);
    alpha = max(alpha, cm);
  }

  // ---------- 球体本身 ----------
  float sphereMask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  if (sphereMask > 0.001) {
    vec3 n = vec3(p.x, -p.y, sqrt(max(0.0, 1.0 - r2)));
    vec3 V = vec3(0.0, 0.0, 1.0);

    if (uDummy > 0.5) {
      // 木人桩：年轮、木蜡与木纹。
      float grainField = fbm3(vec3(n.x * 2.6, n.y * 8.2, n.z * 2.2));
      float rings = sin(n.y * 19.0 + n.x * 5.5 + grainField * 4.2) * 0.5 + 0.5;
      vec3 wood = mix(vec3(0.10, 0.050, 0.020), vec3(0.46, 0.275, 0.105), grainField * 0.65 + rings * 0.35);
      wood *= 0.65 + 0.50 * smoothstep(-0.9, 0.6, n.y);
      col = wood;
      col += uColor * pow(1.0 - n.z, 2.4) * 0.36;
    } else {
      // 内部星云：以球面法线做三轴噪声，形成有体积的流纹。
      vec3 q = n * 2.35;
      float rotA = uTime * 0.12;
      q.xy = mat2(cos(rotA), -sin(rotA), sin(rotA), cos(rotA)) * q.xy;
      float swirlA = fbm3(q + vec3(0.0, -uTime * 0.08, uTime * 0.06));
      float swirlB = fbm3(q * 1.75 + vec3(7.3, 2.1, uTime * 0.05));
      float wisp = smoothstep(0.34, 0.82, swirlA * 0.64 + swirlB * 0.36);
      float fine = vnoise3(q * 4.4 + vec3(uTime * 0.10));

      vec3 base = mix(uDeep * 0.72, uRobe * 0.68, smoothstep(-0.85, 0.65, n.y));
      base = mix(base, uDeep * 1.45, smoothstep(0.45, -0.8, n.y) * 0.34);
      vec3 inner = base * (0.72 + 0.30 * n.z);
      inner += uColor * wisp * (0.36 + 0.42 * n.z);
      inner += uColor * pow(max(0.0, fine - 0.48), 3.0) * 0.65;
      inner += uAura * pow(1.0 - n.z, 3.0) * 0.28;

      // 深处的一点核心亮光。
      float core = exp(-4.8 * r2);
      inner += mix(uColor, vec3(1.0, 0.94, 0.82), 0.38) * core * 0.35;

      // 灵珠内的印章字：像封在琉璃里的朱砂款。
      vec2 guv = vec2(0.5) + vec2(n.x * uFacing, n.y) * vec2(0.108, 0.108) + vec2(0.0, 0.150);
      float glyph = texture(uGlyph, guv).a * uGlyphAmt;
      glyph *= smoothstep(0.0, 0.35, n.z);
      inner += mix(uColor, vec3(1.0, 0.93, 0.80), 0.55) * glyph * (0.28 + 0.12 * uCharge);

      // 釉面高光与环境反射。
      vec3 lightDir = normalize(vec3(-0.44, 0.62, 0.65));
      vec3 R = reflect(-V, n);
      float fres = pow(1.0 - n.z, 2.6);
      float envMix = 0.12 + 0.40 * fres;
      vec3 env = mix(vec3(0.008, 0.028, 0.030), vec3(0.74, 0.82, 0.72) * 1.15, smoothstep(-0.15, 0.7, R.y));
      env += uColor * pow(max(dot(R, normalize(vec3(-0.2, 0.25, 0.8))), 0.0), 18.0) * 0.42;
      float ndh = max(dot(n, normalize(lightDir + V)), 0.0);
      float spec = pow(ndh, 110.0) * 1.35 + pow(ndh, 18.0) * 0.10;
      float form = clamp(dot(n, lightDir) * 0.46 + 0.58, 0.0, 1.0);
      col = inner * (0.76 + 0.29 * form);
      col = mix(col, env, envMix);
      col += vec3(1.0, 0.94, 0.83) * spec;
      col += uColor * fres * 0.28;

      // 左上的窗形高光与右下反光，令球体读起来是实心玻璃。
      vec2 hp = (p - vec2(-0.44, -0.43)) / vec2(0.34, 0.19);
      float hi = exp(-dot(hp, hp) * 2.3);
      col += vec3(1.0, 0.96, 0.86) * hi * 0.34;
      vec2 hp2 = (p - vec2(0.36, 0.48)) / vec2(0.34, 0.15);
      col += uAura * exp(-dot(hp2, hp2) * 3.0) * 0.12;

      // 发帽：给每颗珠子一点古装人物的轮廓。
      float hairEdge = -0.36 + 0.085 * sin(p.x * 8.6 + uSeed * 8.0) + 0.035 * sin(p.x * 18.0 + uSeed * 3.0);
      float hairMask = smoothstep(0.025, -0.025, p.y - hairEdge);
      hairMask *= smoothstep(1.0, 0.94, r);
      vec3 hairCol = uHair * (0.80 + 0.55 * smoothstep(0.9, -0.6, p.y));
      hairCol += uColor * smoothstep(0.32, 0.0, abs(p.x + 0.24)) * smoothstep(-0.65, -0.9, p.y) * 0.35;
      col = mix(col, hairCol, hairMask * 0.96);

      // 面相：用球面上的投影画一对墨眼。
      float blinkPhase = mod(uTime + uSeed * 0.37, 4.2);
      float blink = smoothstep(0.15, 0.0, abs(blinkPhase - 0.08));
      float eyeScale = mix(1.0, 0.10, blink);
      vec2 faceP = vec2(p.x * uFacing, -p.y);
      vec2 eyeL = faceP - vec2(-0.235, -0.015);
      vec2 eyeR = faceP - vec2( 0.235, -0.015);
      float eyeD = min(
        (length(eyeL / vec2(0.078, 0.125 * eyeScale)) - 1.0) * 0.078,
        (length(eyeR / vec2(0.078, 0.125 * eyeScale)) - 1.0) * 0.078
      );
      float eyeMask = paintMask(eyeD, aa * 0.9) * smoothstep(1.0, 0.92, r);
      col = mix(col, INK, eyeMask * 0.94);
      // 眼中一点高光。
      float glint = min(length(eyeL - vec2(-0.024, 0.038)), length(eyeR - vec2(-0.024, 0.038)));
      col += vec3(1.0, 0.93, 0.78) * smoothstep(0.020, 0.0, glint) * eyeMask * 0.8;

      // 小小的嘴。
      vec2 mouthP = faceP - vec2(0.0, 0.205);
      float mouthD = abs(length(mouthP * vec2(0.7, 1.2)) - 0.105) - 0.012;
      float mouthMask = smoothstep(0.02, 0.0, mouthD) * smoothstep(0.17, 0.07, length(mouthP));
      col = mix(col, uColor * 0.55 + INK * 0.3, mouthMask * 0.50);

      // 球缘的墨线与亮边。
      float rimInk = smoothstep(0.955, 0.992, r) * (1.0 - smoothstep(0.992, 1.02, r));
      col = mix(col, INK, rimInk * (uDummy > 0.5 ? 0.35 : 0.46));
    }

    // 球体接入整幅图像。
    col = mix(col, col, sphereMask);
    alpha = max(alpha, sphereMask);
  }

  // ---------- 球前饰物 ----------
  // 斗笠（冰糖）。
  if (uLook == 1) {
    vec2 topP = p;
    float hatD = sdTriangle(topP, vec2(-1.30, -0.35), vec2(1.30, -0.35), vec2(0.0, -1.48));
    // 微微卷起的帽檐。
    hatD = smin(hatD, sdCapsule(topP, vec2(-1.20, -0.33), vec2(1.20, -0.33), 0.035), 0.04);
    paint(col, alpha, hatD - 0.045, aa, INK);
    float hm = paintMask(hatD, aa);
    vec3 hatCol = mix(HAT_TAN * 0.55, HAT_TAN * 1.30, smoothstep(-1.35, -0.3, topP.y));
    hatCol *= 0.92 + 0.12 * sin(topP.x * 30.0 + topP.y * 13.0);
    // 斗笠的竹篾纹。
    float ribs = 1.0e5;
    for (int i = 0; i < 5; i++) {
      float f = float(i) / 4.0;
      vec2 bp = vec2(mix(-1.05, 1.05, f), -0.34);
      ribs = min(ribs, sdSegment(topP, vec2(0.0, -1.44), bp));
    }
    hatCol = mix(hatCol, HAT_TAN * 0.35, smoothstep(0.022, 0.0, ribs) * 0.55);
    col = mix(col, hatCol, hm);
    alpha = max(alpha, hm);
    // 帽带。
    float band = min(sdSegment(topP, vec2(-0.82, -0.55), vec2(0.82, -0.55)), 1.0e5);
    float bandM = smoothstep(0.06, 0.035, band) * hm;
    col = mix(col, mix(uColor, GOLD_HI, 0.25), bandM);
  }
  // 小冠（石头）。
  if (uLook == 2) {
    float crown = sdRoundBox(p - vec2(0.0, -1.06), vec2(0.58, 0.115), 0.045);
    crown = min(crown, sdTriangle(p, vec2(-0.56, -1.08), vec2(-0.23, -1.08), vec2(-0.39, -1.58)));
    crown = min(crown, sdTriangle(p, vec2(-0.22, -1.10), vec2(0.22, -1.10), vec2(0.0, -1.68)));
    crown = min(crown, sdTriangle(p, vec2(0.23, -1.08), vec2(0.56, -1.08), vec2(0.39, -1.58)));
    paint(col, alpha, crown - 0.04, aa, INK);
    float cm = paintMask(crown, aa);
    col = mix(col, orbPaletteGradient(p.y), cm);
    // 冠上的宝石与压线。
    vec2 gemP = p - vec2(0.0, -1.07);
    float gem = sdBox(gemP * vec2(0.8, 1.0), vec2(0.085, 0.11));
    col = mix(col, uColor * 1.25, smoothstep(0.025, 0.0, gem) * cm);
    col += vec3(1.0, 0.85, 0.55) * smoothstep(0.09, 0.0, abs(p.x - 0.28)) * smoothstep(-1.32, -1.12, p.y) * smoothstep(-1.5, -1.25, -p.y) * 0.0;
    alpha = max(alpha, cm);
  }
  // 发髻（兄弟）。
  if (uLook == 3) {
    float bunD = sdCircle(p, vec2(-0.07, -1.18), 0.38);
    paint(col, alpha, bunD - 0.045, aa, INK);
    float bm = paintMask(bunD, aa);
    vec3 bunCol = mix(uHair * 0.55, uHair * 1.5, smoothstep(-1.45, -0.92, p.y));
    bunCol += uColor * smoothstep(0.30, 0.0, abs(p.x + 0.24)) * smoothstep(-1.25, -1.45, p.y) * 0.32;
    col = mix(col, bunCol, bm);
    alpha = max(alpha, bm);
    // 发簪。
    float pin = sdCapsule(p, vec2(-0.83, -1.34), vec2(0.55, -1.00), 0.028);
    paint(col, alpha, pin - 0.018, aa, INK);
    paint(col, alpha, pin, aa, GOLD_HI);
    paint(col, alpha, sdCircle(p, vec2(0.57, -0.99), 0.085), aa, uColor);
    // 额前抹额。
    float bandD = sdSegment(p, vec2(-0.62, -0.69), vec2(0.62, -0.72));
    paint(col, alpha, bandD - 0.06, aa, INK);
    paint(col, alpha, bandD - 0.035, aa, uColor);
    paint(col, alpha, sdCircle(p, vec2(0.0, -0.70), 0.075), aa, GOLD_HI);
  }
  // 长须（薛定谔）。
  if (uLook == 5) {
    // 两撇短髭。
    float moustache = min(
      sdCapsule(p, vec2(-0.30, 0.16), vec2(-0.02, 0.24), 0.045),
      sdCapsule(p, vec2(0.30, 0.16), vec2(0.02, 0.24), 0.045)
    );
    paint(col, alpha, moustache - 0.02, aa, INK);
    paint(col, alpha, moustache, aa, uHair * 1.35);
    float beard = sdTriangle(p, vec2(-0.55, 0.55), vec2(0.55, 0.55), vec2(0.0, 1.46));
    beard = smin(beard, sdCircle(p, vec2(0.0, 1.02), 0.29), 0.15);
    paint(col, alpha, beard - 0.045, aa, INK);
    float bm = paintMask(beard, aa);
    vec3 beardCol = mix(uHair * 0.55, uHair * 1.30, smoothstep(0.55, 1.25, p.y));
    float strands = 0.0;
    for (int i = 0; i < 5; i++) {
      float f = float(i) / 4.0;
      strands = max(strands, smoothstep(0.025, 0.0, sdSegment(p, vec2(mix(-0.38, 0.38, f), 0.63), vec2(mix(-0.15, 0.15, f), 1.20))));
    }
    beardCol = mix(beardCol, uHair * 0.35, strands * 0.55);
    col = mix(col, beardCol, bm);
    alpha = max(alpha, bm);
  }
  // 面纱（姜鹏）。
  if (uLook == 6) {
    float veilD = sdRoundBox(p - vec2(0.0, 0.64), vec2(0.79, 0.36), 0.25);
    float veilM = paintMask(veilD, aa);
    vec3 veilCol = mix(uRobe * 0.75, uColor * 0.9, smoothstep(0.2, 1.0, p.y));
    veilCol += vec3(1.0, 0.86, 0.9) * smoothstep(0.27, 0.31, p.y) * smoothstep(0.38, 0.31, p.y) * 0.25;
    col = mix(col, veilCol, veilM * 0.48);
    // 金色滚边与额饰。
    float trim = abs(veilD + 0.05) - 0.018;
    col = mix(col, GOLD_HI, smoothstep(0.022, 0.0, trim) * veilM * 0.75);
    float gem = sdBox(p - vec2(0.0, -0.30), vec2(0.065, 0.09));
    paint(col, alpha, gem - 0.025, aa, INK);
    paint(col, alpha, gem, aa, uColor);
    paint(col, alpha, sdCircle(p, vec2(0.0, -0.30), 0.028), aa, GOLD_HI);
    alpha = max(alpha, veilM * 0.86);
  }
  // 梨花（白菜）。
  if (uLook == 7) {
    float f1 = sdFlower(p, vec2(-0.58, -0.64), 0.24, 0.205, 5);
    float f2 = sdFlower(p, vec2(0.58, -0.70), 0.16, 0.135, 5);
    paint(col, alpha, min(f1, f2) - 0.035, aa, INK);
    float fm = paintMask(min(f1, f2), aa);
    vec3 petalCol = mix(PETAL * 0.84, PETAL * 1.16, smoothstep(-0.85, -0.25, p.y));
    petalCol = mix(petalCol, uColor, smoothstep(0.28, 0.0, length(p - vec2(-0.58, -0.64))) * 0.28);
    col = mix(col, petalCol, fm);
    paint(col, alpha, sdCircle(p, vec2(-0.58, -0.64), 0.095), aa, GOLD_HI);
    paint(col, alpha, sdCircle(p, vec2(0.58, -0.70), 0.065), aa, GOLD_HI);
    alpha = max(alpha, fm);
  }
  // 木人桩：面靶与束绳。
  if (uDummy > 0.5) {
    float outer = abs(length(p - vec2(0.0, 0.06)) - 0.48) - 0.065;
    float inner = abs(length(p - vec2(0.0, 0.06)) - 0.24) - 0.045;
    paint(col, alpha, outer - 0.025, aa, INK);
    paint(col, alpha, outer, aa, vec3(0.86, 0.70, 0.47));
    paint(col, alpha, inner - 0.02, aa, INK);
    paint(col, alpha, inner, aa, uColor);
    paint(col, alpha, sdCircle(p, vec2(0.0, 0.06), 0.11), aa, vec3(0.86, 0.70, 0.47));
    float rope = sdSegment(p, vec2(-0.88, 0.78), vec2(0.88, 0.78));
    paint(col, alpha, rope - 0.07, aa, INK);
    paint(col, alpha, rope - 0.045, aa, vec3(0.49, 0.31, 0.15));
  }

  // ---------- 聚气灵环 ----------
  if (uCharge > 0.01 && uDummy < 0.5) {
    float ringR = 1.42 + 0.018 * sin(ang * 5.0 + uTime * 2.2);
    float arcD = abs(r - ringR);
    float arc = smoothstep(0.035, 0.004, arcD) * smoothstep(0.18, 0.32, abs(fract(ang / TAU * 18.0 + uTime * 0.16) - 0.5));
    float tick = smoothstep(0.02, 0.0, abs(r - (ringR + 0.11))) * smoothstep(0.30, 0.38, abs(fract(ang / TAU * 36.0) - 0.5));
    float ringA = (arc + tick * 0.45) * uCharge;
    col += mix(uAura, vec3(1.0, 0.88, 0.62), 0.35) * ringA * 1.0;
    alpha = max(alpha, ringA * 0.65);
  }
  // ---------- 护盾/微醺 ----------
  if (uShield > 0.01) {
    float shieldR = 1.55 + 0.025 * sin(ang * 3.0 + uTime * 1.5);
    float bubble = smoothstep(0.075, 0.0, abs(r - shieldR)) * 0.55;
    // 六角格的暗示。
    vec2 hp = vec2(ang * 2.7, r * 3.4);
    float lattice = smoothstep(0.82, 1.0, abs(sin(hp.x * 3.0 + hp.y * 1.7) * sin(hp.y * 3.0 - hp.x)));
    bubble *= 0.45 + 0.55 * lattice;
    float innerFres = smoothstep(1.0, 1.36, r) * (1.0 - smoothstep(1.36, 1.68, r)) * 0.10;
    vec3 shieldCol = mix(uAura, vec3(0.55, 0.85, 1.0), 0.45);
    col += shieldCol * (bubble + innerFres) * uShield;
    alpha = max(alpha, (bubble * 0.5 + innerFres) * uShield);
  }
  if (uWine > 0.5) {
    float vapor = smoothstep(0.14, 0.0, abs(r - (1.35 + 0.09 * sin(ang * 4.0 + uTime * 1.8))));
    col += vec3(0.52, 0.95, 0.34) * vapor * 0.35;
    alpha = max(alpha, vapor * 0.20);
  }

  // 被击中时短暂泛白。
  col = mix(col, vec3(1.0, 0.86, 0.72), clamp(uHurt, 0.0, 1.0) * 0.55);

  // 整体透明度（阵亡时变淡）与直接输出/线性 HDR 输出。
  alpha *= uOpacity;
  #ifdef DIRECT
    col = srgbOetf(aces(col));
  #endif
  outColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

// 法器：从球心向外旋转的 3D 感刀刃/扇/杖，全部用 SDF 在片元里画。
export const WEAPON_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uResolution;
uniform vec2 uCenterPx;
uniform float uScale;
uniform float uAngle;
uniform vec4 uLocalRect;
out vec2 vLocal;
void main() {
  vec2 local = vec2(
    mix(uLocalRect.x, uLocalRect.z, aPos.x * 0.5 + 0.5),
    mix(uLocalRect.y, uLocalRect.w, aPos.y * 0.5 + 0.5)
  );
  float c = cos(uAngle), s = sin(uAngle);
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = uCenterPx + rotated * uScale;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
  vLocal = local;
}
`;

export const WEAPON_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
out vec4 outColor;
uniform float uReach;
uniform float uNear;
uniform int uType;
uniform float uCharge;
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uRobe;
uniform float uFade;
${GLSL_UTIL}

const vec3 INK = vec3(0.010, 0.014, 0.012);
const vec3 STEEL = vec3(0.62, 0.71, 0.74);
const vec3 STEEL_HI = vec3(0.94, 0.98, 0.98);
const vec3 GOLD = vec3(0.82, 0.53, 0.23);
const vec3 GOLD_HI = vec3(1.0, 0.82, 0.50);

float metalShade(float y, float x, float width) {
  float band = clamp(y / (width + 0.001), -1.0, 1.0);
  float bright = 0.60 + 0.38 * (1.0 - abs(band));
  bright += 0.18 * smoothstep(0.2, 0.0, abs(band + 0.28));
  return bright;
}

void paint(inout vec3 col, inout float alpha, float d, float aa, vec3 color) {
  float m = 1.0 - smoothstep(-aa, aa, d);
  col = mix(col, color, m);
  alpha = max(alpha, m);
}

float sdBlade(vec2 p, vec2 a, vec2 b, float wa, float wb) {
  // 从 a（宽 wa）收束到 b（宽 wb）的刀身。
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float w = mix(wa, wb, h);
  vec2 q = pa - ba * h;
  return length(q) - w;
}

void main() {
  vec2 p = vLocal;
  float aa = 0.55;
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float near = uNear;
  float root = near + 13.0;
  float reach = uReach;

  // 握柄与柄首：所有法器共有。
  float rod = sdSegment(p, vec2(near - 2.0, 0.0), vec2(root, 0.0)) - 2.4;
  paint(col, alpha, rod - 0.7, aa, INK);
  paint(col, alpha, rod, aa, mix(vec3(0.20, 0.12, 0.07), uRobe * 0.8, 0.35));
  paint(col, alpha, sdCircle(p, vec2(near - 3.0, 0.0), 2.6), aa, GOLD * 0.8);

  if (uType == 1) {
    // 弯刀：刀身弯出，刀尖上挑。
    float blade = sdBlade(p, vec2(root, 0.0), vec2(reach - 14.0, 0.0), 4.6, 5.2);
    blade = min(blade, sdTriangle(p, vec2(reach - 18.0, -5.0), vec2(reach - 18.0, 5.0), vec2(reach, -14.0)));
    blade = min(blade, sdTriangle(p, vec2(reach - 16.0, -4.0), vec2(reach - 16.0, 7.0), vec2(reach - 3.0, 4.0)));
    paint(col, alpha, blade - 1.0, aa, INK);
    float bm = 1.0 - smoothstep(-aa, aa, blade);
    vec3 metal = mix(STEEL * 0.55, STEEL_HI, metalShade(p.y, p.x, 5.5));
    metal = mix(metal, uColor * 0.95, smoothstep(reach - 22.0, reach - 8.0, p.x) * 0.52);
    metal *= 0.95 + 0.07 * sin(p.x * 0.75 + p.y * 0.3);
    col = mix(col, metal, bm);
    alpha = max(alpha, bm);
    // 血槽与刀脊。
    float ridge = smoothstep(0.80, 0.0, abs(p.y - 0.4)) * smoothstep(root + 4.0, reach - 28.0, p.x);
    col = mix(col, INK, ridge * bm * 0.13);
    // 护手。
    float guard = sdRoundBox(p - vec2(root - 2.0, 0.0), vec2(3.6, 10.0), 1.2);
    paint(col, alpha, guard - 0.8, aa, INK);
    paint(col, alpha, guard, aa, GOLD);
    paint(col, alpha, sdCircle(p, vec2(root - 2.0, 0.0), 4.2), aa, uColor * 0.9);
  } else if (uType == 2) {
    // 重剑：宽厚、双刃、金色护手。
    float blade = sdBlade(p, vec2(root, 0.0), vec2(reach - 13.0, 0.0), 8.6, 7.0);
    blade = min(blade, sdTriangle(p, vec2(reach - 24.0, -7.0), vec2(reach - 24.0, 7.0), vec2(reach, 0.0)));
    paint(col, alpha, blade - 1.0, aa, INK);
    float bm = 1.0 - smoothstep(-aa, aa, blade);
    vec3 metal = mix(STEEL * 0.45, STEEL_HI, metalShade(p.y, p.x, 8.0));
    metal = mix(metal, uColor * 0.92, smoothstep(reach - 12.0, root, p.x) * 0.38);
    metal *= 0.90 + 0.09 * sin(p.x * 0.4 + 1.3);
    col = mix(col, metal, bm);
    alpha = max(alpha, bm);
    // 血槽与剑脊。
    float fuller = smoothstep(2.2, 0.0, abs(p.y)) * smoothstep(root + 5.0, reach - 16.0, p.x);
    col = mix(col, STEEL * 0.42, fuller * bm * 0.55);
    float ridge = smoothstep(0.65, 0.0, abs(p.y));
    col = mix(col, STEEL_HI, ridge * bm * 0.20);
    // 护手：两翼展开。
    float guard = sdRoundBox(p - vec2(root - 1.0, 0.0), vec2(5.0, 15.0), 2.0);
    guard = smin(guard, sdTriangle(p, vec2(root - 4.0, -15.0), vec2(root + 4.0, -15.0), vec2(root + 1.0, -23.0)), 1.0);
    guard = smin(guard, sdTriangle(p, vec2(root - 4.0, 15.0), vec2(root + 4.0, 15.0), vec2(root + 1.0, 23.0)), 1.0);
    paint(col, alpha, guard - 0.9, aa, INK);
    paint(col, alpha, guard, aa, GOLD);
    paint(col, alpha, sdCircle(p, vec2(root - 1.0, 0.0), 5.4), aa, uColor * 0.9);
    paint(col, alpha, sdCircle(p, vec2(root - 1.0, 0.0), 2.6), aa, vec3(1.0, 0.92, 0.72));
  } else if (uType == 3) {
    // 折扇：扇面 + 扇骨。
    vec2 pivot = vec2(root - 3.0, 0.0);
    vec2 q = p - pivot;
    float radius = length(q);
    float fanAngle = atan(q.y, q.x);
    float fanD = max(radius - (reach - root + 4.0), max(-radius + 4.0, abs(fanAngle) - 0.92));
    // 扇叶外缘的轻微波浪。
    fanD = max(fanD, (cos(fanAngle * 12.0) * 1.1 - radius - 2.0 + (reach - root + 4.0)) * 0.0 + fanD);
    paint(col, alpha, fanD - 0.9, aa, INK);
    float fm = 1.0 - smoothstep(-aa, aa, fanD);
    vec3 paper = mix(uRobe * 0.52, uColor * 0.72 + vec3(0.12, 0.085, 0.04), smoothstep(0.2, 0.95, radius / (reach - root)));
    paper = mix(paper, uRobe * 0.46, smoothstep(0.55, 0.2, abs(fanAngle) / 0.92) * 0.34);
    col = mix(col, paper, fm);
    alpha = max(alpha, fm);
    for (int i = 0; i < 6; i++) {
      float a = mix(-0.86, 0.86, float(i) / 5.0);
      vec2 q2 = pivot + vec2(cos(a), sin(a)) * (reach - root + 4.0);
      float rib = sdSegment(p, pivot, q2);
      col = mix(col, GOLD * 0.9, smoothstep(0.55, 0.15, rib) * fm * 0.68);
    }
    paint(col, alpha, sdCircle(p, pivot, 3.0), aa, GOLD_HI);
  } else if (uType == 4) {
    // 葫芦杖：木杖 + 葫芦 + 藤叶。
    float rodSpear = sdSegment(p, vec2(near - 1.0, 0.0), vec2(reach - 2.0, 0.0)) - 2.7;
    paint(col, alpha, rodSpear - 0.7, aa, INK);
    paint(col, alpha, rodSpear, aa, mix(vec3(0.22, 0.14, 0.08), vec3(0.52, 0.36, 0.19), 0.5));
    float gourd1 = sdCircle(p, vec2(reach - 16.0, 0.0), 7.6);
    float gourd2 = sdCircle(p, vec2(reach - 7.0, 0.0), 5.2);
    float gourd = smin(gourd1, gourd2, 2.6);
    paint(col, alpha, gourd - 0.9, aa, INK);
    float gm = 1.0 - smoothstep(-aa, aa, gourd);
    vec3 gourdCol = mix(vec3(0.25, 0.35, 0.13), uColor * 0.9, smoothstep(-8.0, 8.0, p.y));
    gourdCol += vec3(1.0, 0.82, 0.46) * smoothstep(0.25, 0.0, abs(p.y + 3.0)) * 0.32;
    col = mix(col, gourdCol, gm);
    alpha = max(alpha, gm);
    float cord = sdSegment(p, vec2(reach - 19.0, 0.0), vec2(reach - 19.0, 0.0));
    col = mix(col, uColor, smoothstep(1.3, 0.0, abs(p.x - (reach - 11.5)) - 1.2) * gm * 0.40);
    // 一片藤叶。
    vec2 leafP = p - vec2(near + 15.0, -8.0);
    leafP = mat2(0.80, -0.60, 0.60, 0.80) * leafP;
    float leaf = (length(leafP / vec2(7.0, 3.0)) - 1.0) * 3.0;
    paint(col, alpha, leaf - 0.5, aa, INK);
    paint(col, alpha, leaf, aa, uRobe * 0.95);
    paint(col, alpha, sdSegment(p, vec2(near + 8.0, -3.0), vec2(near + 21.0, -13.0)) - 0.55, aa, uRobe * 0.45);
  } else {
    // 剑：直刃、剑格、剑首（冰糖、白菜、桃子的追缘皆可复用）。
    float blade = sdBlade(p, vec2(root, 0.0), vec2(reach - 9.0, 0.0), 4.7, 4.4);
    blade = min(blade, sdTriangle(p, vec2(reach - 20.0, -4.5), vec2(reach - 20.0, 4.5), vec2(reach, 0.0)));
    paint(col, alpha, blade - 0.95, aa, INK);
    float bm = 1.0 - smoothstep(-aa, aa, blade);
    vec3 metal = mix(STEEL * 0.50, STEEL_HI, metalShade(p.y, p.x, 5.0));
    metal = mix(metal, uColor * 0.95, smoothstep(root + 8.0, reach - 20.0, p.x) * 0.34);
    metal *= 0.92 + 0.08 * sin(p.x * 0.62);
    col = mix(col, metal, bm);
    alpha = max(alpha, bm);
    float ridge = smoothstep(0.70, 0.0, abs(p.y)) * smoothstep(root + 6.0, reach - 18.0, p.x);
    col = mix(col, STEEL_HI, ridge * bm * 0.22);
    float guard = sdRoundBox(p - vec2(root - 1.0, 0.0), vec2(4.0, 10.0), 1.4);
    paint(col, alpha, guard - 0.8, aa, INK);
    paint(col, alpha, guard, aa, GOLD);
    paint(col, alpha, sdCircle(p, vec2(root - 1.0, 0.0), 4.1), aa, uColor * 0.86);
    // 剑穗。
    float tassel = sdCapsule(p, vec2(near + 2.0, 5.0), vec2(near + 2.0, 15.0 + sin(uTime * 4.0) * 1.5), 1.2);
    paint(col, alpha, tassel - 0.4, aa, INK);
    paint(col, alpha, tassel, aa, uColor);
  }

  // 蓄势时的灵光沿刃口流动。
  if (uCharge > 0.01) {
    float glow = 0.0;
    if (uType == 0) glow = smoothstep(1.7, 0.0, abs(sdBlade(p, vec2(root, 0.0), vec2(reach - 9.0, 0.0), 4.7, 4.4)) - 0.9);
    else if (uType == 1) glow = smoothstep(1.9, 0.0, abs(sdBlade(p, vec2(root, 0.0), vec2(reach - 14.0, 0.0), 4.6, 5.2)) - 0.8);
    else if (uType == 2) glow = smoothstep(2.1, 0.0, abs(sdBlade(p, vec2(root, 0.0), vec2(reach - 13.0, 0.0), 8.6, 7.0)) - 0.9);
    else if (uType == 3) glow = smoothstep(2.4, 0.0, length(p - vec2((root + reach) * 0.5, 0.0)) - (reach - root) * 0.48) * 0.25;
    else if (uType == 4) glow = smoothstep(2.0, 0.0, sdCircle(p, vec2(reach - 13.0, 0.0), 9.0));
    col += uColor * glow * uCharge * (0.30 + 0.22 * sin(p.x * 0.45 - uTime * 16.0));
    alpha = max(alpha, min(0.28, glow * uCharge * 0.2));
  }

  // 直接输出模式（头像室）。
  #ifdef DIRECT
    col = srgbOetf(aces(col));
  #endif
  outColor = vec4(col, clamp(alpha, 0.0, 1.0) * uFade);
}
`;
