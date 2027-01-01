// MP4 回放导出：用 WebCodecs 编码 H.264，再用一个轻量 MP4 muxer 封装。
// 每一帧都会让 WebGL 舞台重新在 672x525 的离屏画布上渲染，因此成片与实时画面同源。
import { StageRenderer } from '../render/stage-renderer.js';
import { drawArenaOverlay } from '../render/overlay.js';
import { interpolate } from '../core/timeline.js';

export const replayVideo = { width: 720, height: 720, fps: 30, tail: 51 };

export function replayLabel(match) {
  if (match.title) return (match.day ? `第${match.day}天 · ` : '') + match.title;
  return '两人试招';
}

export function replayFramePlan(match) {
  const { fps, tail } = replayVideo;
  const heavy = match.events.filter((e) => e.kind === 'attack' && e.special && e.damage >= 10);
  const timeline = [];
  let cursor = 0;
  let lastStop = -1;
  const length = Math.ceil(match.duration * fps);
  for (let frame = 0; frame < length; frame++) {
    const time = frame / fps;
    timeline.push({ time, result: false });
    while (cursor < heavy.length && heavy[cursor].time <= time) {
      if (time - lastStop > 0.27) {
        timeline.push({ time, result: false }, { time, result: false });
        lastStop = time;
      }
      cursor++;
    }
  }
  for (let frame = 0; frame < tail; frame++) timeline.push({ time: match.duration, result: true });
  return timeline;
}

// ---------- MP4 容器 ----------
function binaryNumbers(bytes, ...values) {
  const buffer = new Uint8Array(bytes * values.length);
  const view = new DataView(buffer.buffer);
  values.forEach((value, i) => (bytes === 4 ? view.setUint32(i * 4, value) : view.setUint16(i * 2, value)));
  return buffer;
}
const mp32 = (...values) => binaryNumbers(4, ...values);
const mp16 = (...values) => binaryNumbers(2, ...values);
const ascii = (value) => new TextEncoder().encode(value);
function joinBytes(...parts) {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}
function mpBox(type, ...parts) {
  return joinBytes(mp32(8 + parts.reduce((sum, part) => sum + part.byteLength, 0)), ascii(type), ...parts);
}
function mpFull(type, flags, ...parts) {
  return mpBox(type, mp32(flags), ...parts);
}
function h264File(samples, configuration) {
  const { width, height, fps } = replayVideo;
  const timescale = 30000, frameDuration = timescale / fps;
  const duration = samples.length * frameDuration;
  const zero = (length) => new Uint8Array(length);
  const matrix = mp32(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);
  const ftyp = mpBox('ftyp', ascii('isom'), mp32(512), ascii('isomiso2avc1mp41'));
  const dataLength = samples.reduce((sum, sample) => sum + sample.bytes.length, 0);
  const avc1 = mpBox(
    'avc1', zero(6), mp16(1), zero(16), mp16(width, height), mp32(4718592, 4718592, 0),
    mp16(1), zero(32), mp16(24, 65535), mpBox('avcC', configuration),
  );
  const keys = samples.flatMap((sample, i) => (sample.key ? [i + 1] : []));
  const table = mpBox(
    'stbl',
    mpFull('stsd', 0, mp32(1), avc1),
    mpFull('stts', 0, mp32(1, samples.length, frameDuration)),
    mpFull('stsc', 0, mp32(1, 1, samples.length, 1)),
    mpFull('stsz', 0, mp32(0, samples.length, ...samples.map((sample) => sample.bytes.length))),
    mpFull('stco', 0, mp32(1, ftyp.length + 8)),
    mpFull('stss', 0, mp32(keys.length, ...keys)),
  );
  const mediaInfo = mpBox(
    'minf',
    mpFull('vmhd', 1, zero(8)),
    mpBox('dinf', mpFull('dref', 0, mp32(1), mpFull('url ', 1))),
    table,
  );
  const media = mpBox(
    'mdia',
    mpFull('mdhd', 0, mp32(0, 0, timescale, duration), mp16(21956, 0)),
    mpFull('hdlr', 0, mp32(0), ascii('vide'), zero(12), ascii('VideoHandler\0')),
    mediaInfo,
  );
  const track = mpBox(
    'trak',
    mpFull('tkhd', 7, mp32(0, 0, 1, 0, duration), zero(16), matrix, mp32(width * 65536, height * 65536)),
    media,
  );
  const movie = mpBox(
    'moov',
    mpFull('mvhd', 0, mp32(0, 0, timescale, duration, 65536), mp16(256), zero(10), matrix, zero(24), mp32(2)),
    track,
  );
  return new Blob([ftyp, mp32(dataLength + 8), ascii('mdat'), ...samples.map((s) => s.bytes), movie], { type: 'video/mp4' });
}

