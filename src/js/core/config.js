// 全局规则常量。与视觉层解耦，渲染、导出、测试都可以单独引用。
export const firstSeed = 20261231;
export const RAIN_DJ_AUDIO_SRC = '';
export const LEAGUE_TIME_LIMIT = 90;
export const WINE_BASIC_LAUNCH = 1700;
export const WINE_S1_LAUNCH = 5000;
export const WINE_STEP_MIN_QI = 6;
export const WINE_DASH_SPEED = 900;
export const MELEE_MIN_KNOCKBACK = 80;
export const WINE_PRE_FACE_COS = Math.cos(10 * Math.PI / 180);
export const WINE_POST_FACE_COS = Math.cos(20 * Math.PI / 180);
export const playoffRoundNames = ['八强战', '四强战', '季军赛', '决赛'];

export const field = { width: 520, height: 420, edge: 17, radius: 22 };
export const step = 1 / 120;
export const MAX_DURATION = 300;
export const sampleRate = 30;

export const weaponry = {
  rain:  { reach: 67, spin: 5.1, mult: 1.45, label: '青锋剑' },
  fate:  { reach: 64, spin: 4.7, mult: 1.45, label: '红穗刀' },
  king:  { reach: 76, spin: 3.7, mult: 1.75, label: '无旒重剑' },
  sky:   { reach: 60, spin: 6.4, mult: 1.55, label: '紫云扇' },
  gate:  { reach: 69, spin: 3.8, mult: 1.35, label: '桃木刀' },
  heart: { reach: 13, spin: 5.9, mult: 1.55, label: '问心扇' },
  pear:  { reach: 66, spin: 5.7, mult: 1.65, label: '梨花剑' },
  wine:  { reach: 82, spin: 3.4, mult: 1.33, label: '葫芦杖' },
  dummy: { reach: 0,  spin: 0,   mult: 1,    label: '木人桩' },
};

export const arts = {
  rain: { name: '雨爱', pace: 4.7, kind: 'pool', desc: '布下听潮阵，阵法本身不造成伤害；阵中自身持续回气、对手减速，站在阵中时强化自身。', extra: '雨爱 · 三层雨势可把阵法扩展至整个战场。' },
  fate: { name: '追缘刀', pace: 4.7, kind: 'hook', desc: '甩出追踪红绳刀，命中造成 11 点伤害并添 2 层旧痕；旧痕达到 2 层时把对手沿红绳直接拉到贴身处，拉拽时自身获得 80% 闪避，贴身后立刻用兵刃攻击对方一次造成伤害。', extra: '一线系尘 · 拉拽本身不造成伤害也不清空旧痕，有冷却。' },
  king: { name: '落旒斩', pace: 5.2, kind: 'cut', desc: '锁定一条斩线，0.5 秒后落下重斩：命中造成 19 点伤害，近端命中改为 24 点并震离对手。', extra: '崩山 · 被重斩近端命中会额外受伤，并被重击震离。' },
  sky: { name: '一念登天', pace: 5.6, kind: 'ray', desc: '放出追踪风线，最多命中 4 次（每次 8 或 6 点伤害），并使自身下次受击闪避率额外提高 25%。', extra: '踏隙 · 闪避后会放出一枚追踪风羽，有冷却。' },
  gate: { name: '故人叩关', pace: 4.9, kind: 'gate', desc: '立起桃木门：可弹回剑花、飞刀与风羽，并截住一段风线和水波；撞门者受伤弹开；随后放出一道反震波，若先挡下一击则反震提前并增强。', extra: '叩关 · 立门后放出一道反震波，若先挡下一击，反震会提前并增强。' },
  heart: { name: '折伞听心', pace: 5.1, kind: 'mine', desc: '纸伞追到对手前路，稍停再炸。伞阵会扣气势并拨转冲撞方向。', extra: '空谷回响 · 伞阵爆开后还会有一圈余波。' },
  pear: { name: '梨花吹雪', pace: 4.35, kind: 'shot', desc: '蓄势后同时发出三瓣能转弯的剑花，剑花可被桃木门反弹。', extra: '回枝 · 没命中的花瓣到了场边会回旋一次。' },
  wine: { name: '醉酒讹人', pace: 4.6, kind: 'mode', desc: '开场的护盾耗尽并首次被击伤后自动进入强化状态：普攻与一技能获得超高击退，一技能的击退足以把对手撞到墙上；自身有护盾时伤害进一步提高。', extra: '普通状态下，只有武器大致指向对手时才朝对手冲刺；进入「醉酒讹人」状态后改为沿当前武器朝向乱冲，且醉步问路耗气降为 3 点。' },
};

export const atlasMetrics = {
  rain:  { burst: 32.2, control: 0,   healing: 60.1 },
  fate:  { burst: 42.8, control: 4.5, healing: 0 },
  king:  { burst: 33.8, control: 2.4, healing: 0 },
  sky:   { burst: 38.1, control: 9.7, healing: 0 },
  gate:  { burst: 29.8, control: 7.1, healing: 0 },
  heart: { burst: 39.9, control: 5.1, healing: 0 },
  pear:  { burst: 39.4, control: 4.8, healing: 0 },
  wine:  { burst: 27.7, control: 0,   healing: 38.5 },
  dummy: { burst: 0,    control: 0,   healing: 0 },
};

export const atlasAxes = [
  { name: '气血', key: 'hp', limit: 200, unit: '点', desc: '开场气血上限' },
  { name: '劲力', key: 'atk', limit: 22, unit: '点', desc: '基础兵刃劲力' },
  { name: '身法', key: 'speed', limit: 18, unit: '点', desc: '基础身法' },
  { name: '爆发', key: 'burst', limit: 50, unit: '伤害', desc: '每场最高 1 秒伤害的平均值' },
  { name: '控场', key: 'control', limit: 10, unit: '次 / 20秒', desc: '范围招式、叠层、控场与挡招次数' },
  { name: '续航', key: 'healing', limit: 90, unit: '回血 / 20秒', desc: '实际恢复的气血' },
];
