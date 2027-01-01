// 赛季侧栏：积分榜、联赛赛程、淘汰赛树与盟主。
// 这里只负责读状态和组装 DOM，所有状态都留在 app 实例上。
import { fighters } from '../data/fighters.js';
import { playoffRoundNames } from '../core/config.js';
import { byId } from './dom.js';

export function currentDay(app) {
  if (!app.matches || !app.baseMatches) return 1;
  if (app.revealedCount >= app.baseMatches) return 11;
  return app.matches[app.revealedCount].day || 1;
}

export function dayLabel(day) {
  if (day <= 8) return `第${day}天`;
  if (day === 9) return '第9天 · 八强战';
  if (day === 10) return '第10天 · 四强战';
  return '第11天 · 季军赛→决赛';
}

export function revealedStandings(app) {
  if (!app.seasonData) return [];
  const roster = fighters.filter((f) => !f.dummy);
  const table = new Map(roster.map((f, i) => [f.id, { fighter: f, order: i, played: 0, w: 0, d: 0, l: 0, points: 0 }]));
  for (const game of app.seasonData.leagueGames) {
    if (game.matchIndex >= app.revealedCount) break;
    const home = table.get(game.home.id), away = table.get(game.away.id);
    home.played++; away.played++;
    if (game.draw) {
      home.d++; away.d++; home.points++; away.points++;
    } else if (game.winner.id === game.left.id) {
      home.w++; home.points += 3; away.l++;
    } else {
      away.w++; away.points += 3; home.l++;
    }
  }
  return [...table.values()].sort((x, y) => y.points - x.points || y.w - x.w || y.d - x.d || x.order - y.order);
}

export function seriesState(app, series) {
  let revealedGames = 0, winsL = 0, winsR = 0;
  for (let g = 0; g < series.games.length; g++) {
    if (series.gameIndices[g] >= app.revealedCount) break;
    revealedGames++;
    const game = series.games[g];
    if (!game.draw) {
      if (game.winner.id === series.left.id) winsL++;
      else winsR++;
    }
  }
  const complete = revealedGames >= series.games.length;
  return {
    revealedGames, winsL, winsR, complete,
    winner: complete ? series.winner : null,
    loser: complete ? series.loser : null,
  };
}

export function seriesParticipantsKnown(app, series) {
  if (!app.seasonData) return false;
  if (series.round === 0) return app.revealedCount >= app.seasonData.leagueGames.length;
  if (series.round === 1) {
    const qf = app.seasonData.series.filter((s) => s.round === 0).sort((a, b) => a.slot - b.slot);
    const slots = series.slot === 0 ? [0, 1] : [2, 3];
    return slots.every((i) => qf[i] && seriesState(app, qf[i]).complete);
  }
  if (series.round === 2 || series.round === 3) {
    const sf = app.seasonData.series.filter((s) => s.round === 1);
    return sf.length === 2 && sf.every((s) => seriesState(app, s).complete);
  }
  return false;
}

export function jumpToDay(app, day) {
  if (!app.seasonData) return;
  day = Math.max(1, Math.min(11, day));
  const cur = currentDay(app);
  if (day > cur) {
    const target = app.matches.findIndex((m, i) => i < app.baseMatches && m.day >= day);
    app.revealedCount = target === -1 ? app.baseMatches : target;
    app.completed = app.revealedCount;
    app.viewDay = day;
    if (app.revealedCount < app.baseMatches) {
      app.loadMatch(app.revealedCount);
      app.start();
    } else {
      renderBracket(app);
    }
  } else {
    app.viewDay = day;
    renderBracket(app);
  }
}

function setHTML(id, html) {
  const host = byId(id);
  if (host) host.innerHTML = html;
}

