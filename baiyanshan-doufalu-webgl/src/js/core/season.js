import { LEAGUE_TIME_LIMIT, playoffRoundNames } from './config.js';
import { fighters } from '../data/fighters.js';
import { duel } from './duel.js';
import { seededRandom, mixSeed } from './rng.js';

export function roundRobinRounds(teams) {
  const list = [...teams];
  if (list.length % 2) list.push(null);
  const n = list.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const x = list[i], y = list[n - 1 - i];
      if (x && y) pairs.push(r % 2 === 0 ? [x, y] : [y, x]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

export function simulateLight(left, right, seed, options) {
  const result = duel(left, right, seededRandom(seed), {...options, light: true});
  return {winner: result.winner, draw: Boolean(result.draw), duration: result.duration};
}

export function buildSeason(seed, shuffled = false) {
  const roster = fighters.filter(fighter => !fighter.dummy);
  const order = [...roster];
  if (shuffled) {
    const random = seededRandom(mixSeed(seed, 17));
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  const rounds = roundRobinRounds(order);
  const table = new Map(roster.map((fighter, i) => [fighter.id, {fighter, order: i, played: 0, w: 0, d: 0, l: 0, points: 0}]));
  const games = [];
  let salt = 0;
  const recordLeague = game => {
    const home = table.get(game.home.id), away = table.get(game.away.id);
    home.played++; away.played++;
    if (game.draw) {
      home.d++; away.d++; home.points++; away.points++;
    } else if (game.winner.id === game.left.id) {
      home.w++; home.points += 3; away.l++;
    } else {
      away.w++; away.points += 3; home.l++;
    }
  };
  for (let leg = 0; leg < 2; leg++) {
    for (let half = 0; half < 2; half++) {
      for (let r = 0; r < rounds.length; r++) {
        rounds[r].forEach((pair, slot) => {
          const home = half === 0 ? pair[0] : pair[1];
          const away = half === 0 ? pair[1] : pair[0];
          const block = leg * 2 + half;
          const gameSeed = mixSeed(seed, ++salt + block * 1000);
          const result = simulateLight(home, away, gameSeed, {timeLimit: LEAGUE_TIME_LIMIT, drawOnTimeout: true});
          const roundIndex = block * rounds.length + r;
          const game = {
            kind: 'league', phase: 'league', round: roundIndex, slot, day: Math.floor(games.length / 14) + 1,
            home, away, left: home, right: away, seed: gameSeed,
            winner: result.winner, draw: result.draw, duration: result.duration,
            matchIndex: games.length,
            title: `联赛 第${roundIndex + 1}轮 · ${home.name}（主） vs ${away.name}`,
            subtitle: `${home.name}（主） vs ${away.name}`,
          };
          games.push(game);
          recordLeague(game);
        });
      }
    }
  }
  const leagueGames = games.slice();
  const standings = [...table.values()].sort((x, y) => y.points - x.points || y.w - x.w || y.d - x.d || x.order - y.order);
  const qualifiers = standings.slice(0, 8).map(row => row.fighter);
  const series = [];
  let seriesSalt = 50000;
  const makeSeries = (left, right, winsNeeded, round, slot) => {
    const seriesGames = [];
    let winsL = 0, winsR = 0, gameNo = 0;
    while (winsL < winsNeeded && winsR < winsNeeded && gameNo < 40) {
      gameNo++;
      const gameSeed = mixSeed(seed, ++seriesSalt);
      const result = simulateLight(left, right, gameSeed, {timeLimit: Infinity, drawOnTimeout: false});
      seriesGames.push({left, right, seed: gameSeed, winner: result.winner, draw: result.draw, duration: result.duration, gameNo, winsLBefore: winsL, winsRBefore: winsR});
      if (!result.draw) {
        if (result.winner.id === left.id) winsL++;
        else winsR++;
      }
    }
    const winner = winsL >= winsNeeded ? left : right;
    const item = {
      round, name: playoffRoundNames[round], slot, left, right, winsNeeded, games: seriesGames,
      winsL, winsR, winner, loser: winner.id === left.id ? right : left, gameIndices: [],
    };
    series.push(item);
    return item;
  };
  if (qualifiers.length >= 8) {
    const drawOrder = [...qualifiers];
    const drawRandom = seededRandom(mixSeed(seed, 9001));
    for (let i = drawOrder.length - 1; i > 0; i--) {
      const j = Math.floor(drawRandom() * (i + 1));
      [drawOrder[i], drawOrder[j]] = [drawOrder[j], drawOrder[i]];
    }
    const qf = [];
    for (let i = 0, slot = 0; i + 1 < drawOrder.length && slot < 4; i += 2, slot++) {
      qf.push(makeSeries(drawOrder[i], drawOrder[i + 1], 2, 0, slot));
    }
    const sf = [
      makeSeries(qf[0].winner, qf[1].winner, 2, 1, 0),
      makeSeries(qf[2].winner, qf[3].winner, 2, 1, 1),
    ];
    makeSeries(sf[0].loser, sf[1].loser, 2, 2, 0);
    makeSeries(sf[0].winner, sf[1].winner, 3, 3, 0);
  }
  for (const item of series) {
    for (const game of item.games) {
      const index = games.length;
      item.gameIndices.push(index);
      games.push({
        kind: 'playoff', phase: 'playoff', round: item.round, slot: item.slot, gameNo: game.gameNo, series: item,
        day: item.round === 0 ? 9 : item.round === 1 ? 10 : 11,
        left: game.left, right: game.right, seed: game.seed, winner: game.winner, draw: game.draw, duration: game.duration,
        title: `${item.name} · BO${item.winsNeeded * 2 - 1} 第${game.gameNo}局`,
        subtitle: `${item.left.name} vs ${item.right.name}`,
        seriesWinsL: game.winsLBefore, seriesWinsR: game.winsRBefore,
      });
    }
  }
  return {matches: games, leagueGames, standings, series};
}
