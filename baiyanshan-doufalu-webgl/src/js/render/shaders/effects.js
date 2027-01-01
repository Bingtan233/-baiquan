import { GLSL_UTIL } from './common.js';

const FIELD_SNIPPET = `
const vec2 FIELD = vec2(520.0, 420.0);
vec2 fieldPoint() {
  vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  return (screen - uBoardRect.xy) / uBoardRect.zw * FIELD;
}
float boardMask() {
  vec2 g = fieldPoint();
  float d = sdRoundBox(g - FIELD * 0.5, FIELD * 0.5, 20.0);
  return smoothstep(0.8, -0.8, d);
}
`;

// 灵阵、涟漪、反震、法阵与爆点。所有模式共用一个全屏 SDF 着色器。
export const AURA_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uProgress;
uniform float uTime;
uniform float uSeed;
uniform float uAlpha;
uniform int uMode;
uniform vec3 uColor;
uniform vec3 uAura;
${GLSL_UTIL}
${FIELD_SNIPPET}

void main() {
  vec2 g = fieldPoint();
  vec2 rel = g - uCenter;
  float dist = length(rel);
  float ang = atan(rel.y, rel.x);
  vec3 col = vec3(0.0);
  float a = 0.0;

  if (uMode == 0) {
    // 听潮阵：缓慢呼吸的水面、流纹与三圈雨纹。
    float rn = dist / max(uRadius, 1.0);
    float body = smoothstep(1.02, 0.70, rn);
    float caust = fbm2(rel * 0.021 + vec2(uTime * 0.14, -uTime * 0.11));
    float ripples = 0.0;
    for (int i = 0; i < 3; i++) {
      float ph = fract(uTime * 0.16 + float(i) * 0.30);
      float rr = 0.25 + ph * 0.75;
      ripples += smoothstep(0.025, 0.0, abs(rn - rr)) * (1.0 - ph) * 0.35;
    }
    float edge = smoothstep(0.035, 0.0, abs(rn - 1.0));
    float centre = exp(-rn * rn * 2.8) * 0.22;
    float glow = body * (0.10 + 0.26 * smoothstep(0.32, 0.82, caust)) + ripples + edge * 0.50 + centre;
    col = mix(uColor, uAura, 0.38) * (0.9 + 0.35 * caust) + uAura * edge * 0.6;
    a = glow * uAlpha;
  } else if (uMode == 1) {
    // 湿润的涟漪：风、回声、回潮与反震。
    float rad = uRadius * uProgress;
    float n = 0.72 + 0.28 * sin(ang * 11.0 + uTime * 3.2 + uSeed * 5.0);
    float w = max(4.0, uRadius * 0.045);
    float ring = smoothstep(w, 0.0, abs(dist - rad)) * n;
    float trail = (1.0 - smoothstep(0.0, w * 4.0, max(dist - rad, 0.0))) * 0.26;
    float front = smoothstep(w * 0.45, 0.0, abs(dist - rad - w * 0.35));
    float fade = 1.0 - uProgress * 0.64;
    vec3 c = mix(uColor, uAura, 0.45 + 0.35 * front);
    col = c + vec3(1.0, 0.95, 0.82) * front * 0.5;
    a = (ring * 0.92 + trail + front * 0.45) * fade * uAlpha;
  } else if (uMode == 2) {
    // 震地：带尖齿的重环，借山势一震。
    float rad = uRadius * uProgress;
    float n = 0.74 + 0.26 * abs(sin(ang * 6.0 + uTime * 1.3));
    float w = max(5.0, uRadius * 0.032);
    float ring = smoothstep(w, 0.0, abs(dist - rad)) * n;
    float teeth = smoothstep(6.0, 0.0, abs(mod(ang * 12.0 / TAU + 0.5, 1.0) - 0.5) * rad) * smoothstep(10.0, 0.0, abs(dist - rad - 7.0));
    float fade = 1.0 - uProgress * 0.55;
    col = mix(uColor, vec3(1.0, 0.86, 0.58), 0.35) * 0.95;
    a = (ring * 0.9 + teeth * 0.45) * fade * uAlpha;
  } else if (uMode == 3) {
    // 法阵：八个旋转符标、外环与将发未发的中心。
    float R = max(uRadius, 1.0) * mix(0.72, 1.0, smoothstep(0.0, 0.6, uProgress));
    float rr = dist / R;
    float sector = TAU / 8.0;
    float side = abs(mod(ang + uTime * 0.55 + uSeed, sector) - sector * 0.5) * dist;
    float markers = smoothstep(6.0, 1.0, side) * smoothstep(0.075, 0.025, abs(rr - 0.78));
    float runes = smoothstep(1.7, 0.2, abs(rr - 1.0)) + smoothstep(1.0, 0.2, abs(rr - 0.56)) * 0.55;
    float hub = exp(-rr * rr * 11.0) * (0.6 + 0.4 * sin(uTime * 7.0 + uSeed));
    float spokes = smoothstep(1.4, 0.2, abs(mod(ang + uTime * 0.55, sector) - 0.0) * dist) * smoothstep(0.55, 0.72, rr) * (1.0 - smoothstep(0.78, 0.84, rr));
    float pulse = 0.60 + 0.40 * smoothstep(0.0, 0.35, uProgress);
    col = mix(uColor, uAura, 0.45) * (markers * 1.1 + runes * 0.32 + hub * 0.8 + spokes * 0.35);
    a = (markers * 0.82 + runes * 0.45 + hub * 0.7 + spokes * 0.3) * pulse * uAlpha;
  } else if (uMode == 4) {
    // 重击的冲击环与中心闪白。
    float rad = uRadius * uProgress;
    float fade = pow(max(1.0 - uProgress, 0.0), 1.35);
    float w = max(5.0, uRadius * 0.095);
    float ring = smoothstep(w, 0.0, abs(dist - rad)) * 0.9;
    float inner = (1.0 - smoothstep(0.0, rad * 0.82 + 1.0, dist)) * 0.28;
    float flash = exp(-dist * dist / (uRadius * uRadius * 0.045 + 1.0)) * smoothstep(0.45, 0.0, uProgress) * 0.85;
    col = mix(uColor, vec3(1.0, 0.93, 0.78), 0.30) * (ring + inner * 0.7) + vec3(1.0, 0.95, 0.82) * flash;
    a = (ring + inner * 0.45 + flash) * fade * uAlpha;
  } else {
    // 灵火/雷钉：短促跳动的暖色光核。
    float pulse = 0.5 + 0.5 * sin(uTime * 9.0 + uSeed);
    float rn = dist / max(uRadius, 1.0);
    float core = exp(-rn * rn * 5.0) * (1.0 + 0.4 * pulse);
    float rays = 0.0;
    for (int i = 0; i < 4; i++) {
      float aa = float(i) * PI * 0.5 + uTime * 1.3 + uSeed;
      vec2 dir = vec2(cos(aa), sin(aa));
      rays += smoothstep(2.0, 0.0, abs(dot(rel, vec2(-dir.y, dir.x)))) * smoothstep(1.5, 0.0, abs(dot(rel, dir) - uRadius * 0.85));
    }
    float flare = exp(-rn * rn * 1.4) * 0.35;
    col = vec3(1.0, 0.60, 0.20) * (core * 1.2 + rays * 0.55 + flare);
    a = (core * 0.92 + rays * 0.50 + flare) * uAlpha;
  }

  a *= boardMask();
  outColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

// 追踪风线、落旒斩、飞招尾迹与预警线。
export const BEAM_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform vec2 uStart;
uniform float uAngle;
uniform float uLength;
uniform float uWidth;
uniform float uTime;
uniform float uSeed;
uniform float uStrength;
uniform int uMode;
uniform vec3 uColor;
uniform vec3 uAura;
${GLSL_UTIL}
${FIELD_SNIPPET}

void main() {
  vec2 g = fieldPoint();
  vec2 dir = vec2(cos(uAngle), sin(uAngle));
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 rel = g - uStart;
  float along = dot(rel, dir);
  float across = dot(rel, perp);
  float board = boardMask();
  float ends = smoothstep(-8.0, 2.0, along) * (1.0 - smoothstep(uLength - 2.0, uLength + 8.0, along));

  vec3 col = vec3(0.0);
  float a = 0.0;

  if (uMode == 3) {
    // 预警：虚线引导、起点脉冲。
    float dash = step(0.42, fract(along / 38.0 - uTime * 0.85));
    float line = smoothstep(2.2, 0.4, abs(across)) * dash;
    float halo = exp(-abs(across) / 11.0) * 0.18;
    float pulse = smoothstep(5.0, 0.0, abs(length(rel) - (22.0 + 4.0 * sin(uTime * 18.0))));
    float ring = smoothstep(2.0, 0.0, abs(length(rel) - 30.0));
    col = mix(uColor, uAura, 0.4) * (line * 0.8 + halo + pulse * 0.55 + ring * 0.22);
    a = (line * 0.75 + halo * 0.6 + pulse * 0.4 + ring * 0.16) * uStrength;
  } else if (uMode == 1) {
    // 落旒斩：一弯有弧度的月牙形刀光，中心细亮、两翼是慢慢收束的薄光。
    float t = clamp(along / max(uLength, 1.0), 0.0, 1.0);
    float flare = pow(max(sin(t * PI), 0.0), 0.72);
    float width = uWidth * 1.12 * flare + 2.0;
    float bow = sin(t * PI) * uWidth * 0.34;
    float q = (across - bow) / max(width, 1.0);
    float body = smoothstep(1.04, 0.32, abs(q)) * flare;
    float core = exp(-q * q * 6.5) * flare;
    float rim = exp(-pow((abs(q) - 0.92) / 0.065, 2.0)) * flare;
    // 沿刀脊劈出的碎电。
    float bolt = 0.0;
    for (int i = 0; i < 2; i++) {
      float ph = uTime * 15.0 + float(i) * 2.3 + uSeed;
      float off = (sin(along * 0.17 + ph) * 0.52 + sin(along * 0.41 - ph * 1.7) * 0.24) * width;
      bolt += exp(-pow((across - bow - off) / 2.2, 2.0)) * 0.8;
    }
    vec3 slashCol = mix(uColor, vec3(1.0, 0.92, 0.70), core * 0.72 + 0.20);
    col = slashCol * (body * 0.46 + core * 1.25) + uAura * rim * 0.9 + vec3(1.0, 0.97, 0.88) * bolt * 0.65;
    a = (body * 0.20 + core * 0.46 + rim * 0.34 + bolt * 0.36) * uStrength;
  } else if (uMode == 2) {
    // 飞招的原生尾迹：从尾端向弹体收束。
    float t = clamp(along / max(uLength, 1.0), 0.0, 1.0);
    float width = uWidth * (0.15 + 0.85 * t);
    float body = exp(-abs(across) / max(width, 0.4)) * smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(0.95, 1.06, t));
    float core = exp(-abs(across) / max(width * 0.25, 0.3)) * smoothstep(0.1, 0.6, t);
    float streak = smoothstep(0.9, 0.99, sin(along * 0.32 - uTime * 28.0 + uSeed)) * 0.25 * body;
    col = mix(uColor, uAura, 0.4) * body + vec3(1.0, 0.95, 0.84) * core * streak;
    a = (body * 0.72 + core * 0.45 * body) * uStrength;
  } else {
    // 追踪风线：白炽内芯、流动的弧光与沿路飞散的风羽。
    float core = exp(-abs(across) / (uWidth * 0.18 + 0.8));
    float outer = exp(-abs(across) / (uWidth * 0.95 + 1.0));
    float pulse = 0.75 + 0.25 * sin(along * 0.07 - uTime * 22.0 + uSeed);
    float arcs = 0.0;
    for (int i = 0; i < 3; i++) {
      float ph = uTime * 12.0 + float(i) * 2.2 + uSeed;
      float off = (sin(along * 0.10 + ph) * 0.75 + sin(along * 0.27 - ph * 1.3) * 0.32) * uWidth;
      arcs += exp(-pow(abs(across - off) / 2.2, 2.0));
    }
    float stream = smoothstep(0.80, 1.0, sin(along * 0.075 - uTime * 17.0 + uSeed)) *
      smoothstep(0.45, 0.0, abs(across - sin(along * 0.04 + uTime * 4.0) * uWidth * 1.2));
    col = vec3(1.0, 0.96, 0.86) * core * 1.55 + mix(uColor, uAura, 0.3) * outer * 0.92 +
      uAura * arcs * 0.50 + mix(uColor, vec3(1.0, 0.95, 0.80), 0.55) * stream * 0.9;
    a = (core * 0.82 + outer * 0.65 + arcs * 0.38 + stream * 0.5) * pulse;
  }

  a *= ends * board * uStrength;
  outColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

// 一线系尘：三股朱绳与细碎亮丝。
export const CORD_FS = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform vec2 uA;
uniform vec2 uB;
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uAura;
${GLSL_UTIL}
${FIELD_SNIPPET}

void main() {
  vec2 g = fieldPoint();
  vec2 ab = uB - uA;
  float len = max(length(ab), 1.0);
  vec2 dir = ab / len;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 rel = g - uA;
  float t = dot(rel, dir) / len;
  float across = dot(rel, perp);
  float fadeT = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.96, 1.0, t));
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float wave = sin(t * 34.0 + uTime * 11.0 + fi * 2.1) * (2.4 + fi * 1.2);
    float d = abs(across - wave);
    float strand = smoothstep(2.0 + fi * 0.6, 0.2, d);
    float glow = exp(-d / 6.0) * 0.22;
    col += mix(uColor, uAura, fi * 0.28) * (strand * 0.80 + glow);
    a = max(a, strand * 0.75 + glow * 0.5);
  }
  float white = smoothstep(2.0, 0.0, abs(sin(t * 51.0 - uTime * 18.0)) * 2.0) * 0.10;
  col += vec3(1.0, 0.95, 0.86) * white;
  a *= boardMask() * fadeT;
  outColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

