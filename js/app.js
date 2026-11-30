import * as st from './store.js';
import { STAMPS, AVATARS, BADGES, imgOf } from './assets.js';

const $app = document.getElementById('app');
const $modal = document.getElementById('modal');
const $fx = document.getElementById('fx');

const PARENT_MINUTES = 10; // おとなモードの有効時間
// ?fakecloud をつけると、開発用の にせクラウド（この端末の中だけ）で動く
const cloud = await import(new URLSearchParams(location.search).has('fakecloud') ? './dev/cloud-fake.js' : './cloud.js');
const ui = {
  phase: 'loading', // loading | setup | login | ready | error
  signup: false,
  authBusy: false,
  authUser: null,
  tab: 'home',
  month: null,
  parentUntil: 0,
  modal: null,
  pinBuffer: '',
  pinThen: null,
  onb: { pname: '', pavatar: 'bear', children: [{ name: '', avatar: 'rabbit' }] },
};

// ---------- 小工具 ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yen = (n) => '¥' + Number(n || 0).toLocaleString('ja-JP');
const WD = '日月火水木金土';
const CAT = { strength: '筋トレ', stretch: 'ストレッチ' };
const stampImg = (ex) => imgOf(STAMPS, ex?.image);
const avatarImg = (u) => imgOf(AVATARS, u?.avatar);
const badgeImg = (bt) => imgOf(BADGES, bt?.image);
function dateLabel(date) {
  const d = st.parseDate(date);
  return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
}
const isoToDate = (iso) => st.ymd(new Date(iso));
const shortDate = (date) => {
  const d = st.parseDate(date);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const periodLabel = (from, to) => (!from || from === to ? shortDate(to) : `${shortDate(from)}〜${shortDate(to)}`);

const isParentMode = () => Date.now() < ui.parentUntil;
const extendParent = () => (ui.parentUntil = Date.now() + PARENT_MINUTES * 60000);
function requireParent(fn) {
  if (isParentMode()) {
    extendParent();
    fn();
  } else openPin(fn);
}
function adminGuard() {
  if (isParentMode()) {
    extendParent();
    return true;
  }
  toast('おとなモードが おわりました');
  ui.modal = null;
  ui.tab = 'home';
  refresh();
  return false;
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}
function wiggle(el) {
  if (!el) return;
  el.classList.remove('wiggle');
  void el.offsetWidth;
  el.classList.add('wiggle');
}

// ---------- 音（ファイル不要の WebAudio） ----------
let actx;
function sound(kind) {
  if (!st.S()?.settings.soundEnabled) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const notes =
      kind === 'stamp'
        ? [[523, 0, 0.09], [784, 0.07, 0.14]]
        : [[523, 0, 0.14], [659, 0.13, 0.14], [784, 0.26, 0.14], [1047, 0.39, 0.35]];
    notes.forEach(([f, t, d]) => {
      const o = actx.createOscillator();
      const g = actx.createGain();
      const t0 = actx.currentTime + t;
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(actx.destination);
      o.start(t0);
      o.stop(t0 + d + 0.05);
    });
  } catch (e) {
    /* 音が出せない環境では無視 */
  }
}

// ---------- 演出 ----------
function stampFx(ex, price) {
  const div = document.createElement('div');
  div.className = 'fx-stamp';
  div.innerHTML = `<img src="${stampImg(ex)}" alt="">${price > 0 ? `<b class="fx-yen">+${yen(price)}</b>` : ''}${'<i></i>'.repeat(8)}`;
  $fx.appendChild(div);
  setTimeout(() => div.remove(), 1200);
}
function confetti() {
  const colors = ['#FFB3C6', '#FFE066', '#A8E6CF', '#A8D8F0', '#FFB37A', '#C9B6F2'];
  for (let i = 0; i < 48; i++) {
    const p = document.createElement('span');
    p.className = 'confetti';
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.6 + 's';
    p.style.animationDuration = 1.8 + Math.random() * 1.2 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    $fx.appendChild(p);
    setTimeout(() => p.remove(), 3800);
  }
}

// ---------- 共通パーツ ----------
function avatarPicker(name, selected) {
  return `<div class="pick-row">${AVATARS.map(
    (a) => `<label class="pick"><input type="radio" name="${name}" value="${a.id}" ${a.id === selected ? 'checked' : ''}><img src="${a.file}" alt="${a.label}"></label>`
  ).join('')}</div>`;
}
const catChip = (c) => (c ? `<small class="cat ${c}">${CAT[c]}</small>` : '');

function breakdown(s) {
  const rows = s.lines
    .map(
      (l) => `<div class="bd"><span class="bd-name">${esc(l.name)}${catChip(l.category)}</span><span class="calc">${l.count}回 × ${yen(l.price)}</span><b>${yen(l.subtotal)}</b></div>`
    )
    .join('');
  const badges = (s.badgeLines || [])
    .map((b) => `<div class="bd bonus"><span class="bd-name">${b.perfect ? '🎉' : '🏅'} ${esc(b.name)}</span><span></span><b>${yen(b.reward)}</b></div>`)
    .join('');
  if (!rows && !badges) return '<p class="empty">まだ ありません</p>';
  return `<div class="breakdown">${rows}${badges}<div class="bd total"><span>ごうけい</span><span></span><b>${yen(s.total)}</b></div></div>`;
}

// 小孩可以取消自己點的徽章，家長模式可以取消任何徽章（皆勤賞和已結算的除外）
const canRemoveAward = (a) => !a.auto && !a.settlementId && (a.by === 'self' || isParentMode());

function awardItem(a) {
  const bt = st.badgeType(a.badgeTypeId);
  const removable = canRemoveAward(a);
  return `<div class="award">
    <img src="${badgeImg(bt)}" alt="">
    <div class="award-body">
      <div class="award-head"><b>${esc(bt?.name || 'バッジ')}</b>${a.reward > 0 ? `<span class="plus">+${yen(a.reward)}</span>` : ''}</div>
      <small>${dateLabel(a.date)}${a.by === 'self' ? '・じぶんで おしたよ' : ''}${a.settlementId ? '・けっさんずみ' : ''}</small>
      ${a.message ? `<p class="bubble">${esc(a.message)}</p>` : ''}
    </div>
    ${removable ? `<button class="x" data-action="award-remove" data-id="${a.id}" aria-label="とりけす">×</button>` : ''}
  </div>`;
}

// ---------- ヘッダー / タブ ----------
function viewHeader(u) {
  const users = st
    .S()
    .users.map(
      (x) => `<button class="av ${x.id === u.id ? 'on' : ''}" data-action="switch-user" data-id="${x.id}"><img src="${avatarImg(x)}" alt=""><span>${esc(x.name)}</span></button>`
    )
    .join('');
  return `<header class="top">
    <div class="users">${users}</div>
    ${navigator.onLine ? '' : '<span class="offline">オフライン</span>'}
    <button class="gear ${isParentMode() ? 'unlocked' : ''}" data-action="open-admin" aria-label="おとなメニュー">${isParentMode() ? '🔓' : '⚙️'}</button>
  </header>`;
}
const TABS = [
  ['home', '🏠', 'ホーム'],
  ['calendar', '📅', 'カレンダー'],
  ['badges', '🏅', 'バッジ'],
  ['money', '💰', 'おこづかい'],
];
function viewTabbar() {
  return `<nav class="tabs">${TABS.map(
    ([id, ic, l]) => `<button class="${ui.tab === id ? 'on' : ''}" data-action="tab" data-tab="${id}"><span class="ic">${ic}</span><span>${l}</span></button>`
  ).join('')}</nav>`;
}

