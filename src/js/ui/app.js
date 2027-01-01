// 赛事控制器：串联模拟数据、舞台渲染、HUD、战报、赛季与时间轴。
import { fighters } from '../data/fighters.js';
import { firstSeed, LEAGUE_TIME_LIMIT, sampleRate } from '../core/config.js';
import { duel } from '../core/duel.js';
import { buildSeason } from '../core/season.js';
import { seededRandom } from '../core/rng.js';
import { interpolate } from '../core/timeline.js';
import { byId } from './dom.js';
import { renderBracket } from './bracket.js';
import { encodeReplay, replayLabel } from './export.js';

export class App {
  constructor({ renderer, overlay, sfx, backdrop }) {
    this.stageRenderer = renderer;
    this.overlay = overlay;
    this.sfx = sfx;
    this.backdrop = backdrop;
    this.motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.arenaShell = document.querySelector('.arena-shell');
    this.arenaCanvas = byId('arena');

    this.matches = [];
    this.seasonData = null;
    this.revealedCount = 0;
    this.viewDay = 1;
    this.completed = 0;
    this.index = 0;
    this.cursor = 0;
    this.elapsed = 0;
    this.playing = false;
    this.replay = false;
    this.timer = null;
    this.session = 0;
    this.baseMatches = 0;
    this.returnMatch = null;
    this.previousFrame = null;
    this.gaugeKey = '';
    this.freezeUntil = 0;
    this.lastHeavy = -10;
    this.highlightUntil = [0, 0];
    this.needsPaint = true;
    this.exportGeneration = 0;
    this.savedReplayUrl = null;

    this._frameLoop = this._frame.bind(this);
    this._resizeBound = this._resize.bind(this);
    this._pointerBound = this._pointerMove.bind(this);
    this._pointerLeaveBound = () => {
      this.stageRenderer.setPointer(0, 0);
      this.needsPaint = true;
    };
    this._visibilityBound = () => { this.previousFrame = null; };
  }

  init() {
    this._bindButtons();
    this._bindSparring();
    this._bindResize();
    this._bindPointer();
    this._syncOverlay();
    this._resize();
    document.addEventListener('visibilitychange', this._visibilityBound);
    requestAnimationFrame(this._frameLoop);
  }

  // ---------- 赛季/比赛装载 ----------
  mount(seed, shuffled) {
    clearTimeout(this.timer);
    this.sfx.resetRain();
    this.seasonData = buildSeason(seed, shuffled);
    this.matches = this.seasonData.matches;
    this.baseMatches = this.matches.length;
    this.revealedCount = 0;
    this.viewDay = 1;
    this.completed = 0;
    this.returnMatch = null;
    byId('original').hidden = !shuffled;
    this.loadMatch(0);
  }

  isSparring(i) {
    return i >= this.baseMatches;
  }

  hydrateMatch(matchIndex) {
    const match = this.matches[matchIndex];
    if (match.frames) return match;
    const options = match.kind === 'playoff'
      ? { timeLimit: Infinity, drawOnTimeout: false }
      : { timeLimit: LEAGUE_TIME_LIMIT, drawOnTimeout: true };
    const full = duel(match.left, match.right, seededRandom(match.seed), options);
    const merged = { ...match, ...full };
    this.matches[matchIndex] = merged;
    return merged;
  }

  loadMatch(matchIndex, isReplay = false) {
    clearTimeout(this.timer);
    this.playing = false;
    this.replay = isReplay;
    this.index = matchIndex;
    this.cursor = 0;
    this.elapsed = 0;
    this.gaugeKey = '';
    this.previousFrame = null;
    this.clearImpact();
    this.sfx.resetRain();
    const match = this.hydrateMatch(this.index);
    if (match.day) this.viewDay = match.day;
    const score = match.kind === 'playoff' ? ` · 大比分 ${match.seriesWinsL}:${match.seriesWinsR}` : '';
    const dayPrefix = match.day ? `第${match.day}天 · ` : '';
    byId('round-title').textContent = this.isSparring(this.index)
      ? '两人试招'
      : `${dayPrefix}${match.title || '对决'}${score}${isReplay ? ' · 回看' : ''}`;
    byId('scene-caption').textContent = `${match.left.school}  对阵  ${match.right.school}`;
    byId('turn').textContent = '待开战';
    byId('log').replaceChildren();
    this.addLog(null, `${match.left.name}与${match.right.name}登上试剑台。`);
    this.mountHud('left-hud', match.left);
    this.mountHud('right-hud', match.right);
    this.updateHud(match.frames[0]);
    this.syncTimeline();
    this.needsPaint = true;
    this._paint(match, 0, []);
    this.renderControls();
    this.renderBracket();
  }

