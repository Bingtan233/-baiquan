// WebGL2 基础设施：编译着色器、管理程序、FBO、纹理、四边形与顶点批次。
// 这里不负责业务绘制，只把 WebGL 的样板代码收拢成小块，方便渲染器按需复用。

export function getWebGL2(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    ...options,
  });
  if (!gl) throw new Error('当前浏览器不支持 WebGL2');
  return gl;
}

function withDefines(source, defines) {
  if (!defines) return source;
  if (!source.includes('#version 300 es')) return `${defines}\n${source}`;
  return source.replace('#version 300 es', `#version 300 es\n${defines}`);
}

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`[${label}] 着色器编译失败：${info}`);
  }
  return shader;
}

export class GLProgram {
  constructor(gl, vertexSource, fragmentSource, { label = 'program', defines = '' } = {}) {
    this.gl = gl;
    this.label = label;
    const vertex = compileShader(gl, gl.VERTEX_SHADER, withDefines(vertexSource, defines), `${label}/vs`);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, withDefines(fragmentSource, defines), `${label}/fs`);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`[${label}] 程序链接失败：${info}`);
    }
    this.program = program;
    this.locations = new Map();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      const name = info.name.replace(/\[0\]$/, '');
      this.locations.set(name, gl.getUniformLocation(program, info.name));
    }
  }

  use() {
    this.gl.useProgram(this.program);
    return this;
  }

  loc(name) {
    return this.locations.get(name) ?? null;
  }

  f(name, value) {
    const at = this.loc(name);
    if (at) this.gl.uniform1f(at, value);
    return this;
  }

  i(name, value) {
    const at = this.loc(name);
    if (at) this.gl.uniform1i(at, value);
    return this;
  }

  v2(name, x, y) {
    const at = this.loc(name);
    if (at) this.gl.uniform2f(at, x, y);
    return this;
  }

  v2a(name, values) {
    const at = this.loc(name);
    if (at) this.gl.uniform2fv(at, values);
    return this;
  }

  v1a(name, values) {
    const at = this.loc(name);
    if (at) this.gl.uniform1fv(at, values);
    return this;
  }

  v4a(name, values) {
    const at = this.loc(name);
    if (at) this.gl.uniform4fv(at, values);
    return this;
  }

  v3(name, x, y, z) {
    const at = this.loc(name);
    if (at) this.gl.uniform3f(at, x, y, z);
    return this;
  }

  v3a(name, values) {
    const at = this.loc(name);
    if (at) this.gl.uniform3fv(at, values);
    return this;
  }

  v4(name, x, y, z, w) {
    const at = this.loc(name);
    if (at) this.gl.uniform4f(at, x, y, z, w);
    return this;
  }

  texture(name, unit, texture) {
    const at = this.loc(name);
    if (at == null) return this;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.gl.uniform1i(at, unit);
    return this;
  }
}

export function createQuad(gl) {
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return {
    vao,
    draw() {
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    },
  };
}

export class RenderTarget {
  constructor(gl, width, height, { float = false, label = 'target' } = {}) {
    this.gl = gl;
    this.label = label;
    this.texture = gl.createTexture();
    this.framebuffer = gl.createFramebuffer();
    this.width = 0;
    this.height = 0;
    this.float = float;
    this.resize(width, height);
  }

  resize(width, height) {
    const gl = this.gl;
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0,
      this.float ? gl.RGBA16F : gl.RGBA8,
      width, height, 0, gl.RGBA,
      this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      throw new Error(`[${this.label}] FBO 不完整：0x${status.toString(16)}`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  bind() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    return this;
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.framebuffer);
  }
}

export function createImageTexture(gl, image, { srgb = true, mipmap = true, label = 'texture' } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

export function createCanvasTexture(gl, draw, width, height, { srgb = true, mipmap = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  return createImageTexture(gl, canvas, { srgb, mipmap });
}

export function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('背景图加载失败'));
    image.src = source;
  });
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
