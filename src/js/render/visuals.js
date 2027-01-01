// 视觉设定：每个侠客的灵魂色、法器类型、灵珠印章与招式粒子。
// 只放"看起来怎样"的配置，不涉及战斗规则。
// 灵珠的视觉半径略大于碰撞半径：先让观众看清角色，再谈碰撞。
export const ORB_VISUAL_SCALE = 1.15;
export const LOOK_ID = {
  hat: 1,
  crown: 2,
  bun: 3,
  ribbon: 4,
  beard: 5,
  veil: 6,
  flower: 7,
  dummy: 8,
  hood: 9,
};

export const WEAPON_ID = {
  sword: 0,
  saber: 1,
  great: 2,
  fan: 3,
  staff: 4,
};

export const ORB_STYLES = {
  rain:  { deep: '#071f2a', aura: '#a8f7ff', trail: '#8feff8', sigil: '雨', motif: 'rain',  note: '听雨剑' },
  fate:  { deep: '#2c1017', aura: '#ffb5a2', trail: '#ff8f78', sigil: '缘', motif: 'ember', note: '断缘刀' },
  king:  { deep: '#2b1b0e', aura: '#ffe2a3', trail: '#ffd27d', sigil: '冠', motif: 'crown', note: '落旒重剑' },
  sky:   { deep: '#120e2c', aura: '#ddceff', trail: '#c4aeff', sigil: '云', motif: 'wind',  note: '紫云扇' },
  gate:  { deep: '#28140f', aura: '#ffc99b', trail: '#f2af80', sigil: '门', motif: 'gate',  note: '照门刀' },
  heart: { deep: '#2c0d1c', aura: '#ffc2dc', trail: '#ff9dcb', sigil: '心', motif: 'petal', note: '问心扇' },
  pear:  { deep: '#2b111c', aura: '#ffe3e8', trail: '#ffd1da', sigil: '梨', motif: 'bloom', note: '梨花剑' },
  wine:  { deep: '#0f1f10', aura: '#c9f8b8', trail: '#b8e9a2', sigil: '酒', motif: 'leaf',  note: '葫芦杖' },
  dummy: { deep: '#2a1b0d', aura: '#ffe0af', trail: '#efbf79', sigil: '木', motif: 'none',  note: '木人桩' },
};

export function orbStyle(fighter) {
  const base = ORB_STYLES[fighter.id] || ORB_STYLES.rain;
  return {
    ...base,
    id: fighter.id,
    color: fighter.color,
    robe: fighter.robe,
    hair: fighter.hair,
    look: fighter.look,
    weapon: fighter.weapon,
    lookId: LOOK_ID[fighter.look] ?? 0,
    weaponId: WEAPON_ID[fighter.weapon] ?? 0,
    dummy: Boolean(fighter.dummy),
  };
}

// #rrggbb → 0..1 sRGB 分量；WebGL 里再转线性光。
export function rgb01(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function linearRGB(hex) {
  return rgb01(hex).map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
}

export function rgba(hex, alpha) {
  const [r, g, b] = rgb01(hex).map((v) => Math.round(v * 255));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function cssMix(hexA, hexB, t) {
  const a = rgb01(hexA), b = rgb01(hexB);
  const v = a.map((c, i) => Math.round((c + (b[i] - c) * t) * 255));
  return `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export const UI = {
  ink: '#0c1210',
  jade: '#0e1e19',
  gold: '#e3b47d',
  cream: '#fff1d6',
  red: '#b7604a',
};