  // ---------- HUD 与日志 ----------
  mountHud(id, f) {
    const box = byId(id);
    box.style.setProperty('--tint', f.color);
    box.innerHTML = `<div class="hud-title"><span class="hud-name">${f.name}</span><span class="hud-hp"></span></div><div class="meter" role="progressbar" aria-label="${f.name}的气血" aria-valuemin="0" aria-valuemax="${f.hp}"><span></span></div><div class="qi" aria-label="气势"><span class="qi-name">气</span><div class="qi-track"><i></i></div><b class="qi-value">0</b></div><div class="hud-cast" aria-live="off"></div>`;
  }

  updateHud(state) {
    const match = this.matches[this.index];
    if (!match) return;
    [match.left, match.right].forEach((f, i) => {
      const element = byId(i === 0 ? 'left-hud' : 'right-hud');
      if (!element) return;
      const { hp, qi, shield, wineMode } = state[i];
      const shieldValue = shield || 0;
      element.querySelector('.hud-hp').textContent = `${hp} / ${f.hp}` + (shieldValue > 0 ? ` · 盾 ${Math.ceil(shieldValue)}` : '');
      const meter = element.querySelector('.meter');
      meter.setAttribute('aria-valuenow', hp);
      const hpPct = Math.max(0, Math.min(100, (100 * hp) / f.hp));
      const shieldPct = Math.max(0, Math.min(100 - hpPct, (100 * shieldValue) / f.hp));
      meter.firstElementChild.style.width = `${hpPct}%`;
      meter.style.setProperty('--shield-width', `${shieldPct}%`);
      meter.style.setProperty('--shield-left', `${i === 0 ? hpPct : 100 - hpPct - shieldPct}%`);
      const gauge = element.querySelector('.qi');
      const qiValue = f.dummy ? 0 : (qi || 0);
      const need = f.id === 'wine' && wineMode ? 3 : Math.max(1, ...f.skills.map((skill) => skill.cost));
      gauge.setAttribute('aria-label', `气势 ${qiValue.toFixed(1)} / ${need}`);
      gauge.querySelector('.qi-value').textContent = qiValue.toFixed(1);
      gauge.querySelector('.qi-track i').style.width = `${Math.min(100, (100 * qiValue) / need)}%`;
    });
  }

  addLog(turn, text, notes = []) {
    const list = byId('log');
    const line = document.createElement('li');
    if (turn) {
      const number = document.createElement('small');
      number.textContent = `${turn.toFixed(1)} 秒`;
      line.append(number);
    }
    const phrase = document.createElement('b');
    phrase.textContent = text;
    line.append(phrase);
    if (notes.length) line.append(document.createTextNode('　' + notes.join(' · ')));
    list.append(line);
    list.scrollTop = list.scrollHeight;
  }

  renderControls() {
    const match = this.matches[this.index];
    if (!match) return;
    const end = this.elapsed >= match.duration - 1e-6;
    byId('play').textContent = this.playing
      ? '暂停'
      : end
        ? (this.index >= this.baseMatches - 1 ? '再看本场' : '下一场')
        : this.elapsed > 0 ? '继续观战' : '开擂';
    byId('skip').disabled = end;
    byId('fight-status').textContent = end
      ? (match.draw ? '平局' : '已分胜负')
      : this.playing ? '交手中' : this.elapsed > 0 ? '暂停' : this.replay ? '回看' : '候场';
  }

  renderBracket() {
    renderBracket(this);
  }