// 贴图法器（伞、门、葫芦、风羽、花瓣、雷钉）。
export const SPRITE_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uResolution;
uniform vec2 uCenterPx;
uniform vec2 uHalfPx;
uniform float uAngle;
out vec2 vUv;
void main() {
  float c = cos(uAngle), s = sin(uAngle);
  vec2 local = aPos * uHalfPx;
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = uCenterPx + rotated;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
}
`;

export const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec4 uTint;
uniform float uAlpha;
uniform float uBoost;
void main() {
  vec4 tex = texture(uTex, vUv);
  vec3 col = tex.rgb * uTint.rgb * uBoost;
  outColor = vec4(col, tex.a * uTint.a * uAlpha);
}
`;

// 拖尾/刀光条带。几何全部按场地坐标上传，片元则按边距羽化。
export const TRAIL_VS = `#version 300 es
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aColor;
layout(location=2) in float aEdge;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
out vec4 vColor;
out float vEdge;
void main() {
  vec2 screen = uBoardRect.xy + aPos / vec2(520.0, 420.0) * uBoardRect.zw;
  gl_Position = vec4(screen.x / uResolution.x * 2.0 - 1.0, 1.0 - screen.y / uResolution.y * 2.0, 0.0, 1.0);
  vColor = aColor;
  vEdge = aEdge;
}
`;