// ---------- ホーム ----------
function stampButton(e, u, count) {
  const full = e.dailyLimit && count >= e.dailyLimit;
  const child = u.type === 'child';
  return `<button class="stamp ${e.category} ${full ? 'full' : ''}" data-action="stamp" data-ex="${e.id}">
    <img src="${stampImg(e)}" alt="">
    <span class="name">${esc(e.name)}</span>
    ${child ? `<span class="price">${yen(st.priceOf(u.id, e.id))}</span>` : ''}
    ${count ? `<span class="done">×${count}</span>` : ''}
  </button>`;
}

function viewHome(u) {
  const t = st.today();
  const recs = st.recordsOn(u.id, t);
  const child = u.type === 'child';
  const exs = st.activeExercises();
  const earned = recs.reduce((a, r) => a + r.price, 0);
  const counts = {};
  recs.forEach((r) => (counts[r.exerciseId] = (counts[r.exerciseId] || 0) + 1));
  const noPrice = child && exs.length && exs.every((e) => st.priceOf(u.id, e.id) === 0);

  const groups = ['strength', 'stretch']
    .map((cat) => {
      const list = exs.filter((e) => e.category === cat);
      if (!list.length) return '';
      return `<section class="group ${cat}"><h2 class="group-title"><span class="dot"></span>${CAT[cat]}</h2>
        <div class="stamp-grid">${list.map((e) => stampButton(e, u, counts[e.id] || 0)).join('')}</div></section>`;
    })
    .join('');

  const todayList = recs.length
    ? `<div class="chips">${[...recs]
        .reverse()
        .map((r) => {
          const e = st.exercise(r.exerciseId);
          return `<div class="chip ${e?.category || ''}"><img src="${stampImg(e)}" alt=""><span>${esc(e?.name || '')}</span><button class="x" data-action="del-record" data-id="${r.id}" aria-label="とりけす">×</button></div>`;
        })
        .join('')}</div>`
    : '<p class="empty">まだ スタンプが ないよ。うんどうしたら おしてね！</p>';

  return `
    <div class="hello">
      <img class="hello-av" src="${avatarImg(u)}" alt="">
      <div class="hello-text"><div class="date">${dateLabel(t)}</div><div class="greet">${esc(u.name)}、${recs.length ? 'いいかんじ！' : 'きょうも がんばろう！'}</div></div>
      ${child ? `<div class="earned"><small>きょう</small><b>${yen(earned)}</b></div>` : ''}
    </div>
    ${noPrice ? '<div class="hint">💡 金額は まだ ¥0 だよ。おうちの人に きめてもらおう！</div>' : ''}
    ${exs.length ? groups : '<p class="empty card">うんどうが ありません。おとなメニューから ついかしてね</p>'}
    <section class="card today"><h2>きょうの スタンプ <span class="count">${recs.length}こ</span></h2>${todayList}</section>`;
}

// ---------- カレンダー ----------
function viewCalendar(u) {
  const m = ui.month;
  const tm = st.thisMonth();
  const t = st.today();
  const first = st.parseDate(st.dateOf(m, 1)).getDay();
  const n = st.daysInMonth(m);
  const byDate = {};
  st.recordsIn(u.id, m).forEach((r) => (byDate[r.date] ||= []).push(r));
  const awardDates = new Set(st.awardsIn(u.id, m).map((a) => a.date));

  let cells = WD.split('').map((w, i) => `<div class="wd wd${i}">${w}</div>`).join('');
  for (let i = 0; i < first; i++) cells += '<div class="cell blank"></div>';
  for (let d = 1; d <= n; d++) {
    const ds = st.dateOf(m, d);
    const recs = byDate[ds] || [];
    const wd = (first + d - 1) % 7;
    const minis =
      recs
        .slice(0, 3)
        .map((r) => `<img src="${stampImg(st.exercise(r.exerciseId))}" alt="">`)
        .join('') + (recs.length > 3 ? `<span class="more">+${recs.length - 3}</span>` : '');
    cells += `<button class="cell ${recs.length ? 'has' : ''} ${ds === t ? 'today' : ''} ${ds > t ? 'future' : ''} wd${wd}" data-action="day" data-date="${ds}">
      <span class="d">${d}</span>${awardDates.has(ds) ? '<span class="medal">🏅</span>' : ''}<span class="minis">${minis}</span></button>`;
  }

  const s = st.monthSummary(u.id, m);
  const child = u.type === 'child';
  let progress;
  if (m === tm) {
    const info = st.streakInfo(u.id, m);
    const goal =
      info.remaining === 0
        ? '🎉 皆勤賞 たっせい！'
        : info.missed
          ? '今月の皆勤賞は ざんねん… 来月 がんばろう！'
          : `皆勤賞まで あと <b>${info.remaining}</b>日`;
    progress = `<div class="streak"><span class="flame">🔥</span><div><b>${info.streak}日</b> れんぞく中！</div></div>
      <div class="bar"><span style="width:${(info.done / n) * 100}%"></span></div><p class="goal">${goal}</p>`;
  } else {
    progress = `<div class="bar"><span style="width:${(s.days / n) * 100}%"></span></div>
      <p class="goal">${s.days === n ? '🎉 皆勤賞 たっせい！' : `${s.days}日 うんどうしたよ`}</p>`;
  }

  const perEx = s.perExercise.length
    ? s.perExercise
        .map((p) => `<div class="row"><img class="mini" src="${stampImg(p.exercise)}" alt=""><span class="grow">${esc(p.exercise.name)} ${catChip(p.exercise.category)}</span><b>×${p.count}</b></div>`)
        .join('')
    : '<p class="empty">まだ ありません</p>';

  return `
    <div class="month-nav">
      <button class="icon-btn" data-action="month" data-dir="-1" aria-label="前の月">‹</button>
      <h1>${st.monthLabel(m)}</h1>
      <button class="icon-btn" data-action="month" data-dir="1" aria-label="次の月" ${m >= tm ? 'disabled' : ''}>›</button>
    </div>
    <div class="cal card">${cells}</div>
    <div class="stats">
      <div class="stat"><small>うんどう</small><b>${s.count}</b><span>回</span></div>
      <div class="stat"><small>うんどうした日</small><b>${s.days}</b><span>/${n}日</span></div>
      ${child ? `<div class="stat money"><small>おこづかい</small><b>${yen(s.total)}</b></div>` : ''}
    </div>
    <section class="card">${progress}</section>
    <section class="card"><h2>うんどうべつ</h2>${perEx}</section>`;
}