// ---------- 720x720 回放画框 ----------
function paintExportChrome(ctx, match, time, isFinal, result) {
  const P = replayVideo;
  const fill = ctx.createLinearGradient(0, 0, P.width, P.height);
  fill.addColorStop(0, '#1d322a');
  fill.addColorStop(0.5, '#14231e');
  fill.addColorStop(1, '#0b1411');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, P.width, P.height);

  // 顶部的高光与边框。
  const topGlow = ctx.createRadialGradient(360, 70, 8, 360, 70, 420);
  topGlow.addColorStop(0, 'rgba(226,182,115,.16)');
  topGlow.addColorStop(1, 'rgba(226,182,115,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, P.width, 200);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(214,178,120,.55)';
  ctx.strokeRect(12.5, 12.5, 695, 695);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f0d3a2';
  ctx.font = 'bold 19px "Songti SC","STSong","SimSun",serif';
  ctx.fillText('白砚山 · 斗法录', 32, 45);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#c5b28e';
  ctx.font = '13px "Microsoft YaHei","PingFang SC",sans-serif';
  ctx.fillText('灵珠重制 · WEBGL2', 688, 44);
  ctx.font = 'bold 16px "Microsoft YaHei","PingFang SC",sans-serif';
  ctx.fillStyle = '#ddbf93';
  ctx.fillText(replayLabel(match), 688, 66);

  const state = interpolate(match, time);
  [match.left, match.right].forEach((fighter, i) => {
    const x = i === 0 ? 33 : 409;
    ctx.textAlign = i === 0 ? 'left' : 'right';
    ctx.fillStyle = '#fff0d5';
    ctx.font = 'bold 27px "Songti SC","STSong","SimSun",serif';
    ctx.fillText(fighter.name, i === 0 ? x : x + 278, 92);
    ctx.textAlign = i === 0 ? 'right' : 'left';
    ctx.font = 'bold 14px "Microsoft YaHei","PingFang SC",system-ui';
    ctx.fillStyle = fighter.color;
    ctx.fillText(`${state[i].hp} / ${fighter.hp}`, i === 0 ? 309 : 411, 89);
    ctx.fillStyle = '#0d1713';
    ctx.fillRect(x, 102, 278, 9);
    const bar = (278 * state[i].hp) / fighter.hp;
    ctx.fillStyle = fighter.color;
    ctx.fillRect(i === 0 ? x : x + 278 - bar, 102, bar, 9);
    const need = Math.max(1, ...fighter.skills.map((skill) => skill.cost));
    const qiBar = fighter.dummy ? 0 : 278 * Math.min(1, (state[i].qi || 0) / need);
    ctx.fillStyle = '#33463c';
    ctx.fillRect(x, 117, 278, 3);
    ctx.fillStyle = '#e9b77e';
    ctx.fillRect(i === 0 ? x : x + 278 - qiBar, 117, qiBar, 3);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d9b685';
  ctx.font = 'bold 16px "Songti SC","STSong","SimSun",serif';
  ctx.fillText('对', 360, 94);
}

function paintExportFooter(ctx, match, time, result) {
  const final = match.__isFinal;
  const isDraw = Boolean(match.draw) || !match.winner;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f1ddba';
  ctx.font = 'bold 18px "Microsoft YaHei","PingFang SC",sans-serif';
  const footer = result
    ? (isDraw ? '平局' : `${match.winner.name}${final ? ' · 武林盟主' : ' 胜出'}`)
    : '白砚山 · 灵珠试剑台';
  ctx.fillText(footer, 33, 683);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#d0ac77';
  ctx.font = 'bold 17px "Microsoft YaHei","PingFang SC",system-ui';
  ctx.fillText(`${time.toFixed(1)} s`, 687, 683);

  if (result) {
    ctx.fillStyle = 'rgba(16,24,19,.93)';
    ctx.fillRect(142, 312, 436, 116);
    ctx.strokeStyle = 'rgba(220,174,110,.75)';
    ctx.strokeRect(142.5, 312.5, 435, 115);
    const glow = ctx.createRadialGradient(360, 365, 8, 360, 365, 260);
    glow.addColorStop(0, 'rgba(231,190,128,.16)');
    glow.addColorStop(1, 'rgba(231,190,128,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(142, 312, 436, 116);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe6b9';
    ctx.font = 'bold 29px "Songti SC","STSong","SimSun",serif';
    ctx.fillText(isDraw ? '平局' : match.winner.name, 360, 366);
    ctx.font = '17px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.fillStyle = '#f2d6ad';
    ctx.fillText(isDraw
      ? (match.kind === 'playoff' ? '平局重赛' : '双方各积 1 分')
      : (final ? '武林盟主' : '本场胜出'), 360, 398);
  }
}

export async function encodeReplay(match, { isFinal = false, backdrop, onProgress = () => {}, cancelled = () => false } = {}) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('当前浏览器不支持 WebCodecs 视频导出。');
  }
  const config = {
    codec: 'avc1.42001f', width: replayVideo.width, height: replayVideo.height,
    framerate: replayVideo.fps, bitrate: 4_200_000, latencyMode: 'realtime', avc: { format: 'avc' },
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) {
    throw new Error('当前浏览器的 H.264 编码器不可用。');
  }

  const plan = replayFramePlan(match);
  const stageCanvas = document.createElement('canvas');
  const stage = new StageRenderer(stageCanvas, { backdrop, exportMode: true });
  await stage.init();
  const STAGE_W = 672, STAGE_H = 525;
  stage.resize(STAGE_W, STAGE_H, 1);

  const overlay = document.createElement('canvas');
  overlay.width = STAGE_W;
  overlay.height = STAGE_H;
  const octx = overlay.getContext('2d');

  const canvas = document.createElement('canvas');
  canvas.width = replayVideo.width;
  canvas.height = replayVideo.height;
  const ctx = canvas.getContext('2d');

  const samples = [];
  let configuration;
  let failure;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      if (meta.decoderConfig?.description) configuration = new Uint8Array(meta.decoderConfig.description);
      samples.push({ bytes, key: chunk.type === 'key', timestamp: chunk.timestamp });
    },
    error(error) { failure = error; },
  });
  const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

  const tagged = { ...match, __isFinal: isFinal };
  try {
    encoder.configure(config);
    for (const [i, frame] of plan.entries()) {
      if (cancelled()) throw new Error('已取消导出。');
      if (failure) throw failure;
      while (encoder.encodeQueueSize > 7) {
        await pause();
        if (cancelled()) throw new Error('已取消导出。');
        if (failure) throw failure;
      }
      const rows = match.events.filter((e) => e.time <= frame.time && frame.time - e.time <= 0.78);
      stage.render(match, frame.time, rows);
      drawArenaOverlay(octx, {
        match, time: frame.time, recent: rows, layout: stage.layout, dpr: stage.dpr, motion: true,
      });
      paintExportChrome(ctx, tagged, frame.time, isFinal);
      ctx.drawImage(stageCanvas, 24, 124, STAGE_W, STAGE_H);
      ctx.drawImage(overlay, 24, 124, STAGE_W, STAGE_H);
      paintExportFooter(ctx, tagged, frame.time, frame.result);
      const videoFrame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / replayVideo.fps),
        duration: Math.round(1e6 / replayVideo.fps),
      });
      try {
        encoder.encode(videoFrame, { keyFrame: i % 60 === 0 });
      } finally {
        videoFrame.close();
      }
      if (i % 12 === 0) {
        onProgress(i, plan.length);
        await pause();
      }
    }
    await encoder.flush();
    if (failure) throw failure;
    if (!configuration || samples.length !== plan.length || !samples[0].key || samples.some((sample, i) => i && sample.timestamp <= samples[i - 1].timestamp)) {
      throw new Error('浏览器返回的视频帧不完整。');
    }
    return h264File(samples, configuration);
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    stage.dispose();
  }
}