export const TRAIL_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vEdge;
out vec4 outColor;
void main() {
  float edge = 1.0 - clamp(abs(vEdge), 0.0, 1.0);
  outColor = vec4(vColor.rgb, vColor.a * edge * edge);
}
`;

// 实例化粒子：位置、寿命、阻力与重力全部在 GPU 上按初始条件解析推进。
export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aOrigin;
layout(location=2) in vec2 aVelocity;
layout(location=3) in vec4 aMeta;      // start, life, size, shape
layout(location=4) in vec4 aColor;
layout(location=5) in vec2 aPhysics;   // gravity, drag
layout(location=6) in float aSeed;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform float uTime;
out vec4 vColor;
out float vShape;
out vec2 vLocal;
void main() {
  vLocal = aPos;
  float age = uTime - aMeta.x;
  float life = max(aMeta.y, 0.001);
  float u = age / life;
  if (age < 0.0 || u > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColor = vec4(0.0);
    vShape = 0.0;
    return;
  }
  float damp = aPhysics.y > 0.001 ? (1.0 - exp(-aPhysics.y * age)) / aPhysics.y : age;
  vec2 fieldPos = aOrigin + aVelocity * damp + vec2(0.0, aPhysics.x) * age * age * 0.5;
  vec2 instVel = aVelocity * exp(-aPhysics.y * age) + vec2(0.0, aPhysics.x) * age;
  float speed = length(instVel);
  float shape = aMeta.w;
  vec2 local;
  if (shape > 0.5) {
    vec2 dir = speed > 1.0 ? instVel / speed : vec2(1.0, 0.0);
    vec2 perp = vec2(-dir.y, dir.x);
    local = dir * aPos.y * aMeta.z * (3.0 + 0.02 * speed) + perp * aPos.x * aMeta.z * 0.72;
  } else {
    local = aPos * aMeta.z;
  }
  vec2 field = fieldPos + local;
  vec2 screen = uBoardRect.xy + field / vec2(520.0, 420.0) * uBoardRect.zw;
  gl_Position = vec4(screen.x / uResolution.x * 2.0 - 1.0, 1.0 - screen.y / uResolution.y * 2.0, 0.0, 1.0);
  float fade = smoothstep(0.0, 0.10, u) * pow(max(1.0 - u, 0.0), 1.35);
  vColor = vec4(aColor.rgb, aColor.a * fade);
  vShape = shape;
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vShape;
in vec2 vLocal;
out vec4 outColor;
void main() {
  // 柔边光点；火花在同一四边形里被顶点沿速度方向拉长。
  float d = length(vLocal);
  float soft = exp(-d * d * (vShape > 0.5 ? 2.6 : 3.8));
  float core = exp(-d * d * 9.0) * (vShape > 0.5 ? 0.6 : 0.25);
  outColor = vec4(vColor.rgb * (1.0 + core), vColor.a * soft);
}
`;