export function renderBracket(app) {
  if (!app.seasonData) return;
  const curDay = currentDay(app);
  byId('match-count').textContent = app.revealedCount >= app.baseMatches ? '赛季结束' : `第 ${curDay} 天`;

  // 日期导航。
  const nav = byId('season-nav');
  if (nav) {
    nav.replaceChildren();
    const label = document.createElement('label');
    label.append(document.createTextNode('跳到 '));
    const select = document.createElement('select');
    select.setAttribute('aria-label', '跳到指定日期');
    for (let d = 1; d <= 11; d++) {
      const option = document.createElement('option');
      option.value = String(d);
      option.textContent = dayLabel(d);
      select.append(option);
    }
    select.value = String(app.viewDay);
    select.addEventListener('change', () => jumpToDay(app, Number(select.value)));
    label.append(select);
    nav.append(label);

    const now = document.createElement('span');
    now.className = 'day-current';
    now.textContent = `当前：${dayLabel(curDay)}`;
    nav.append(now);

    if (curDay < 9) {
      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'secondary';
      skipBtn.id = 'skip-to-playoffs';
      skipBtn.textContent = '直接跳到淘汰赛';
      skipBtn.addEventListener('click', () => jumpToDay(app, 9));
      nav.append(skipBtn);
    }
    if (app.revealedCount < app.baseMatches) {
      const currentBtn = document.createElement('button');
      currentBtn.type = 'button';
      currentBtn.className = 'secondary';
      currentBtn.textContent = '回到当前比赛';
      currentBtn.addEventListener('click', () => { app.loadMatch(app.revealedCount); app.start(); });
      nav.append(currentBtn);
    }
  }

  // 积分榜。
  const standingsHost = byId('standings');
  if (standingsHost) {
    const rows = revealedStandings(app).map((row, rank) => {
      const f = row.fighter;
      return `<tr class="${rank < 8 ? 'qualified' : ''}"><td class="rank">${rank + 1}</td><td>${f.name}</td><td>${row.played}</td><td>${row.w}</td><td>${row.d}</td><td>${row.l}</td><td class="pts">${row.points}</td></tr>`;
    }).join('');
    const note = app.revealedCount >= app.seasonData.leagueGames.length
      ? '联赛结束；前 8 名晋级，八强对阵已抽签。'
      : `已完成 ${app.revealedCount} 场；前 8 名晋级，八强对阵在联赛结束后抽签。`;
    standingsHost.innerHTML = `<div class="standings-wrap"><div class="standings-title"><span>联赛积分榜</span><span>胜 3 · 平 1 · 负 0</span></div><table class="standings-table"><thead><tr><th>#</th><th>侠客</th><th>场</th><th>胜</th><th>平</th><th>负</th><th>积分</th></tr></thead><tbody>${rows}</tbody></table><div class="standings-note">${note}</div></div>`;
  }

  // 赛程与淘汰赛。
  const bracket = byId('bracket');
  bracket.replaceChildren();
  if (app.viewDay <= 8) {
    const schedule = document.createElement('div');
    schedule.className = 'league-schedule';
    const head = document.createElement('div');
    head.className = 'section-mini';
    const label = document.createElement('span');
    label.textContent = `${dayLabel(app.viewDay)} · 联赛赛程`;
    const progress = document.createElement('span');
    progress.textContent = `${app.seasonData.leagueGames.filter((g) => g.day === app.viewDay && g.matchIndex < app.revealedCount).length} / 14`;
    head.append(label, progress);
    schedule.append(head);
    for (const game of app.seasonData.leagueGames) {
      if (game.day !== app.viewDay) continue;
      const mi = game.matchIndex;
      const revealed = mi < app.revealedCount;
      const isCurrent = mi === app.revealedCount;
      const allowed = revealed || isCurrent;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'match-row' + (mi === app.index ? ' active' : '') + (!allowed ? ' locked' : '');
      if (mi === app.index) b.setAttribute('aria-current', 'true');
      b.disabled = !allowed;
      const styleFor = (f) => revealed ? (game.draw ? '' : (game.winner === f ? 'won' : 'lost')) : '';
      b.innerHTML = `<span class="num">${String(game.slot + 1).padStart(2, '0')}</span><span class="${styleFor(game.left)}">${game.home.name}（主）</span><span>·</span><span class="${styleFor(game.right)}">${game.away.name}</span>`;
      b.setAttribute('aria-label', `${dayLabel(app.viewDay)}联赛第${game.slot + 1}场，${game.left.name}对${game.right.name}${revealed ? '，已结束' : ''}`);
      if (allowed) b.addEventListener('click', () => { app.loadMatch(mi, revealed); app.start(); });
      schedule.append(b);
    }
    bracket.append(schedule);
  }
  const leagueComplete = app.revealedCount >= app.seasonData.leagueGames.length;
  if (!leagueComplete) {
    const placeholder = document.createElement('div');
    placeholder.className = 'league-schedule';
    placeholder.innerHTML = '<div class="section-mini"><span>淘汰赛</span><span>联赛结束后抽签</span></div>';
    bracket.append(placeholder);
  } else {
    for (let round = 0; round < playoffRoundNames.length; round++) {
      const group = document.createElement('div');
      group.className = 'group';
      const title = document.createElement('h3');
      title.textContent = `${playoffRoundNames[round]} · BO${round === 3 ? 5 : 3}${round === 0 ? ' · 抽签' : ''} · 无时限`;
      group.append(title);
      for (const series of app.seasonData.series.filter((s) => s.round === round)) {
        const known = seriesParticipantsKnown(app, series);
        const state = seriesState(app, series);
        const box = document.createElement('div');
        box.className = 'series-box';
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'match-row series-row';
        const first = series.gameIndices[0];
        const canOpen = known && first <= app.revealedCount;
        if (!canOpen) row.disabled = true;
        const styleFor = (f) => known && state.complete ? (series.winner === f ? 'won' : 'lost') : '';
        const names = known ? [series.left.name, series.right.name] : ['待定', '待定'];
        const score = known ? `${state.winsL}:${state.winsR}` : '—';
        row.innerHTML = `<span class="num">${String(series.slot + 1).padStart(2, '0')}</span><span class="${styleFor(series.left)}">${names[0]}</span><span class="score">${score}</span><span class="${styleFor(series.right)}">${names[1]}</span>`;
        row.setAttribute('aria-label', known
          ? `${series.name}第${series.slot + 1}场，${names[0]} ${state.winsL} 比 ${state.winsR} ${names[1]}，BO${series.winsNeeded * 2 - 1}${state.complete ? '，已结束' : ''}`
          : `${series.name}第${series.slot + 1}场，对阵待定`);
        if (canOpen) row.addEventListener('click', () => { app.loadMatch(first, first < app.revealedCount); app.start(); });
        box.append(row);
        if (known) {
          const chips = document.createElement('div');
          chips.className = 'series-games';
          for (let g = 0; g < state.revealedGames; g++) {
            const gi = series.gameIndices[g];
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'game-chip' + (series.games[g].draw ? ' draw' : '') + (gi === app.index ? ' active' : '');
            chip.textContent = series.games[g].draw ? `${g + 1}平` : `${g + 1}`;
            chip.title = `${series.name} 第${g + 1}局${series.games[g].draw ? ' · 平局' : series.games[g].winner ? ' · ' + series.games[g].winner.name + '胜' : ''}`;
            chip.setAttribute('aria-label', chip.title);
            chip.addEventListener('click', () => { app.loadMatch(gi, true); app.start(); });
            chips.append(chip);
          }
          if (!state.complete) {
            const nextIndex = series.gameIndices[state.revealedGames];
            if (nextIndex === app.revealedCount) {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = 'game-chip upcoming' + (app.index === app.revealedCount ? ' active' : '');
              chip.textContent = `${state.revealedGames + 1}局`;
              chip.title = `${series.name} 第${state.revealedGames + 1}局 · 待战`;
              chip.setAttribute('aria-label', chip.title);
              chip.addEventListener('click', () => { app.loadMatch(nextIndex); app.start(); });
              chips.append(chip);
            }
          }
          if (chips.childNodes.length) box.append(chips);
        }
        group.append(box);
      }
      bracket.append(group);
    }
  }

  // 盟主与决赛入口。
  const box = byId('champion');
  const finalSeries = app.seasonData.series.find((s) => s.round === 3);
  if (finalSeries) {
    const finalState = seriesState(app, finalSeries);
    if (finalState.complete) {
      const winner = finalState.winner;
      box.innerHTML = `<span>武林盟主</span><strong>${winner.name}</strong><p>${winner.school} · ${winner.alias}</p><button id="watch-final" type="button" class="secondary">查看决赛</button>`;
      byId('watch-final').addEventListener('click', () => { app.loadMatch(finalSeries.gameIndices[0], true); app.start(); });
    } else {
      box.innerHTML = '<span>武林盟主尚未决出</span>';
    }
  } else {
    box.innerHTML = '<span>赛季尚未生成</span>';
  }
  if (app.isSparring(app.index)) {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'secondary';
    back.textContent = '回到赛季';
    back.addEventListener('click', () => app.returnToTournament());
    box.append(back);
  }
}
