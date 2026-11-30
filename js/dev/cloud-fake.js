// 開發測試用的「にせクラウド」。網址加上 ?fakecloud 時使用。
// 資料存在這個瀏覽器的 localStorage，用 BroadcastChannel 模擬「另一台裝置」（另一個分頁）的即時同步。
// 正式使用時不會載入這個檔案。

const ch = new BroadcastChannel('fake-cloud');
const read = (k, d) => JSON.parse(localStorage.getItem(k) || JSON.stringify(d));
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let authCb = null;
const listeners = new Set();

export const isConfigured = () => true;
export async function init() {}

export function onAuth(cb) {
  authCb = cb;
  setTimeout(() => cb(read('fake-auth', null)), 0);
  return () => {};
}
function setAuth(u) {
  if (u) write('fake-auth', u);
  else localStorage.removeItem('fake-auth');
  authCb?.(u);
}
export async function signUp(email, pw) {
  const acc = read('fake-accounts', {});
  if (acc[email]) throw { code: 'auth/email-already-in-use' };
  if (!pw || pw.length < 6) throw { code: 'auth/weak-password' };
  acc[email] = { pw, uid: 'u' + Date.now() };
  write('fake-accounts', acc);
  setAuth({ uid: acc[email].uid, email });
}
export async function signIn(email, pw) {
  const acc = read('fake-accounts', {});
  if (!acc[email] || acc[email].pw !== pw) throw { code: 'auth/invalid-credential' };
  setAuth({ uid: acc[email].uid, email });
}
export async function signOut() {
  setAuth(null);
}
export async function resetPassword() {}

export function listen(uid, cols, h) {
  const emit = () => {
    const d = read('fake-cloud', {})[uid] || {};
    h.onFamily(d.family || null, false);
    cols.forEach((c) => h.onCollection(c, Object.values(d[c] || {})));
  };
  const l = { uid, emit };
  listeners.add(l);
  const onMsg = (e) => e.data === uid && emit();
  ch.addEventListener('message', onMsg);
  setTimeout(emit, 0);
  return () => {
    listeners.delete(l);
    ch.removeEventListener('message', onMsg);
  };
}

export async function commit(uid, ops) {
  const d = read('fake-cloud', {});
  const f = (d[uid] ||= {});
  ops.forEach((op) => {
    if (!op.col) {
      if (op.type === 'set') f.family = op.data;
      else delete f.family;
      return;
    }
    f[op.col] ||= {};
    if (op.type === 'set') f[op.col][op.id] = op.data;
    else delete f[op.col][op.id];
  });
  write('fake-cloud', d);
  write('fake-commits', read('fake-commits', 0) + ops.length); // 測試用：寫入了幾份文件
  listeners.forEach((l) => l.uid === uid && setTimeout(l.emit, 0));
  ch.postMessage(uid);
}