  // ---------- 事件与高亮 ----------
  record(e) {
    if (e.kind === 'bump' || e.kind === 'wall') return;
    const match = this.matches[this.index];
    if (e.kind === 'cast') {
      this.addLog(e.time, `${[match.left, match.right][e.index].name}发动「${e.move}」`);
      return;
    }
    if (e.kind === 'bomb') {
      this.addLog(e.time, `${[match.left, match.right][e.index].name}的扇底惊雷钉在墙上，留下触发雷`);
      return;
    }
    if (e.kind === 'blast') {
      const name = [match.left, match.right][e.index].name;
      if (e.exploded) this.addLog(e.time, `${name}的扇底惊雷触发雷爆炸`);
      else if (e.cleared) this.addLog(e.time, `${name}的扇底惊雷震散 ${e.cleared} 个远程招式`);
      return;
    }
    if (e.kind === 'haste') {
      this.addLog(e.time, `${[match.left, match.right][e.index].name}脚下生风，突然加速`);
      return;
    }
    if (e.kind === 'heal') {
      this.addLog(e.time, `${e.move} · ${e.name}回气 +${e.amount}`);
      return;
    }
    if (e.kind === 'mode') {
      this.addLog(e.time, `${e.name}的护盾耗尽并被击伤，进入「${e.move}」状态`);
      return;
    }
    if (e.kind === 'deflect') {
      this.addLog(e.time, `落木横门 · ${e.reason}`);
      return;
    }
    if (e.kind === 'clash') {
      this.addLog(e.time, '兵刃相击 · 双双弹开');
      return;
    }
    const actor = e.index === 0 ? match.left : match.right;
    const shielded = (e.notes || []).some((note) => String(note).includes('护盾挡下'));
    this.addLog(
      e.time,
      `${actor.name}使出「${e.move}」${e.dodged ? '' : e.damage ? ` · 伤害 ${e.damage}` : shielded ? '' : ' · 格挡'}`,
      e.notes,
    );
  }

  highlight(e) {
    const label = byId(e.index === 0 ? 'left-hud' : 'right-hud')?.querySelector('.hud-cast');
    if (!label) return;
    const move = document.createElement('b');
    move.textContent = e.move;
    const info = document.createElement('small');
    info.textContent = e.kind === 'cast' ? '发动' : e.dodged ? '闪避' : e.damage ? `命中 ${e.damage}` : '格挡';
    label.replaceChildren(move, info);
    label.classList.remove('show');
    void label.offsetWidth;
    label.classList.add('show');
    this.highlightUntil[e.index] = e.time + (e.kind === 'cast' ? 1.3 : 1.05);
  }

  clearSkillLabels() {
    for (const i of [0, 1]) {
      const label = byId(i === 0 ? 'left-hud' : 'right-hud')?.querySelector('.hud-cast');
      if (label) {
        label.classList.remove('show');
        label.replaceChildren();
      }
      this.highlightUntil[i] = 0;
    }
  }

  clearImpact() {
    this.freezeUntil = 0;
    this.lastHeavy = -10;
    this.clearSkillLabels();
  }

  maybeTriggerRainLove(e) {
    if (this.sfx.rainTriggered || !e || e.kind !== 'cast' || e.move !== '雨爱' || (e.stacks || 0) < 6) return;
    const match = this.matches[this.index];
    if (!match || match.kind !== 'playoff' || match.round !== 3) return;
    const caster = e.index === 0 ? match.left : match.right;
    if (!caster || caster.id !== 'rain') return;
    this.sfx.rainTriggered = true;
    this.addLog(null, '决赛彩蛋 · 雨爱 DJ版自动播放！');
    byId('scene-caption').textContent = '彩蛋 · 雨爱 DJ版';
    this.sfx.startRainLove();
  }

  // ---------- 播放与时间轴 ----------
  start() {
    clearTimeout(this.timer);
    this.playing = true;
    this.previousFrame = null;
    byId('scene-caption').textContent = '兵刃、阵法与飞招，各有交锋距离';
    this.renderControls();
  }