// 环境浮尘：没有顶点缓冲，全部按 gl_InstanceID 与时间解析生成。
export const MOTE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec2 uResolution;
uniform vec4 uBoardRect;
uniform float uTime;
uniform vec3 uGold;
uniform vec3 uTeal;
out vec4 vColor;
out vec2 vLocal;
${GLSL_UTIL}
void main() {
  vLocal = aPos;
  float id = float(gl_InstanceID);
  vec2 h = hash22(vec2(id, 5.7));
  vec2 h2 = hash22(vec2(id + 7.0, 1.9));
  float t = uTime * (0.010 + 0.018 * h2.x);
  vec2 field = vec2(fract(h.x + t + 0.05 * sin(uTime * 0.21 + id)), fract(h.y - t * 0.7)) * vec2(520.0, 420.0);
  field += vec2(sin(uTime * 0.35 + id * 1.4), cos(uTime * 0.29 + id)) * vec2(7.0, 5.0);
  float size = 1.0 + 2.0 * h2.y;
  float twinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.7 + h.x) + id * 2.3), 2.0);
  vec2 local = field + aPos * (size * 4.0);
  vec2 screen = uBoardRect.xy + local / vec2(520.0, 420.0) * uBoardRect.zw;
  gl_Position = vec4(screen.x / uResolution.x * 2.0 - 1.0, 1.0 - screen.y / uResolution.y * 2.0, 0.0, 1.0);
  vec3 col = mix(uGold, uTeal, smoothstep(0.35, 0.75, h.y));
  vColor = vec4(col, twinkle * 0.27);
}
`;

export const MOTE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vLocal;
out vec4 outColor;
void main() {
  float d = length(vLocal);
  float a = exp(-d * d * 3.0);
  outColor = vec4(vColor.rgb, vColor.a * a);
}
`;
