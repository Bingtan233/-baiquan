// 规则回归测试：把改造后的纯模拟模块与原始站点内嵌的战斗脚本逐场对比。
// 运行：npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { fighters } from '../src/js/data/fighters.js';
import { duel } from '../src/js/core/duel.js';
import { buildSeason } from '../src/js/core/season.js';
import { seededRandom } from '../src/js/core/rng.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const originalHTML = path.join(root, 'reference', 'original-site', 'index.html');
if (!fs.existsSync(originalHTML)) {
  throw new Error('缺少 reference/original-site/index.html；请保留原始站快照以便进行规则对照。');
}
const html = fs.readFileSync(originalHTML, 'utf8');
const start = html.indexOf('const fighters = ');
const end = html.indexOf('function paintFighter');
if (start < 0 || end < 0) throw new Error('原始站点结构变化，无法提取战斗模拟段');
const originalCode = `${html.slice(start, end)}\n;globalThis.__original = { fighters, duel, buildSeason, seededRandom };`;

const sandbox = { console, Math, Date };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(originalCode, sandbox);
const original = sandbox.__original;

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('白砚斗法录 · 规则回归');

check('侠客数据数量与核心属性一致', () => {
  assert.equal(fighters.length, original.fighters.length);
  const shape = (list) => list.map((f) => ({
    id: f.id, name: f.name, hp: f.hp, atk: f.atk, speed: f.speed,
    skills: f.skills.map((s) => ({ name: s.name, cost: s.cost, type: s.type })),
  }));
  assert.equal(JSON.stringify(shape(fighters)), JSON.stringify(shape(original.fighters)));
});

check('可复现随机数逐项一致', () => {
  for (const seed of [0, 1, 42, 20261231, 0xdeadbeef]) {
    const a = seededRandom(seed), b = original.seededRandom(seed);
    for (let i = 0; i < 32; i++) assert.equal(a(), b());
  }
});

const pairIds = [
  ['rain', 'sky'],
  ['heart', 'pear'],
  ['king', 'wine'],
  ['fate', 'gate'],
  ['sky', 'gate'],
  ['wine', 'dummy'],
  ['rain', 'heart'],
];
const byId = Object.fromEntries(fighters.map((f) => [f.id, f]));
const origById = Object.fromEntries(original.fighters.map((f) => [f.id, f]));
for (const [leftId, rightId] of pairIds) {
  for (const seed of [1, 12345, 20261231]) {
    check(`${leftId} vs ${rightId} @ seed ${seed} 全帧一致`, () => {
      const opts = { timeLimit: 90, drawOnTimeout: true };
      const a = duel(byId[leftId], byId[rightId], seededRandom(seed), opts);
      const b = original.duel(origById[leftId], origById[rightId], original.seededRandom(seed), opts);
      assert.equal(JSON.stringify(a), JSON.stringify(b));
    });
  }
}

for (const [seed, shuffled] of [[20261231, false], [7, true], [996, true]]) {
  check(`赛季 seed=${seed} shuffled=${shuffled} 一致`, () => {
    const normalize = (season) => season.matches.map((m) => ({
      seed: m.seed, kind: m.kind, round: m.round, slot: m.slot, day: m.day,
      winner: m.winner?.id ?? null, draw: m.draw, duration: m.duration,
      left: m.left.id, right: m.right.id, title: m.title,
    }));
    const a = normalize(buildSeason(seed, shuffled));
    const b = normalize(original.buildSeason(seed, shuffled));
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(a.filter((m) => m.kind === 'league').length, 112);
    assert.equal(a.filter((m) => m.kind === 'playoff').length >= 16, true);
  });
}

check('赛制与字段基础约束', () => {
  const season = buildSeason(20261231, false);
  assert.equal(season.leagueGames.length, 112);
  assert.equal(season.series.length, 8);
  assert.deepEqual(season.series.map((s) => s.round), [0, 0, 0, 0, 1, 1, 2, 3]);
  assert.equal(new Set(season.leagueGames.map((g) => `${g.home.id}|${g.away.id}`)).size, 56);
  for (const series of season.series) assert.ok(series.gameIndices.length >= 1);
});

console.log(`\n通过 ${passed} 项规则对照测试。`);