  finishMatch() {
    clearTimeout(this.timer);
    const match = this.matches[this.index];
    for (let i = this.cursor; i < match.events.length; i++) this.record(match.events[i]);
    this.cursor = match.events.length;
    this.elapsed = match.duration;
    this.needsPaint = true;
    this._paint(match, this.elapsed, []);
    this.clearImpact();
    this.sfx.stopRainLove();
    this.updateHud(match.ending);
    this.updateClock();
    const cleanWin = match.ending.some((s) => !s.hp);
    if (match.draw || !match.winner) {
      const suffix = match.kind === 'league' ? '，双方各积 1 分' : match.kind === 'playoff' ? '，本局不计胜场并重赛' : '';
      this.addLog(null, `${LEAGUE_TIME_LIMIT} 秒时限已到，${match.left.name}与${match.right.name}战平${suffix}。`);
      byId('scene-caption').textContent = this.isSparring(this.index) ? '试招平局' : match.kind === 'playoff' ? '平局 · 重赛' : '平局';
    } else {
      const tied = match.ending[0].hp * match.right.hp === match.ending[1].hp * match.left.hp;
      const points = match.kind === 'league' ? ' · 胜者 +3 分' : '';
      this.addLog(null, `${match.winner.name}${cleanWin ? '胜出' : tied ? '平局抽签胜出' : '按剩余气血比例胜出'}${this.index === this.baseMatches - 1 ? '，获授盟主令！' : points ? points + '。' : '。'}`);
      byId('scene-caption').textContent = `${match.winner.name} ${this.isSparring(this.index) ? '试招胜出' : this.index === this.baseMatches - 1 ? '获授盟主令' : match.kind === 'league' ? '联赛得分' : '晋级'}`;
    }
    if (!this.replay && !this.isSparring(this.index) && this.index === this.revealedCount) {
      this.revealedCount = Math.min(this.baseMatches, this.revealedCount + 1);
      this.completed = this.revealedCount;
    }
    const advance = this.playing && !this.replay && this.index < this.baseMatches - 1;
    this.playing = false;
    this.renderControls();
    this.renderBracket();
    if (advance) {
      const next = this.index + 1;
      this.timer = setTimeout(() => { this.loadMatch(next); this.start(); }, 1450);
    }
  }

  updateClock() {
    byId('turn').textContent = `${this.elapsed.toFixed(1)} 秒`;
    this.syncTimeline();
  }

  syncTimeline() {
    const match = this.matches[this.index];
    if (!match) return;
    const slider = byId('timeline');
    slider.max = Math.ceil(match.duration * sampleRate);
    slider.value = Math.min(Number(slider.max), Math.round(this.elapsed * sampleRate));
    byId('timecode').textContent = `${this.elapsed.toFixed(2)} 秒`;
  }

  seek(frameIndex) {
    const match = this.matches[this.index];
    if (!match) return;
    clearTimeout(this.timer);
    if (this.index < this.completed) this.replay = true;
    this.playing = false;
    this.clearImpact();
    this.elapsed = Math.max(0, Math.min(match.duration, frameIndex / sampleRate));
    const next = match.events.findIndex((e) => e.time > this.elapsed);
    this.cursor = next === -1 ? match.events.length : next;
    byId('log').replaceChildren();
    this.addLog(null, `${match.left.name}与${match.right.name}登上试剑台。`);
    for (const event of match.events.slice(0, this.cursor)) this.record(event);
    if (this.elapsed >= match.duration - 1e-6) {
      this.finishMatch();
      return;
    }
    const ready = match.events.slice(0, this.cursor).filter((e) => this.elapsed - e.time <= 0.74);
    this.updateHud(interpolate(match, this.elapsed));
    this._paint(match, this.elapsed, ready);
    this.updateClock();
    byId('scene-caption').textContent = '逐帧回看';
    this.needsPaint = false;
    this.renderControls();
  }

  _recent(match, window = 0.78) {
    const list = [];
    for (let i = this.cursor - 1; i >= 0 && this.elapsed - match.events[i].time < window; i--) {
      if (this.motion || this.elapsed - match.events[i].time < 0.2) list.unshift(match.events[i]);
    }
    return list;
  }

  _paint(match, time, recent) {
    if (!this.stageRenderer || !match) return;
    this.stageRenderer.render(match, time, recent);
    this.overlay.draw({
      match,
      time,
      recent,
      layout: this.stageRenderer.layout,
      dpr: this.stageRenderer.dpr,
      motion: this.motion,
    });
    this.needsPaint = false;
  }

  _paintCurrent() {
    const match = this.matches[this.index];
    if (!match) return;
    this._paint(match, this.elapsed, this._recent(match));
  }