// ---------- バッジ帳 ----------
function viewBadges(u) {
  const awards = st.awardsOf(u.id);
  const counts = {};
  awards.forEach((a) => (counts[a.badgeTypeId] = (counts[a.badgeTypeId] || 0) + 1));
  const shelf = st
    .S()
    .badgeTypes.map(
      (bt) => `<div class="shelf-item ${counts[bt.id] ? '' : 'none'}"><img src="${badgeImg(bt)}" alt=""><span>${esc(bt.name)}</span>${counts[bt.id] ? `<b>×${counts[bt.id]}</b>` : ''}</div>`
    )
    .join('');
  // 小孩可以自己點徽章（皆勤賞以外）
  const selfTypes = st.S().badgeTypes.filter((bt) => !bt.system);
  const selfAward =
    u.type === 'child' && selfTypes.length
      ? `<section class="card self-award"><h2>きょうの バッジを おす</h2>
          <p class="note">がんばったら じぶんで バッジを おそう！</p>
          <div class="mini-grid">${selfTypes
            .map(
              (bt) => `<button class="mini-stamp badge-btn" data-action="self-award" data-badge="${bt.id}"><img src="${badgeImg(bt)}" alt=""><span>${esc(bt.name)}</span>${
                bt.reward ? `<small>+${yen(bt.reward)}</small>` : ''
              }</button>`
            )
            .join('')}</div></section>`
      : '';
  return `
    <h1 class="page-title">${esc(u.name)}の バッジ帳 <span class="count">${awards.length}こ</span></h1>
    ${selfAward}
    <section class="card"><div class="shelf">${shelf}</div></section>
    <section class="card"><h2>もらった バッジ</h2>${awards.length ? awards.map((a) => awardItem(a)).join('') : '<p class="empty">まだ ないよ。がんばったら もらえるかも！</p>'}</section>`;
}

// ---------- おこづかい ----------
function settlementStatus(x) {
  return x.paidAt ? `✅ 支払い済み（${dateLabel(isoToDate(x.paidAt))}）` : '⏳ おうちの人から もらってね';
}
const settlementPeriod = (x) => (x.to ? periodLabel(x.from, x.to) : st.monthLabel(x.month));
function historyRow(x) {
  return `<div class="hist">
    <div class="grow"><b>${settlementPeriod(x)}</b><small>${settlementStatus(x)}</small></div>
    <b class="amt">${yen(x.total)}</b>
    <div class="hist-btns">
      <button class="btn small" data-action="settlement-detail" data-id="${x.id}">くわしく</button>
      ${x.paidAt ? '' : `<button class="btn small pay" data-action="paid" data-id="${x.id}">支払い済みにする</button>`}
    </div>
  </div>`;
}

function viewMoney(u) {
  if (u.type !== 'child') return viewMoneyParent();
  const s = st.unsettledSummary(u.id);
  const hist = st.settlementsOf(u.id);
  const last = hist[0];
  return `
    <section class="card money-now">
      <div class="piggy">🐷</div>
      <small>まだ けっさんしていない おこづかい${s.itemCount ? `（${periodLabel(s.from, s.to)}）` : ''}</small>
      <div class="big">${yen(s.total)}</div>
      ${breakdown(s)}
      <button class="btn primary big" data-action="settle" data-user="${u.id}" ${s.itemCount ? '' : 'disabled'}>けっさんする</button>
      <p class="note">${last ? `前回の けっさん：${shortDate(last.to)}。` : ''}いつでも けっさんできるよ（きょうまでの分）</p>
    </section>
    <section class="card"><h2>これまでの おこづかい</h2>${hist.length ? hist.map(historyRow).join('') : '<p class="empty">まだ ありません</p>'}</section>`;
}

function viewMoneyParent() {
  const kids = st.children();
  if (!kids.length) return '<p class="empty card">子どもが いません。おとなメニューから ついかしてね</p>';
  return `<h1 class="page-title">子どもの おこづかい</h1>${kids
    .map((k) => {
      const now = st.unsettledSummary(k.id);
      const unpaid = st.settlementsOf(k.id).filter((x) => !x.paidAt);
      return `<section class="card kid">
        <div class="kid-head"><img src="${avatarImg(k)}" alt=""><b>${esc(k.name)}</b></div>
        <div class="row"><span class="grow">まだ けっさんしていない分${now.itemCount ? `（${periodLabel(now.from, now.to)}）` : ''}</span><b>${yen(now.total)}</b>
          <button class="btn small" data-action="settle" data-user="${k.id}" ${now.itemCount ? '' : 'disabled'}>けっさん</button></div>
        ${unpaid
          .map(
            (x) => `<div class="row"><span class="grow">${settlementPeriod(x)}・未払い</span><b>${yen(x.total)}</b>
              <button class="btn small pay" data-action="paid" data-id="${x.id}">支払い済みにする</button></div>`
          )
          .join('')}
        ${!unpaid.length ? '<p class="note">未払いは ありません 👍</p>' : ''}
      </section>`;
    })
    .join('')}`;
}

