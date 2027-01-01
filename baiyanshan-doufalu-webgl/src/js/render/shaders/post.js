import { GLSL_UTIL } from './common.js';

export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform vec2 uTexel;
${GLSL_UTIL}
void main() {
  vec3 a = texture(uScene, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  vec3 b = texture(uScene, vUv + uTexel * vec2( 0.5, -0.5)).rgb;
  vec3 c = texture(uScene, vUv + uTexel * vec2(-0.5,  0.5)).rgb;
  vec3 d = texture(uScene, vUv + uTexel * vec2( 0.5,  0.5)).rgb;
  vec3 col = (a + b + c + d) * 0.25;
  float brightness = max(col.r, max(col.g, col.b));
  // 软膝阈值，避免大面积低亮度画面整体泛光。
  float knee = smoothstep(0.78, 1.18, brightness);
  outColor = vec4(col * knee, 1.0);
}
`;

export const DOWNSAMPLE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec3 a = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  vec3 b = texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  vec3 c = texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  vec3 d = texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  outColor = vec4((a + b + c + d) * 0.25, 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.2270270270;
  c += texture(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
  c += texture(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
  c += texture(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
  outColor = vec4(c, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform sampler2D uBloom4;
uniform vec2 uResolution;
uniform float uTime;
uniform float uBloomStrength;
uniform float uExposure;
uniform vec2 uShockCenter;
uniform float uShockRadius;
uniform float uShockStrength;
uniform vec2 uShake;
uniform float uFlash;
${GLSL_UTIL}

vec3 sampleSceneChroma(vec2 uv, vec2 dir, float amount) {
  vec3 c;
  c.r = texture(uScene, clamp(uv + dir * amount, vec2(0.001), vec2(0.999))).r;
  c.g = texture(uScene, clamp(uv, vec2(0.001), vec2(0.999))).g;
  c.b = texture(uScene, clamp(uv - dir * amount, vec2(0.001), vec2(0.999))).b;
  return c;
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 uv = vUv + uShake;

  // 冲击波的横向色散与折线偏移。
  vec2 delta = uv - uShockCenter;
  vec2 deltaA = vec2(delta.x * aspect, delta.y);
  float dist = length(deltaA);
  float ring = exp(-pow((dist - uShockRadius) / 0.065, 2.0)) * uShockStrength;
  vec2 dirA = dist > 0.0001 ? deltaA / dist : vec2(1.0, 0.0);
  vec2 dir = vec2(dirA.x / aspect, dirA.y);
  vec2 warped = uv + dir * ring * 0.022;
  float ca = 0.00055 + ring * 0.007 + length(deltaA) * 0.0008;

  vec3 scene = sampleSceneChroma(warped, dir, ca);

  // 五级泛光。
  vec3 bloom = vec3(0.0);
  bloom += texture(uBloom0, warped).rgb * 0.36;
  bloom += texture(uBloom1, warped).rgb * 0.29;
  bloom += texture(uBloom2, warped).rgb * 0.19;
  bloom += texture(uBloom3, warped).rgb * 0.11;
  bloom += texture(uBloom4, warped).rgb * 0.06;
  vec3 col = scene + bloom * uBloomStrength;

  // 被重击瞬间的一点暖白闪与冲击环自发光。
  col += vec3(1.0, 0.86, 0.68) * (uFlash * 0.18 + ring * 0.16);

  // 曝光、ACES 与轻微调色。
  col = aces(col * uExposure);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.09);
  col += vec3(0.010, 0.018, 0.015) * (1.0 - luma);
  col = pow(col, vec3(0.965, 1.0, 1.035));
  col *= vec3(1.025, 1.0, 0.975);

  // 椭圆暗角。
  vec2 q = vUv - 0.5;
  float vig = smoothstep(0.86, 0.28, length(q * vec2(1.0, aspect * 0.84)));
  col *= mix(0.62, 1.0, vig);

  // 胶片颗粒与青叶暗角。
  col += (hash21(gl_FragCoord.xy + floor(uTime * 30.0)) - 0.5) * 0.024;

  vec3 srgb = srgbOetf(col);
  // 色域收尾：极轻的 S 曲线，让暗部更沉、金饰更亮。
  srgb = mix(srgb, srgb * srgb * (3.0 - 2.0 * srgb), 0.12);
  outColor = vec4(srgb, 1.0);
}
`;