  _frame(now) {
    const match = this.matches[this.index];
    if (match) {
      if (this.playing) {
        const rate = Number(byId('speed').value);
        const delta = this.previousFrame === null || now < this.freezeUntil
          ? 0
          : Math.min(0.13, (now - this.previousFrame) / 1000);
        this.elapsed = Math.min(match.duration, this.elapsed + delta * rate);
        while (this.cursor < match.events.length && match.events[this.cursor].time <= this.elapsed) {
          const e = match.events[this.cursor++];
          this.record(e);
          this.sfx.hit(e);
          this.maybeTriggerRainLove(e);
          if (e.kind === 'cast' || (e.kind === 'attack' && e.special)) this.highlight(e);
          if (rate <= 2 && e.kind === 'attack' && e.special && e.damage >= 10 && e.time - this.lastHeavy > 0.25) {
            this.elapsed = e.time;
            this.lastHeavy = e.time;
            this.freezeUntil = now + (e.time >= match.duration - 0.002 ? 220 : rate === 1 ? 75 : 40);
            break;
          }
        }
        for (const i of [0, 1]) {
          if (this.highlightUntil[i] && this.elapsed > this.highlightUntil[i]) {
            this.highlightUntil[i] = 0;
            const label = byId(i === 0 ? 'left-hud' : 'right-hud')?.querySelector('.hud-cast');
            if (label) {
              label.classList.remove('show');
              label.replaceChildren();
            }
          }
        }
        const hud = interpolate(match, this.elapsed);
        const key = hud.map(({ hp, qi, shield }) => `${hp}:${Math.round((qi || 0) * 10)}:${Math.ceil(shield || 0)}`).join('/');
        if (key !== this.gaugeKey) {
          this.gaugeKey = key;
          this.updateHud(hud);
        }
        this.updateClock();
        let finished = false;
        if (this.elapsed >= match.duration && now >= this.freezeUntil) {
          this.finishMatch();
          finished = true;
        }
        if (!finished) this._paint(match, this.elapsed, this._recent(match));
      } else if (this.needsPaint) {
        this._paintCurrent();
      }
    }
    this.previousFrame = now;
    requestAnimationFrame(this._frameLoop);
  }

  // ---------- 尺寸、指针、外框 ----------
  _syncOverlay() {
    this.overlay.resize(this.stageRenderer.width, this.stageRenderer.height);
  }

  _resize() {
    const shell = this.arenaShell;
    if (!shell) return;
    const cssW = shell.clientWidth;
    const cssH = shell.clientHeight;
    if (cssW < 10 || cssH < 10) return;
    this.stageRenderer.resize(cssW, cssH, window.devicePixelRatio || 1);
    this._syncOverlay();
    this.needsPaint = true;
    if (this.matches && this.matches[this.index] && !this.playing) this._paintCurrent();
  }

  _pointerMove(event) {
    const rect = this.arenaCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    this.stageRenderer.setPointer(nx, ny);
    if (!this.playing) this.needsPaint = true;
  }

  _bindResize() {
    if (typeof ResizeObserver !== 'undefined' && this.arenaShell) {
      this.resizeObserver = new ResizeObserver(() => this._resize());
      this.resizeObserver.observe(this.arenaShell);
    } else {
      window.addEventListener('resize', this._resizeBound);
    }
  }

  _bindPointer() {
    if (!this.arenaShell) return;
    this.arenaShell.addEventListener('pointermove', this._pointerBound);
    this.arenaShell.addEventListener('pointerleave', this._pointerLeaveBound);
  }