// ---------- おとなメニュー ----------
function viewAdmin() {
  const s = st.S();
  const kids = st.children();
  const t = st.today();
  const cu = st.currentUser();
  const defaultKid = cu.type === 'child' ? cu.id : kids[0]?.id;
  const exs = st.exercisesSorted();

  const award = kids.length
    ? `<form id="award-form" data-action="award">
        <div class="field"><label>だれに？</label><div class="pick-row">${kids
          .map((k) => `<label class="pick labeled"><input type="radio" name="user" value="${k.id}" ${k.id === defaultKid ? 'checked' : ''}><img src="${avatarImg(k)}" alt=""><span>${esc(k.name)}</span></label>`)
          .join('')}</div></div>
        <div class="field"><label>どのバッジ？</label><div class="pick-row">${s.badgeTypes
          .filter((bt) => !bt.system)
          .map((bt, i) => `<label class="pick labeled"><input type="radio" name="badge" value="${bt.id}" ${i === 0 ? 'checked' : ''}><img src="${badgeImg(bt)}" alt=""><span>${esc(bt.name)}</span>${bt.reward ? `<small>${yen(bt.reward)}</small>` : ''}</label>`)
          .join('')}</div></div>
        <div class="field"><label>日にち</label><input type="date" name="date" value="${t}" max="${t}" required></div>
        <div class="field"><label>ひとこと（なくてもOK）</label><input name="message" maxlength="60" placeholder="お皿洗い ありがとう！"></div>
        <button class="btn primary" type="submit">わたす</button>
      </form>`
    : '<p class="empty">子どもが いません</p>';

  const exList = exs
    .map(
      (e, i) => `<div class="ex-row ${e.active ? '' : 'inactive'}">
        <img src="${stampImg(e)}" alt="">
        <div class="grow"><b>${esc(e.name)}</b> ${catChip(e.category)}${e.active ? '' : '<small class="off">つかわない</small>'}
          <div class="sub">${kids.map((k) => `${esc(k.name)} ${yen(st.priceOf(k.id, e.id))}`).join('・')}${e.dailyLimit ? `・1日${e.dailyLimit}回まで` : ''}</div></div>
        <div class="ex-btns">
          <button class="icon-btn" data-action="ex-move" data-id="${e.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="上へ">↑</button>
          <button class="icon-btn" data-action="ex-move" data-id="${e.id}" data-dir="1" ${i === exs.length - 1 ? 'disabled' : ''} aria-label="下へ">↓</button>
          <button class="btn small" data-action="ex-edit" data-id="${e.id}">へんしゅう</button>
        </div>
      </div>`
    )
    .join('');

  const btList = s.badgeTypes
    .map(
      (bt) => `<div class="ex-row"><img src="${badgeImg(bt)}" alt="">
        <div class="grow"><b>${esc(bt.name)}</b><div class="sub">${bt.system ? `1か月 毎日うんどうで 自動でもらえる（${yen(s.settings.perfectBonus)}）` : `ごほうび ${yen(bt.reward)}・子どもが 自分で おせる`}</div></div>
        <button class="btn small" data-action="bt-edit" data-id="${bt.id}">へんしゅう</button></div>`
    )
    .join('');

  const userList = s.users
    .map(
      (u) => `<div class="ex-row"><img src="${avatarImg(u)}" alt="">
        <div class="grow"><b>${esc(u.name)}</b><div class="sub">${u.type === 'child' ? '子ども' : 'おとな'}</div></div>
        <button class="btn small" data-action="user-edit" data-id="${u.id}">へんしゅう</button></div>`
    )
    .join('');

  return `
    <div class="admin-head"><h1 class="page-title">おとなメニュー</h1><button class="btn small" data-action="lock">🔒 おわる</button></div>
    <section class="card"><h2>🏅 バッジを わたす</h2>${award}</section>
    <section class="card"><h2>🏃 うんどうと 金額</h2><p class="note">金額は 子どもごとに 設定できます。変更しても、これまでの記録の金額は 変わりません。</p>
      <div class="list">${exList}</div><button class="btn" data-action="ex-edit">＋ うんどうを ついか</button></section>
    <section class="card"><h2>🎁 ごほうび</h2>
      <form data-action="save-bonus" class="inline-form">
        <label>皆勤賞ボーナス（1か月 毎日うんどう）</label>
        <div class="row"><div class="yen-input"><span>¥</span><input type="number" name="bonus" min="0" step="1" value="${s.settings.perfectBonus}"></div><button class="btn small" type="submit">ほぞん</button></div>
      </form>
      <h3>バッジの しゅるい</h3><div class="list">${btList}</div><button class="btn" data-action="bt-edit">＋ バッジを ついか</button></section>
    <section class="card"><h2>👨‍👩‍👧 かぞく</h2><div class="list">${userList}</div>
      <div class="btn-row"><button class="btn" data-action="user-edit" data-type="child">＋ 子ども</button><button class="btn" data-action="user-edit" data-type="parent">＋ おとな</button></div></section>
    <section class="card"><h2>⚙️ そのほか</h2>
      <div class="row"><span class="grow">スタンプの 音</span><button class="toggle ${s.settings.soundEnabled ? 'on' : ''}" data-action="toggle-sound" aria-pressed="${s.settings.soundEnabled}"><span></span></button></div>
      <div class="row"><span class="grow">あんしょうばんごう</span><button class="btn small" data-action="pin-change">かえる</button></div>
      <div class="row"><span class="grow">アカウント<small class="sub-line">${esc(ui.authUser?.email || '')}</small></span><button class="btn small" data-action="logout">ログアウト</button></div>
    </section>`;
}

// ---------- ログイン ----------
function viewLogin() {
  const su = ui.signup;
  return `<div class="onb">
    <img class="onb-logo" src="img/icon.svg" alt="">
    <h1>まいにちスタンプ</h1>
    <p>かぞくの アカウントで ログインしてね</p>
    <form id="login-form" data-action="login" class="card">
      <h2>${su ? 'アカウントを つくる' : 'ログイン'}</h2>
      <div class="field"><label>メールアドレス</label><input name="email" type="email" autocomplete="email" required value="${esc(ui.loginEmail || '')}"></div>
      <div class="field"><label>パスワード${su ? '（6文字以上）' : ''}</label><input name="password" type="password" minlength="6" required autocomplete="${su ? 'new-password' : 'current-password'}"></div>
      <button class="btn primary big" type="submit" ${ui.authBusy ? 'disabled' : ''}>${ui.authBusy ? '…' : su ? 'つくる' : 'ログイン'}</button>
      <button type="button" class="link" data-action="toggle-signup">${su ? 'アカウントを もっている → ログイン' : 'はじめて使う → アカウントを つくる'}</button>
      ${su ? '' : '<button type="button" class="link" data-action="reset-pw">パスワードを わすれた</button>'}
    </form>
    <p class="note">スマホと パソコンで 同じ アカウントに ログインすると、記録が 同期されます。</p>
  </div>`;
}
function viewSetup() {
  return `<div class="onb">
    <img class="onb-logo" src="img/icon.svg" alt="">
    <h1>まいにちスタンプ</h1>
    <section class="card"><h2>Firebase の 設定が まだです</h2>
      <p class="note">README.md の「Firebase の設定」の手順で、js/firebase-config.js に 設定を 貼り付けてください。</p></section>
  </div>`;
}
function viewLoading(msg) {
  return `<div class="onb loading"><img class="onb-logo" src="img/icon.svg" alt=""><p>${esc(msg || 'よみこみ中…')}</p></div>`;
}
const AUTH_ERRORS = {
  'auth/invalid-credential': 'メールアドレスか パスワードが ちがいます',
  'auth/wrong-password': 'メールアドレスか パスワードが ちがいます',
  'auth/user-not-found': 'メールアドレスか パスワードが ちがいます',
  'auth/invalid-email': 'メールアドレスの 形が ちがいます',
  'auth/email-already-in-use': 'このメールアドレスは もう 使われています。ログインしてください',
  'auth/weak-password': 'パスワードは 6文字以上に してね',
  'auth/too-many-requests': 'しばらく 待ってから もう一度 ためしてね',
  'auth/network-request-failed': 'インターネットに つながっていません',
};
const authError = (e) => AUTH_ERRORS[e?.code] || 'うまく いきませんでした（' + (e?.code || e?.message || 'error') + '）';

// ---------- はじめての設定 ----------
function viewOnboarding() {
  const o = ui.onb;
  return `<div class="onb">
    <img class="onb-logo" src="img/icon.svg" alt="">
    <h1>まいにちスタンプ</h1>
    <p>うんどうしたら スタンプを ポン！<br>はじめに かぞくを とうろくしましょう。</p>
    <form id="onb-form" data-action="onb-submit" class="card">
      <h2>おとな（あなた）</h2>
      <div class="field"><label>なまえ</label><input name="pname" required maxlength="12" value="${esc(o.pname)}" placeholder="ママ"></div>
      <div class="field"><label>アイコン</label>${avatarPicker('pavatar', o.pavatar)}</div>
      <h2>子ども</h2>
      ${o.children
        .map(
          (c, i) => `<div class="onb-child">
            <div class="field"><label>なまえ</label><div class="row"><input name="cname-${i}" required maxlength="12" value="${esc(c.name)}" placeholder="なまえ">${
              o.children.length > 1 ? `<button type="button" class="btn small" data-action="onb-remove" data-i="${i}">けす</button>` : ''
            }</div></div>
            <div class="field"><label>アイコン</label>${avatarPicker('cavatar-' + i, c.avatar)}</div>
          </div>`
        )
        .join('')}
      <button type="button" class="btn" data-action="onb-add">＋ 子どもを ついか</button>
      <h2>おとなモードの あんしょうばんごう</h2>
      <p class="note">金額の設定や「支払い済み」は この番号が ないと できません。</p>
      <div class="field"><label>4けたの数字</label><input name="pin" type="password" inputmode="numeric" pattern="\\d{4}" maxlength="4" required autocomplete="new-password"></div>
      <div class="field"><label>もう一度</label><input name="pin2" type="password" inputmode="numeric" pattern="\\d{4}" maxlength="4" required autocomplete="new-password"></div>
      <button class="btn primary big" type="submit">はじめる</button>
    </form>
  </div>`;
}
function syncOnb() {
  const f = document.getElementById('onb-form');
  if (!f) return;
  const fd = new FormData(f);
  ui.onb.pname = fd.get('pname') || '';
  ui.onb.pavatar = fd.get('pavatar') || 'bear';
  ui.onb.children = ui.onb.children.map((c, i) => ({ name: fd.get('cname-' + i) || '', avatar: fd.get('cavatar-' + i) || c.avatar }));
}

