// 資料層：資料保存在雲端（Firestore），手機和電腦共用。
// 畫面使用記憶體中的 state；所有改變資料的函式都會在最後呼叫 save()，
// save() 會找出有變動的文件，只把那些寫到雲端。

const LEGACY_KEY = 'mainichi-stamp.v1'; // 舊版（只存在本機）的資料
const CURRENT_USER_KEY = 'mainichi-stamp.currentUser'; // 各裝置自己記住目前選的使用者
const COLS = ['users', 'exercises', 'records', 'badgeTypes', 'badgeAwards', 'settlements', 'prices'];
let state = null;
export let saveOk = true;

// ---------- 小工具 ----------
// ID 以時間開頭，依建立順序排列
let lastT = 0;
export const uid = () => {
  let t = Date.now();
  if (t <= lastT) t = lastT + 1;
  lastT = t;
  return t.toString(36) + Math.random().toString(36).slice(2, 8);
};
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const thisMonth = () => today().slice(0, 7);
export const monthOf = (date) => date.slice(0, 7);
export const dateOf = (month, day) => `${month}-${pad(day)}`;
export const parseDate = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  return ymd(new Date(y, m - 1 + n, 1)).slice(0, 7);
}
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${y}年${m}月`;
}
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

// 4 位數 PIN 的雜湊（避免直接以明碼保存）
export function hashPin(pin) {
  let h = 0x811c9dc5;
  for (const c of 'mainichi-stamp:' + pin) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

// ---------- 雲端同步 ----------
let cloud = null;
let familyId = null;
let unsub = null;
let raw = {};
let loaded = new Set();
let synced = new Map(); // 雲端上（或已送出）的每份文件內容，用來找出變動
let rebuildTimer = null;
let ready = false;
let onErrorCb = () => {};

// 物件鍵依字母排序後轉成字串，讓比較結果不受鍵的順序影響
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}
const clean = (v) => JSON.parse(JSON.stringify(v));

function toDocs(s) {
  const docs = new Map();
  docs.set('family', { version: s.version || 1, settings: s.settings });
  ['users', 'exercises', 'records', 'badgeTypes', 'badgeAwards', 'settlements'].forEach((col) =>
    s[col].forEach((x) => docs.set(`${col}/${x.id}`, x))
  );
  Object.entries(s.prices).forEach(([childId, prices]) => docs.set(`prices/${childId}`, { childId, prices }));
  return docs;
}
const toJsonMap = (docs) => new Map([...docs].map(([k, v]) => [k, stable(v)]));

function stateFromRaw() {
  const r = structuredClone(raw);
  let currentUserId = null;
  try {
    currentUserId = localStorage.getItem(CURRENT_USER_KEY);
  } catch (e) {}
  return {
    version: r.family.version || 1,
    settings: r.family.settings,
    users: r.users,
    exercises: r.exercises,
    records: r.records,
    badgeTypes: r.badgeTypes,
    badgeAwards: r.badgeAwards,
    settlements: r.settlements,
    prices: Object.fromEntries(r.prices.map((p) => [p.childId, p.prices || {}])),
    currentUserId,
  };
}

// 雲端につなぐ。データが届くたびに onChange({ first }) を呼ぶ
export function connect(c, id, onChange, onError) {
  disconnect();
  cloud = c;
  familyId = id;
  onErrorCb = onError || (() => {});
  const schedule = () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuild, ready ? 120 : 0);
  };
  const rebuild = () => {
    if (loaded.size < COLS.length + 1) return;
    const first = !ready;
    ready = true;
    if (!raw.family) {
      state = null;
      synced = new Map();
      onChange({ first });
      return;
    }
    const next = stateFromRaw();
    const nextSynced = toJsonMap(toDocs(next));
    const same = nextSynced.size === synced.size && [...nextSynced].every(([k, v]) => synced.get(k) === v);
    if (!first && state && same) return; // 自分の書き込みが戻ってきただけ
    state = next;
    synced = nextSynced;
    onChange({ first });
  };
  unsub = c.listen(id, COLS, {
    onFamily: (data, fromCache) => {
      if (!data && fromCache) return; // オフラインで まだ雲端を確認できていない
      raw.family = data;
      loaded.add('family');
      schedule();
    },
    onCollection: (col, docs) => {
      raw[col] = docs;
      loaded.add(col);
      schedule();
    },
    onError: (e) => {
      console.error(e);
      onErrorCb(e);
    },
  });
}

export function disconnect() {
  if (unsub) unsub();
  clearTimeout(rebuildTimer);
  unsub = null;
  cloud = null;
  familyId = null;
  raw = {};
  loaded = new Set();
  synced = new Map();
  ready = false;
  state = null;
}

function save() {
  if (!cloud || !state) return;
  const cur = toDocs(state);
  const ops = [];
  for (const [k, v] of cur) {
    const j = stable(v);
    if (synced.get(k) === j) continue;
    synced.set(k, j);
    ops.push(k === 'family' ? { type: 'set', data: clean(v) } : { type: 'set', col: k.split('/')[0], id: v.id || v.childId, data: clean(v) });
  }
  for (const k of [...synced.keys()]) {
    if (cur.has(k)) continue;
    synced.delete(k);
    const [col, ...rest] = k.split('/');
    ops.push({ type: 'del', col, id: rest.join('/') });
  }
  if (!ops.length) return;
  saveOk = true;
  cloud.commit(familyId, ops).catch((e) => {
    console.error('保存できませんでした', e);
    saveOk = false;
    onErrorCb(e);
  });
}
export const S = () => state;

// 舊版（只存在這台裝置）的資料
export function hasLegacy() {
  try {
    return !!localStorage.getItem(LEGACY_KEY);
  } catch (e) {
    return false;
  }
}
export function migrateLegacy() {
  try {
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (!old || !old.users) return false;
    const { currentUserId, ...rest } = old;
    state = { ...rest, currentUserId };
    // 舊版的「每月結算」換成「期間結算」
    state.settlements.forEach((s) => {
      if (s.to || !s.month) return;
      s.from = dateOf(s.month, 1);
      s.to = dateOf(s.month, daysInMonth(s.month));
      s.badgeLines = [...(s.perfectBonus ? [{ name: '皆勤賞ボーナス', reward: s.perfectBonus, perfect: true }] : []), ...(s.badgeLines || [])];
      s.badgeTotal = (s.badgeTotal || 0) + (s.perfectBonus || 0);
      [...state.records, ...state.badgeAwards].forEach((x) => {
        if (x.userId === s.userId && monthOf(x.date) === s.month) x.settlementId = s.id;
      });
    });
    if (currentUserId) localStorage.setItem(CURRENT_USER_KEY, currentUserId);
    save();
    localStorage.setItem(LEGACY_KEY + '.migrated', localStorage.getItem(LEGACY_KEY));
    localStorage.removeItem(LEGACY_KEY);
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

const DEFAULT_EXERCISES = [
  { name: '初心者', category: 'strength', image: 'sprout' },
  { name: '上級者', category: 'strength', image: 'crown' },
  { name: '鬼の腹筋', category: 'strength', image: 'oni' },
  { name: 'おしり', category: 'strength', image: 'peach' },
  { name: 'おしり', category: 'stretch', image: 'peach-stretch' },
];
const DEFAULT_BADGES = [
  { system: 'perfect', name: '皆勤賞', image: 'perfect', reward: 0 },
  { name: 'がんばったで賞', image: 'effort', reward: 0 },
  { name: 'お手伝いマスター', image: 'helper', reward: 0 },
  { name: 'ナイスチャレンジ', image: 'challenge', reward: 0 },
];

export function initState({ parent, children, pin }) {
  const users = [
    { id: uid(), name: parent.name, avatar: parent.avatar, type: 'parent' },
    ...children.map((c) => ({ id: uid(), name: c.name, avatar: c.avatar, type: 'child' })),
  ];
  const exercises = DEFAULT_EXERCISES.map((e, i) => ({ id: uid(), ...e, dailyLimit: null, order: i, active: true }));
  const prices = {};
  users.filter((u) => u.type === 'child').forEach((u) => {
    prices[u.id] = Object.fromEntries(exercises.map((e) => [e.id, 0]));
  });
  state = {
    version: 1,
    users,
    exercises,
    prices,
    records: [],
    badgeTypes: DEFAULT_BADGES.map((b) => ({ id: uid(), ...b })),
    badgeAwards: [],
    settlements: [],
    settings: { pinHash: hashPin(pin), perfectBonus: 500, soundEnabled: true },
    currentUserId: null,
  };
  setCurrentUser((users[1] || users[0]).id);
  save();
}

// ---------- 查詢 ----------
export const user = (id) => state.users.find((u) => u.id === id);
export const children = () => state.users.filter((u) => u.type === 'child');
export const isChild = (id) => user(id)?.type === 'child';
export const currentUser = () => user(state.currentUserId) || state.users[0];
export const exercise = (id) => state.exercises.find((e) => e.id === id);
export const exercisesSorted = () => [...state.exercises].sort((a, b) => a.order - b.order);
export const activeExercises = () => exercisesSorted().filter((e) => e.active);
export const badgeType = (id) => state.badgeTypes.find((b) => b.id === id);
export const priceOf = (userId, exId) => state.prices[userId]?.[exId] ?? 0;
export const recordsOn = (userId, date) => state.records.filter((r) => r.userId === userId && r.date === date);
export const recordsIn = (userId, month) => state.records.filter((r) => r.userId === userId && monthOf(r.date) === month);
export const awardsIn = (userId, month) => state.badgeAwards.filter((a) => a.userId === userId && monthOf(a.date) === month);
export const awardsOf = (userId) =>
  state.badgeAwards.filter((a) => a.userId === userId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
export const settlementsOf = (userId) =>
  state.settlements.filter((s) => s.userId === userId).sort((a, b) => b.settledAt.localeCompare(a.settledAt));
// 上次結算日（這天以前的日期不能再補登；當天可以）
export const settledUntil = (userId) => settlementsOf(userId)[0]?.to || '';
export const unseenAwards = (userId) => state.badgeAwards.filter((a) => a.userId === userId && !a.seen);

export function isPerfect(userId, month) {
  const days = new Set(recordsIn(userId, month).map((r) => r.date));
  return days.size === daysInMonth(month);
}

// 本月連續天數與全勤進度（只對本月有意義）
export function streakInfo(userId, month) {
  const dates = new Set(recordsIn(userId, month).map((r) => r.date));
  const t = today();
  const d = parseDate(t);
  if (!dates.has(t)) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (monthOf(ymd(d)) === month && dates.has(ymd(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  let missed = false;
  for (let i = 1; i <= daysInMonth(month); i++) {
    const ds = dateOf(month, i);
    if (ds < t && !dates.has(ds)) missed = true;
  }
  return { streak, missed, remaining: daysInMonth(month) - dates.size, done: dates.size };
}

const awardName = (a) => (a.auto === 'perfect' ? '皆勤賞ボーナス' : badgeType(a.badgeTypeId)?.name || 'バッジ');

// 記錄與徽章 → 零用錢明細
function moneyBreakdown(userId, recs, awards) {
  const child = isChild(userId);
  const lineMap = new Map();
  recs.forEach((r) => {
    const key = r.exerciseId + '|' + r.price;
    if (!lineMap.has(key)) {
      const e = exercise(r.exerciseId);
      lineMap.set(key, { exerciseId: r.exerciseId, name: e ? e.name : '(削除済み)', category: e?.category || null, price: r.price, count: 0 });
    }
    lineMap.get(key).count++;
  });
  const order = (id) => exercise(id)?.order ?? 999;
  const lines = child
    ? [...lineMap.values()]
        .map((l) => ({ ...l, subtotal: l.price * l.count }))
        .sort((a, b) => order(a.exerciseId) - order(b.exerciseId) || b.price - a.price)
    : [];
  const badgeLines = child
    ? awards.filter((a) => a.reward > 0).map((a) => ({ name: awardName(a), reward: a.reward, perfect: a.auto === 'perfect' }))
    : [];
  const exerciseTotal = sum(lines, (l) => l.subtotal);
  const badgeTotal = sum(badgeLines, (b) => b.reward);
  return { lines, badgeLines, exerciseTotal, badgeTotal, total: exerciseTotal + badgeTotal };
}

// 某月的統計（月曆用）。金額含已結算的部分
export function monthSummary(userId, month) {
  const recs = recordsIn(userId, month);
  const counts = new Map();
  recs.forEach((r) => counts.set(r.exerciseId, (counts.get(r.exerciseId) || 0) + 1));
  const perExercise = exercisesSorted()
    .filter((e) => counts.has(e.id))
    .map((e) => ({ exercise: e, count: counts.get(e.id) }));
  const awards = awardsIn(userId, month);
  return {
    ...moneyBreakdown(userId, recs, awards),
    perExercise, count: recs.length,
    days: new Set(recs.map((r) => r.date)).size,
    perfect: isPerfect(userId, month),
    awards,
  };
}

// まだ結算していない記錄と徽章
function unsettledItems(userId) {
  return {
    recs: state.records.filter((r) => r.userId === userId && !r.settlementId),
    awards: state.badgeAwards.filter((a) => a.userId === userId && !a.settlementId),
  };
}
export function unsettledSummary(userId) {
  const { recs, awards } = unsettledItems(userId);
  const dates = [...recs, ...awards].map((x) => x.date).sort();
  return { ...moneyBreakdown(userId, recs, awards), from: dates[0] || null, to: today(), itemCount: recs.length + awards.length };
}

// ---------- 運動記錄 ----------
export function addRecord(userId, exerciseId, date) {
  const u = user(userId);
  const ex = exercise(exerciseId);
  if (!u || !ex) return { ok: false, reason: 'みつかりません' };
  if (date > today()) return { ok: false, reason: 'みらいの日には おせないよ' };
  if (date < settledUntil(userId)) return { ok: false, reason: 'けっさんした日より前には おせないよ' };
  if (ex.dailyLimit && recordsOn(userId, date).filter((r) => r.exerciseId === exerciseId).length >= ex.dailyLimit) {
    return { ok: false, reason: `「${ex.name}」は 1日${ex.dailyLimit}回までだよ` };
  }
  const record = {
    id: uid(), userId, exerciseId, date,
    price: u.type === 'child' ? priceOf(userId, exerciseId) : 0,
    createdAt: new Date().toISOString(), settlementId: null,
  };
  state.records.push(record);
  syncPerfect(userId, monthOf(date));
  save();
  return { ok: true, record };
}

export function removeRecord(id) {
  const r = state.records.find((x) => x.id === id);
  if (!r) return { ok: false, reason: 'みつかりません' };
  if (r.settlementId) return { ok: false, reason: 'けっさんずみの きろくは けせないよ' };
  state.records = state.records.filter((x) => x !== r);
  syncPerfect(r.userId, monthOf(r.date));
  save();
  return { ok: true };
}

// 全勤時自動頒發「皆勤賞」（附皆勤賞ボーナス）；記錄被刪掉而不再全勤時收回
function syncPerfect(userId, month) {
  const bt = state.badgeTypes.find((b) => b.system === 'perfect');
  if (!bt) return;
  const existing = state.badgeAwards.find((a) => a.userId === userId && a.auto === 'perfect' && a.month === month);
  if (existing?.settlementId) return;
  const perfect = isPerfect(userId, month);
  if (perfect && !existing) {
    state.badgeAwards.push({
      id: uid(), userId, badgeTypeId: bt.id, date: dateOf(month, daysInMonth(month)),
      reward: isChild(userId) ? state.settings.perfectBonus : 0,
      message: `${monthLabel(month)}は 毎日うんどうできたね！`, seen: false, auto: 'perfect', by: 'auto', month,
      createdAt: new Date().toISOString(), settlementId: null,
    });
  } else if (!perfect && existing) {
    state.badgeAwards = state.badgeAwards.filter((a) => a !== existing);
  }
}

// ---------- 結算（隨時可以，結算到今天） ----------
export const canSettle = (userId) => isChild(userId) && unsettledItems(userId).recs.length + unsettledItems(userId).awards.length > 0;

export function settle(userId, settledBy) {
  if (!canSettle(userId)) return { ok: false, reason: 'まだ けっさんするものが ないよ' };
  const { recs, awards } = unsettledItems(userId);
  const s = unsettledSummary(userId);
  const settlement = {
    id: uid(), userId, from: s.from, to: today(),
    lines: s.lines, exerciseTotal: s.exerciseTotal,
    badgeLines: s.badgeLines, badgeTotal: s.badgeTotal,
    total: s.total,
    settledAt: new Date().toISOString(), settledBy,
    paidAt: null,
  };
  state.settlements.push(settlement);
  recs.forEach((r) => (r.settlementId = settlement.id));
  awards.forEach((a) => (a.settlementId = settlement.id));
  save();
  return { ok: true, settlement };
}

export function markPaid(settlementId) {
  const s = state.settlements.find((x) => x.id === settlementId);
  if (!s) return;
  s.paidAt = new Date().toISOString();
  save();
}

// ---------- 徽章 ----------
// by: 'parent'（家長頒發）| 'self'（小孩自己點）
export function awardBadge(userId, badgeTypeId, date, message, by = 'parent') {
  const bt = badgeType(badgeTypeId);
  if (!bt || !user(userId)) return { ok: false, reason: 'えらんでください' };
  if (bt.system) return { ok: false, reason: 'このバッジは 自動で もらえるよ' };
  if (date > today()) return { ok: false, reason: 'みらいの日には わたせないよ' };
  if (date < settledUntil(userId)) return { ok: false, reason: 'けっさんした日より前には わたせないよ' };
  const award = {
    id: uid(), userId, badgeTypeId, date,
    reward: isChild(userId) ? bt.reward : 0,
    message: message || '', by, seen: by === 'self', createdAt: new Date().toISOString(), settlementId: null,
  };
  state.badgeAwards.push(award);
  save();
  return { ok: true, award };
}

export function removeAward(id) {
  const a = state.badgeAwards.find((x) => x.id === id);
  if (!a) return { ok: false };
  if (a.auto) return { ok: false, reason: '皆勤賞は とりけせません' };
  if (a.settlementId) return { ok: false, reason: 'けっさんずみの バッジは とりけせないよ' };
  state.badgeAwards = state.badgeAwards.filter((x) => x !== a);
  save();
  return { ok: true };
}


export function markSeen(ids) {
  state.badgeAwards.forEach((a) => ids.includes(a.id) && (a.seen = true));
  save();
}

export function saveBadgeType({ id, name, image, reward }) {
  if (id) Object.assign(badgeType(id), { name, image, reward });
  else state.badgeTypes.push({ id: uid(), name, image, reward });
  save();
}

export function deleteBadgeType(id) {
  const bt = badgeType(id);
  if (!bt || bt.system) return { ok: false, reason: 'このバッジは けせません' };
  if (state.badgeAwards.some((a) => a.badgeTypeId === id)) return { ok: false, reason: 'もう わたしたバッジなので けせません' };
  state.badgeTypes = state.badgeTypes.filter((b) => b.id !== id);
  save();
  return { ok: true };
}

// ---------- 運動項目 ----------
export function saveExercise({ id, name, category, image, dailyLimit, active }, prices) {
  let ex = id && exercise(id);
  if (ex) Object.assign(ex, { name, category, image, dailyLimit, active });
  else {
    ex = { id: uid(), name, category, image, dailyLimit, active, order: Math.max(-1, ...state.exercises.map((e) => e.order)) + 1 };
    state.exercises.push(ex);
  }
  children().forEach((c) => {
    state.prices[c.id] ||= {};
    state.prices[c.id][ex.id] = prices[c.id] ?? state.prices[c.id][ex.id] ?? 0;
  });
  save();
}

export function moveExercise(id, dir) {
  const list = exercisesSorted();
  const i = list.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i].order, list[j].order] = [list[j].order, list[i].order];
  save();
}

export function deleteExercise(id) {
  if (state.records.some((r) => r.exerciseId === id)) {
    return { ok: false, reason: '記録があるので けせません。「つかわない」にしてください' };
  }
  state.exercises = state.exercises.filter((e) => e.id !== id);
  Object.values(state.prices).forEach((p) => delete p[id]);
  save();
  return { ok: true };
}

// ---------- 使用者 ----------
export function saveUser({ id, name, avatar, type }) {
  const u = id && user(id);
  if (u) Object.assign(u, { name, avatar });
  else {
    const nu = { id: uid(), name, avatar, type };
    state.users.push(nu);
    if (type === 'child') state.prices[nu.id] = Object.fromEntries(state.exercises.map((e) => [e.id, 0]));
  }
  save();
}

export function deleteUser(id) {
  const u = user(id);
  if (!u) return { ok: false };
  if (u.type === 'parent' && state.users.filter((x) => x.type === 'parent').length <= 1) {
    return { ok: false, reason: 'おとなは 1人以上 必要です' };
  }
  state.users = state.users.filter((x) => x.id !== id);
  state.records = state.records.filter((r) => r.userId !== id);
  state.badgeAwards = state.badgeAwards.filter((a) => a.userId !== id);
  state.settlements = state.settlements.filter((s) => s.userId !== id);
  delete state.prices[id];
  if (state.currentUserId === id) state.currentUserId = state.users[0].id;
  save();
  return { ok: true };
}

export function setCurrentUser(id) {
  state.currentUserId = id;
  try {
    localStorage.setItem(CURRENT_USER_KEY, id);
  } catch (e) {}
}

// ---------- 設定 ----------
export const checkPin = (pin) => hashPin(pin) === state.settings.pinHash;
export function setPin(pin) {
  state.settings.pinHash = hashPin(pin);
  save();
}
export function setSetting(key, value) {
  state.settings[key] = value;
  save();
}