  // ---------- 控件 ----------
  _bindButtons() {
    byId('play').addEventListener('click', () => {
      clearTimeout(this.timer);
      if (this.playing) {
        this.playing = false;
        this.renderControls();
        return;
      }
      if (this.elapsed >= this.matches[this.index].duration - 1e-6) {
        if (this.index < this.baseMatches - 1) this.loadMatch(this.index + 1, this.index + 1 < this.revealedCount);
        else this.loadMatch(this.index, true);
      }
      this.start();
    });

    byId('skip').addEventListener('click', () => {
      this.playing = false;
      this.finishMatch();
    });
    byId('shuffle').addEventListener('click', () => this.mount((Date.now() + ++this.session) >>> 0, true));
    byId('original').addEventListener('click', () => this.mount(firstSeed, false));

    byId('sound').addEventListener('click', async () => {
      const result = await this.sfx.toggle();
      if (result.error) {
        byId('sound').textContent = '音效不可用';
        byId('sound').disabled = true;
        return;
      }
      byId('sound').setAttribute('aria-pressed', String(result.enabled));
      byId('sound').textContent = result.enabled ? '音效 开' : '音效 关';
    });

    byId('timeline').addEventListener('input', (e) => this.seek(Number(e.target.value)));
    byId('prev-frame').addEventListener('click', () => this.seek(Math.round(this.elapsed * sampleRate) - 1));
    byId('next-frame').addEventListener('click', () => this.seek(Math.round(this.elapsed * sampleRate) + 1));

    byId('export-mp4').addEventListener('click', () => this._exportReplay());
    byId('cancel-export').addEventListener('click', () => { this.exportGeneration++; });
  }

  _bindSparring() {
    const left = byId('sparring-left');
    const right = byId('sparring-right');
    for (const f of fighters) {
      for (const select of [left, right]) {
        const option = document.createElement('option');
        option.value = f.id;
        option.textContent = `${f.name} · ${f.school}`;
        select.append(option);
      }
    }
    left.value = 'heart';
    right.value = 'pear';
    byId('open-sparring').addEventListener('click', () => {
      byId('sparring-note').textContent = '';
      byId('sparring').showModal();
    });
    byId('sparring-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const a = fighters.find((f) => f.id === left.value);
      const b = fighters.find((f) => f.id === right.value);
      if (a === b) {
        byId('sparring-note').textContent = '请选择两名不同的侠客。';
        return;
      }
      byId('sparring').close();
      if (!this.isSparring(this.index)) {
        this.returnMatch = { index: this.index, elapsed: this.elapsed, replay: this.replay };
      }
      const sparIndex = this.baseMatches;
      this.matches[sparIndex] = {
        ...duel(a, b, seededRandom((Date.now() + ++this.session) >>> 0)),
        round: undefined,
        slot: 0,
      };
      this.loadMatch(sparIndex, true);
      this.start();
      byId('arena-section').scrollIntoView({ block: 'start' });
    });
  }

  returnToTournament() {
    const saved = this.returnMatch;
    this.returnMatch = null;
    if (saved) {
      this.loadMatch(saved.index, saved.replay);
      if (saved.elapsed > 0) this.seek(Math.round(saved.elapsed * sampleRate));
    } else {
      this.loadMatch(0);
    }
  }

  async _exportReplay() {
    const match = this.matches[this.index];
    if (!match) return;
    const mode = replayLabel(match);
    const isFinal = match === this.matches[this.baseMatches - 1];
    const generation = ++this.exportGeneration;
    if (this.savedReplayUrl) URL.revokeObjectURL(this.savedReplayUrl);
    this.savedReplayUrl = undefined;
    const save = byId('save-replay');
    save.hidden = true;
    byId('export-mp4').disabled = true;
    byId('cancel-export').hidden = false;
    byId('export-status').textContent = `正在导出 ${mode}`;
    try {
      const blob = await encodeReplay(match, {
        isFinal,
        backdrop: this.backdrop,
        onProgress: (count, total) => {
          byId('export-status').textContent = `正在导出 ${mode} · ${Math.floor((count * 100) / total)}%`;
        },
        cancelled: () => this.exportGeneration !== generation,
      });
      if (this.exportGeneration !== generation) {
        byId('export-status').textContent = '已取消导出。';
        return;
      }
      this.savedReplayUrl = URL.createObjectURL(blob);
      save.href = this.savedReplayUrl;
      save.download = `白砚山·${mode}·${match.left.name}对${match.right.name}.mp4`;
      save.hidden = false;
      byId('export-status').textContent = `${mode} · MP4 已生成，可保存`;
    } catch (error) {
      byId('export-status').textContent = this.exportGeneration !== generation ? '已取消导出。' : error.message;
    } finally {
      byId('export-mp4').disabled = false;
      byId('cancel-export').hidden = true;
    }
  }
}