// ---------- モーダル ----------
function modalDay() {
  const { date } = ui.modal;
  const u = st.currentUser();
  const recs = st.recordsOn(u.id, date);
  const until = st.settledUntil(u.id);
  const locked = date < until; // 結算日より前は補登できない（結算日当日は OK）
  const future = date > st.today();
  const editable = !locked && !future;
  const child = u.type === 'child';
  const awards = st.S().badgeAwards.filter((a) => a.userId === u.id && a.date === date);
  const recRows = recs.length
    ? recs
        .map((r) => {
          const e = st.exercise(r.exerciseId);
          return `<div class="rec"><img src="${stampImg(e)}" alt=""><span class="grow">${esc(e?.name || '')} ${catChip(e?.category)}</span>${child ? `<small>${yen(r.price)}</small>` : ''}${
            !r.settlementId && !future ? `<button class="x" data-action="del-record" data-id="${r.id}" aria-label="とりけす">×</button>` : r.settlementId ? '<small>🔒</small>' : ''
          }</div>`;
        })
        .join('')
    : '<p class="empty">スタンプは ありません</p>';
  return `
    <h2 class="m-title">${dateLabel(date)}</h2>
    <p class="m-sub">${esc(u.name)}の きろく</p>
    ${locked ? `<p class="note">🔒 ${shortDate(until)}に けっさんしたので、この日には もう おせません</p>` : ''}
    ${future ? '<p class="note">まだ この日に なっていないよ</p>' : ''}
    <div class="rec-list">${recRows}</div>
    ${awards.length ? `<h3>もらった バッジ</h3>${awards.map((a) => awardItem(a)).join('')}` : ''}
    ${
      editable
        ? `<h3>スタンプを ついか</h3><div class="mini-grid">${st
            .activeExercises()
            .map((e) => `<button class="mini-stamp ${e.category}" data-action="day-add" data-ex="${e.id}"><img src="${stampImg(e)}" alt=""><span>${esc(e.name)}</span></button>`)
            .join('')}</div>`
        : ''
    }
    <div class="m-actions"><button class="btn" data-action="close">とじる</button></div>`;
}

function modalPin() {
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'];
  return `
    <h2 class="m-title">おとなモード</h2>
    <p class="m-sub">あんしょうばんごうを 入れてね</p>
    <div class="pin-dots">${[0, 1, 2, 3].map((i) => `<span class="${i < ui.pinBuffer.length ? 'on' : ''}"></span>`).join('')}</div>
    <div class="keypad">${keys.map((k) => (k === '' ? '<span></span>' : `<button data-action="pin-key" data-k="${k}">${k}</button>`)).join('')}</div>
    <div class="m-actions"><button class="btn" data-action="close">やめる</button></div>`;
}

function modalPinChange() {
  return `
    <h2 class="m-title">あんしょうばんごうを かえる</h2>
    <form id="m-form" data-action="save-pin">
      <div class="field"><label>あたらしい 4けたの数字</label><input name="pin" type="password" inputmode="numeric" pattern="\\d{4}" maxlength="4" required autocomplete="new-password"></div>
      <div class="field"><label>もう一度</label><input name="pin2" type="password" inputmode="numeric" pattern="\\d{4}" maxlength="4" required autocomplete="new-password"></div>
      <div class="m-actions"><button type="button" class="btn" data-action="close">やめる</button><button class="btn primary" type="submit">ほぞん</button></div>
    </form>`;
}

function modalExercise() {
  const id = ui.modal.id;
  const e = id ? st.exercise(id) : { name: '', category: 'strength', image: 'star', dailyLimit: null, active: true };
  const kids = st.children();
  return `
    <h2 class="m-title">${id ? 'うんどうを へんしゅう' : 'うんどうを ついか'}</h2>
    <form id="m-form" data-action="save-exercise">
      <div class="field"><label>なまえ</label><input name="name" required maxlength="20" value="${esc(e.name)}"></div>
      <div class="field"><label>しゅるい</label><div class="seg">${['strength', 'stretch']
        .map((c) => `<label class="${c}"><input type="radio" name="category" value="${c}" ${e.category === c ? 'checked' : ''}><span>${CAT[c]}</span></label>`)
        .join('')}</div></div>
      <div class="field"><label>スタンプ</label><div class="pick-row">${STAMPS.map(
        (sx) => `<label class="pick"><input type="radio" name="image" value="${sx.id}" ${e.image === sx.id ? 'checked' : ''}><img src="${sx.file}" alt="${sx.label}"></label>`
      ).join('')}</div></div>
      <div class="field"><label>1回の 金額（子どもごと）</label>${
        kids.length
          ? kids
              .map(
                (k) => `<div class="price-row"><img class="mini" src="${avatarImg(k)}" alt=""><span class="grow">${esc(k.name)}</span>
                <div class="yen-input"><span>¥</span><input type="number" name="price-${k.id}" min="0" step="1" value="${id ? st.priceOf(k.id, id) : 0}"></div></div>`
              )
              .join('')
          : '<p class="note">子どもが いません</p>'
      }</div>
      <div class="field"><label>1日の 上限（空白＝なし）</label><input type="number" name="limit" min="1" step="1" value="${e.dailyLimit ?? ''}"></div>
      <label class="check"><input type="checkbox" name="active" ${e.active ? 'checked' : ''}> つかう（ホームに表示する）</label>
      <div class="m-actions">
        ${id ? `<button type="button" class="btn danger" data-action="ex-delete" data-id="${id}">けす</button>` : ''}
        <button type="button" class="btn" data-action="close">やめる</button>
        <button class="btn primary" type="submit">ほぞん</button>
      </div>
    </form>`;
}

function modalBadgeType() {
  const id = ui.modal.id;
  const bt = id ? st.badgeType(id) : { name: '', image: 'smile', reward: 0 };
  return `
    <h2 class="m-title">${id ? 'バッジを へんしゅう' : 'バッジを ついか'}</h2>
    <form id="m-form" data-action="save-badgetype">
      <div class="field"><label>なまえ</label><input name="name" required maxlength="20" value="${esc(bt.name)}"></div>
      <div class="field"><label>え</label><div class="pick-row">${BADGES.map(
        (b) => `<label class="pick"><input type="radio" name="image" value="${b.id}" ${bt.image === b.id ? 'checked' : ''}><img src="${b.file}" alt="${b.label}"></label>`
      ).join('')}</div></div>
      ${
        bt.system
          ? '<p class="note">皆勤賞の 金額は「皆勤賞ボーナス」で 設定します。</p>'
          : `<div class="field"><label>ごほうびの 金額（0円でもOK）</label><div class="yen-input"><span>¥</span><input type="number" name="reward" min="0" step="1" value="${bt.reward}"></div></div>`
      }
      <div class="m-actions">
        ${id && !bt.system ? `<button type="button" class="btn danger" data-action="bt-delete" data-id="${id}">けす</button>` : ''}
        <button type="button" class="btn" data-action="close">やめる</button>
        <button class="btn primary" type="submit">ほぞん</button>
      </div>
    </form>`;
}

function modalUser() {
  const id = ui.modal.id;
  const u = id ? st.user(id) : { name: '', avatar: 'rabbit', type: ui.modal.userType };
  return `
    <h2 class="m-title">${id ? 'へんしゅう' : u.type === 'child' ? '子どもを ついか' : 'おとなを ついか'}</h2>
    <form id="m-form" data-action="save-user">
      <div class="field"><label>なまえ</label><input name="name" required maxlength="12" value="${esc(u.name)}"></div>
      <div class="field"><label>アイコン</label>${avatarPicker('avatar', u.avatar)}</div>
      <div class="m-actions">
        ${id ? `<button type="button" class="btn danger" data-action="user-delete" data-id="${id}">けす</button>` : ''}
        <button type="button" class="btn" data-action="close">やめる</button>
        <button class="btn primary" type="submit">ほぞん</button>
      </div>
    </form>`;
}

function modalConfirm() {
  const m = ui.modal;
  return `
    <h2 class="m-title">${esc(m.title)}</h2>
    <p class="m-body">${m.body}</p>
    <div class="m-actions"><button class="btn" data-action="close">やめる</button><button class="btn ${m.danger ? 'danger' : 'primary'}" data-action="confirm-ok">${esc(m.ok)}</button></div>`;
}

function modalSettle() {
  const { userId } = ui.modal;
  const u = st.user(userId);
  const s = st.unsettledSummary(userId);
  return `
    <h2 class="m-title">${periodLabel(s.from, s.to)}を けっさん</h2>
    <p class="m-sub">${esc(u.name)}の おこづかい（きょうまでの分）</p>
    ${breakdown(s)}
    <p class="note warn">けっさんした スタンプと バッジは もう けせません。きょう このあと おした スタンプは、つぎの けっさんに 入ります。</p>
    <div class="m-actions"><button class="btn" data-action="close">やめる</button><button class="btn primary" data-action="do-settle">けっさんする！</button></div>`;
}

function modalSettlement() {
  const x = st.S().settlements.find((s) => s.id === ui.modal.id);
  const u = st.user(x.userId);
  const by = st.user(x.settledBy);
  return `
    <h2 class="m-title">${settlementPeriod(x)}の おこづかい</h2>
    <p class="m-sub">${esc(u?.name)}</p>
    ${breakdown(x)}
    <p class="note">けっさん：${dateLabel(isoToDate(x.settledAt))}${by ? `（${esc(by.name)}）` : ''}<br>${settlementStatus(x)}</p>
    <div class="m-actions"><button class="btn" data-action="close">とじる</button></div>`;
}

function modalCelebrate() {
  const u = st.currentUser();
  const list = st.S().badgeAwards.filter((a) => ui.modal.ids.includes(a.id));
  return `
    <div class="celebrate">
      <p class="cel-title">バッジを もらったよ！</p>
      ${list
        .map((a) => {
          const bt = st.badgeType(a.badgeTypeId);
          return `<div class="cel-item"><img class="cel-img" src="${badgeImg(bt)}" alt=""><b>${esc(bt?.name)}</b>
            ${a.message ? `<p class="bubble">${esc(a.message)}</p>` : ''}
            ${u.type === 'child' && a.reward > 0 ? `<p class="plus big">+${yen(a.reward)}</p>` : ''}
</div>`;
        })
        .join('')}
      <button class="btn primary big" data-action="celebrate-ok">やったー！</button>
    </div>`;
}

const MODALS = {
  day: modalDay, pin: modalPin, pinchange: modalPinChange, exercise: modalExercise, badgetype: modalBadgeType,
  user: modalUser, confirm: modalConfirm, settle: modalSettle, settlement: modalSettlement, celebrate: modalCelebrate,
};

function renderModal() {
  if (!ui.modal) {
    $modal.innerHTML = '';
    $modal.hidden = true;
    document.body.classList.remove('noscroll');
    return;
  }
  $modal.hidden = false;
  document.body.classList.add('noscroll');
  const html = MODALS[ui.modal.type]();
  const sheet = $modal.querySelector('.sheet');
  // 同じモーダルを描き直すときは、開くアニメーションを繰り返さない
  if (sheet && sheet.dataset.type === ui.modal.type) {
    const top = sheet.scrollTop;
    sheet.innerHTML = html;
    sheet.scrollTop = top;
    return;
  }
  $modal.innerHTML = `<div class="backdrop" data-close="1"></div><div class="sheet sheet-${ui.modal.type}" data-type="${ui.modal.type}" role="dialog" aria-modal="true">${html}</div>`;
}
function openModal(m) {
  ui.modal = m;
  renderModal();
}
function closeModal() {
  ui.modal = null;
  renderModal();
}
function openPin(then) {
  ui.pinThen = then;
  ui.pinBuffer = '';
  openModal({ type: 'pin' });
}
function confirmBox(title, body, ok, onOk, danger = false) {
  openModal({ type: 'confirm', title, body, ok, onOk, danger });
}

// 見ていないバッジがあればお祝い
function scheduleUnseen() {
  clearTimeout(ui.unseenTimer);
  ui.unseenTimer = setTimeout(() => {
    if (ui.modal || !st.S()) return;
    const list = st.unseenAwards(st.currentUser().id);
    if (!list.length) return;
    openModal({ type: 'celebrate', ids: list.map((a) => a.id) });
    sound('fanfare');
    confetti();
  }, 900);
}

// ---------- 描画 ----------
function render() {
  if (ui.phase === 'setup') return ($app.innerHTML = viewSetup());
  if (ui.phase === 'login') return ($app.innerHTML = viewLogin());
  if (ui.phase === 'loading') return ($app.innerHTML = viewLoading());
  if (ui.phase === 'error') return ($app.innerHTML = viewLoading('よみこめませんでした。インターネットに つないで、ページを ひらきなおしてね'));
  if (!st.S()) {
    $app.innerHTML = viewOnboarding();
    return;
  }
  const u = st.currentUser();
  if (ui.tab === 'admin' && !isParentMode()) ui.tab = 'home';
  const views = { home: viewHome, calendar: viewCalendar, badges: viewBadges, money: viewMoney, admin: viewAdmin };
  $app.innerHTML = viewHeader(u) + `<main class="main">${(views[ui.tab] || viewHome)(u)}</main>` + viewTabbar();
  scheduleUnseen();
  if (!st.saveOk && !ui.warned) {
    ui.warned = true;
    toast('ほぞんできませんでした。ブラウザの設定を確認してください');
  }
}
function refresh() {
  render();
  renderModal();
}
// ほかの端末で変わったときの描き直し。入力中のフォームは消さない
const FORM_MODALS = ['pin', 'pinchange', 'exercise', 'badgetype', 'user', 'confirm'];
function softRefresh() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    ui.pendingRender = true;
    return;
  }
  ui.pendingRender = false;
  if (ui.modal && !MODALS[ui.modal.type]) ui.modal = null;
  if (ui.modal && FORM_MODALS.includes(ui.modal.type)) render();
  else refresh();
}
document.addEventListener('focusout', () => setTimeout(() => ui.pendingRender && softRefresh(), 0));

// 雲端のデータが届いたとき
function onData({ first }) {
  if (!st.S() && st.hasLegacy() && st.migrateLegacy()) toast('この端末の 記録を クラウドに うつしました');
  ui.phase = 'ready';
  if (first) render();
  else softRefresh();
}
function onCloudError(e) {
  if (e?.code === 'permission-denied') toast('データに アクセスできません（Firestore のルールを確認してください）');
  else toast('クラウドに ほぞんできませんでした');
}

// ---------- 操作 ----------
const actions = {
  'switch-user': (el) => {
    st.setCurrentUser(el.dataset.id);
    render();
  },
  tab: (el) => {
    ui.tab = el.dataset.tab;
    if (ui.tab === 'calendar') ui.month = st.thisMonth();
    render();
    window.scrollTo(0, 0);
  },
  'open-admin': () =>
    requireParent(() => {
      ui.tab = 'admin';
      render();
      window.scrollTo(0, 0);
    }),
  lock: () => {
    ui.parentUntil = 0;
    ui.tab = 'home';
    render();
    toast('おとなモードを おわりました');
  },

  stamp: (el) => {
    const u = st.currentUser();
    const ex = st.exercise(el.dataset.ex);
    const r = st.addRecord(u.id, ex.id, st.today());
    if (!r.ok) {
      toast(r.reason);
      wiggle(el);
      return;
    }
    sound('stamp');
    stampFx(ex, r.record.price);
    render();
  },
  'del-record': (el) => {
    const r = st.removeRecord(el.dataset.id);
    if (!r.ok) return toast(r.reason);
    toast('とりけしたよ');
    refresh();
  },
  month: (el) => {
    const next = st.addMonths(ui.month, Number(el.dataset.dir));
    if (next > st.thisMonth()) return;
    ui.month = next;
    render();
  },
  day: (el) => openModal({ type: 'day', date: el.dataset.date }),
  'day-add': (el) => {
    const r = st.addRecord(st.currentUser().id, el.dataset.ex, ui.modal.date);
    if (!r.ok) {
      toast(r.reason);
      wiggle(el);
      return;
    }
    sound('stamp');
    refresh();
  },
  close: () => closeModal(),

  settle: (el) => openModal({ type: 'settle', userId: el.dataset.user || st.currentUser().id }),
  'do-settle': () => {
    const { userId } = ui.modal;
    const r = st.settle(userId, st.currentUser().id);
    closeModal();
    if (!r.ok) return toast(r.reason);
    sound('fanfare');
    confetti();
    toast(`けっさんしたよ！ ${yen(r.settlement.total)}`);
    render();
  },
  paid: (el) =>
    requireParent(() => {
      const x = st.S().settlements.find((s) => s.id === el.dataset.id);
      const u = st.user(x.userId);
      confirmBox('支払い済みにする', `${esc(u.name)}に ${settlementPeriod(x)}の <b>${yen(x.total)}</b> を わたしましたか？`, 'わたした', () => {
        st.markPaid(x.id);
        closeModal();
        toast('支払い済みに しました');
        render();
      });
    }),
  'settlement-detail': (el) => openModal({ type: 'settlement', id: el.dataset.id }),

  'pin-key': (el) => {
    const k = el.dataset.k;
    if (k === '⌫') ui.pinBuffer = ui.pinBuffer.slice(0, -1);
    else if (ui.pinBuffer.length < 4) ui.pinBuffer += k;
    if (ui.pinBuffer.length === 4) {
      if (st.checkPin(ui.pinBuffer)) {
        extendParent();
        document.getElementById('toast').classList.remove('show');
        const fn = ui.pinThen;
        ui.pinThen = null;
        closeModal();
        render();
        fn && fn();
        return;
      }
      ui.pinBuffer = '';
      renderModal();
      wiggle($modal.querySelector('.pin-dots'));
      toast('ばんごうが ちがうよ');
      return;
    }
    renderModal();
  },
  'celebrate-ok': () => {
    st.markSeen(ui.modal.ids);
    closeModal();
  },

  award: (form) => {
    if (!adminGuard()) return;
    const fd = new FormData(form);
    const r = st.awardBadge(fd.get('user'), fd.get('badge'), fd.get('date'), (fd.get('message') || '').trim(), 'parent');
    if (!r.ok) return toast(r.reason);
    sound('fanfare');
    toast(`${st.user(fd.get('user')).name}に バッジを わたしました！`);
    render();
  },
  'self-award': (el) => {
    const u = st.currentUser();
    const r = st.awardBadge(u.id, el.dataset.badge, st.today(), '', 'self');
    if (!r.ok) {
      toast(r.reason);
      wiggle(el);
      return;
    }
    const bt = st.badgeType(el.dataset.badge);
    sound('fanfare');
    confetti();
    toast(`「${bt.name}」を おしたよ！${r.award.reward ? ` +${yen(r.award.reward)}` : ''}`);
    render();
  },
  'award-remove': (el) => {
    const a = st.S().badgeAwards.find((x) => x.id === el.dataset.id);
    if (!a || !canRemoveAward(a)) return toast('とりけせません');
    const back = ui.modal;
    confirmBox('バッジを とりけす', 'この バッジを とりけしますか？', 'とりけす', () => {
      if (a.by !== 'self' && !adminGuard()) return;
      const r = st.removeAward(a.id);
      if (!r.ok) toast(r.reason || 'できませんでした');
      ui.modal = back; // 日にちの画面から開いたときは そこへ戻る
      refresh();
    }, true);
  },

  'ex-move': (el) => {
    if (!adminGuard()) return;
    st.moveExercise(el.dataset.id, Number(el.dataset.dir));
    render();
  },
  'ex-edit': (el) => adminGuard() && openModal({ type: 'exercise', id: el.dataset.id }),
  'save-exercise': (form) => {
    if (!adminGuard()) return;
    const fd = new FormData(form);
    const name = (fd.get('name') || '').trim();
    if (!name) return toast('なまえを 入れてね');
    const prices = {};
    st.children().forEach((k) => (prices[k.id] = Math.max(0, parseInt(fd.get('price-' + k.id), 10) || 0)));
    const limit = parseInt(fd.get('limit'), 10);
    st.saveExercise(
      { id: ui.modal.id, name, category: fd.get('category'), image: fd.get('image'), dailyLimit: limit > 0 ? limit : null, active: fd.get('active') === 'on' },
      prices
    );
    closeModal();
    toast('ほぞんしました');
    render();
  },
  'ex-delete': (el) => {
    if (!adminGuard()) return;
    const ex = st.exercise(el.dataset.id);
    confirmBox('うんどうを けす', `「${esc(ex.name)}」を けしますか？`, 'けす', () => {
      const r = st.deleteExercise(ex.id);
      if (!r.ok) {
        toast(r.reason);
        openModal({ type: 'exercise', id: ex.id });
        return;
      }
      closeModal();
      render();
    }, true);
  },

  'save-bonus': (form) => {
    if (!adminGuard()) return;
    const v = Math.max(0, parseInt(new FormData(form).get('bonus'), 10) || 0);
    st.setSetting('perfectBonus', v);
    toast(`皆勤賞ボーナスを ${yen(v)} に しました`);
    render();
  },
  'bt-edit': (el) => adminGuard() && openModal({ type: 'badgetype', id: el.dataset.id }),
  'save-badgetype': (form) => {
    if (!adminGuard()) return;
    const fd = new FormData(form);
    const name = (fd.get('name') || '').trim();
    if (!name) return toast('なまえを 入れてね');
    const bt = ui.modal.id && st.badgeType(ui.modal.id);
    const reward = bt?.system ? 0 : Math.max(0, parseInt(fd.get('reward'), 10) || 0);
    st.saveBadgeType({ id: ui.modal.id, name, image: fd.get('image'), reward });
    closeModal();
    toast('ほぞんしました');
    render();
  },
  'bt-delete': (el) => {
    if (!adminGuard()) return;
    const id = el.dataset.id;
    confirmBox('バッジを けす', 'この バッジの しゅるいを けしますか？', 'けす', () => {
      const r = st.deleteBadgeType(id);
      if (!r.ok) {
        toast(r.reason);
        openModal({ type: 'badgetype', id });
        return;
      }
      closeModal();
      render();
    }, true);
  },

  'user-edit': (el) => adminGuard() && openModal({ type: 'user', id: el.dataset.id, userType: el.dataset.type }),
  'save-user': (form) => {
    if (!adminGuard()) return;
    const fd = new FormData(form);
    const name = (fd.get('name') || '').trim();
    if (!name) return toast('なまえを 入れてね');
    st.saveUser({ id: ui.modal.id, name, avatar: fd.get('avatar'), type: ui.modal.userType });
    closeModal();
    toast('ほぞんしました');
    render();
  },
  'user-delete': (el) => {
    if (!adminGuard()) return;
    const u = st.user(el.dataset.id);
    confirmBox(
      `${esc(u.name)}を けす`,
      `${esc(u.name)}の スタンプ・バッジ・おこづかいの記録が <b>すべて消えます</b>。もとに もどせません。本当に けしますか？`,
      'けす',
      () => {
        const r = st.deleteUser(u.id);
        closeModal();
        if (!r.ok) return toast(r.reason || 'できませんでした');
        toast('けしました');
        render();
      },
      true
    );
  },

  'toggle-sound': () => {
    if (!adminGuard()) return;
    st.setSetting('soundEnabled', !st.S().settings.soundEnabled);
    render();
  },
  'pin-change': () => adminGuard() && openModal({ type: 'pinchange' }),
  'save-pin': (form) => {
    if (!adminGuard()) return;
    const fd = new FormData(form);
    const pin = fd.get('pin');
    if (!/^\d{4}$/.test(pin)) return toast('4けたの 数字に してね');
    if (pin !== fd.get('pin2')) return toast('2つの ばんごうが ちがいます');
    st.setPin(pin);
    closeModal();
    toast('あんしょうばんごうを かえました');
  },
  'confirm-ok': () => ui.modal.onOk(),

  'toggle-signup': () => {
    ui.loginEmail = document.querySelector('#login-form [name=email]')?.value || '';
    ui.signup = !ui.signup;
    render();
  },
  login: async (form) => {
    if (ui.authBusy) return;
    const fd = new FormData(form);
    const email = (fd.get('email') || '').trim();
    ui.loginEmail = email;
    ui.authBusy = true;
    render();
    try {
      await (ui.signup ? cloud.signUp(email, fd.get('password')) : cloud.signIn(email, fd.get('password')));
    } catch (e) {
      toast(authError(e));
    }
    ui.authBusy = false;
    if (ui.phase === 'login') render();
  },
  'reset-pw': async () => {
    const email = (document.querySelector('#login-form [name=email]')?.value || '').trim();
    if (!email) return toast('メールアドレスを 入れてね');
    try {
      await cloud.resetPassword(email);
      toast('パスワード再設定の メールを 送りました');
    } catch (e) {
      toast(authError(e));
    }
  },
  logout: () => {
    if (!adminGuard()) return;
    confirmBox('ログアウト', 'この端末から ログアウトしますか？<br>記録は クラウドに のこります。', 'ログアウト', async () => {
      closeModal();
      ui.parentUntil = 0;
      ui.tab = 'home';
      await cloud.signOut();
    });
  },

  'onb-add': () => {
    syncOnb();
    const used = ui.onb.children.length + 1;
    ui.onb.children.push({ name: '', avatar: AVATARS[used % AVATARS.length].id });
    render();
  },
  'onb-remove': (el) => {
    syncOnb();
    ui.onb.children.splice(Number(el.dataset.i), 1);
    render();
  },
  'onb-submit': (form) => {
    syncOnb();
    const fd = new FormData(form);
    const pin = fd.get('pin');
    if (!/^\d{4}$/.test(pin)) return toast('あんしょうばんごうは 4けたの 数字に してね');
    if (pin !== fd.get('pin2')) return toast('2つの ばんごうが ちがいます');
    const o = ui.onb;
    st.initState({
      parent: { name: o.pname.trim(), avatar: o.pavatar },
      children: o.children.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), avatar: c.avatar })),
      pin,
    });
    ui.tab = 'home';
    render();
    toast('じゅんび できたよ！');
  },
};

document.addEventListener('click', (e) => {
  if (e.target.dataset?.close) {
    if (ui.modal?.type !== 'celebrate') closeModal();
    return;
  }
  const el = e.target.closest('[data-action]:not(form)');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el, e);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const fn = actions[e.target.dataset.action];
  if (fn) fn(e.target, e);
});
document.addEventListener('keydown', (e) => {
  if (ui.modal?.type === 'pin' && /^[0-9]$|^Backspace$/.test(e.key)) {
    actions['pin-key']({ dataset: { k: e.key === 'Backspace' ? '⌫' : e.key } });
  } else if (e.key === 'Escape' && ui.modal && ui.modal.type !== 'celebrate') closeModal();
});
// 日付が変わったときや、アプリに戻ってきたときに描き直す
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && st.S() && !ui.modal && render());
setInterval(() => {
  if (ui.tab === 'admin' && !isParentMode() && !ui.modal) render();
}, 30000);

// ---------- 起動 ----------
ui.month = st.thisMonth();
window.addEventListener('online', () => ui.phase === 'ready' && st.S() && softRefresh());
window.addEventListener('offline', () => ui.phase === 'ready' && st.S() && softRefresh());
render();
if (!cloud.isConfigured()) {
  ui.phase = 'setup';
  render();
} else {
  try {
    await cloud.init();
    cloud.onAuth((user) => {
      ui.authUser = user;
      ui.signup = false;
      if (!user) {
        st.disconnect();
        ui.phase = 'login';
        ui.modal = null;
        refresh();
        return;
      }
      ui.phase = 'loading';
      render();
      st.connect(cloud, user.uid, onData, onCloudError);
    });
  } catch (e) {
    console.error(e);
    ui.phase = 'error';
    render();
  }
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
