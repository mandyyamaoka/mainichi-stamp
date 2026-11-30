// Firebase（ログインとクラウド保存）とのやりとり。
// store.js / app.js はこのファイルの関数だけを使います。

import { FIREBASE_CONFIG } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1';
let auth, db, A, F;

export const isConfigured = () => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);

export async function init() {
  const [{ initializeApp }, a, f] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  A = a;
  F = f;
  const app = initializeApp(FIREBASE_CONFIG);
  auth = A.getAuth(app);
  try {
    // 端末にもデータを保存して、オフラインでも使えるようにする
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) {
    db = F.getFirestore(app);
  }
}

export const onAuth = (cb) => A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null));
export const signIn = (email, pw) => A.signInWithEmailAndPassword(auth, email, pw);
export const signUp = (email, pw) => A.createUserWithEmailAndPassword(auth, email, pw);
export const resetPassword = (email) => A.sendPasswordResetEmail(auth, email);
export const signOut = () => A.signOut(auth);

// families/{uid} と、その下のコレクションの変更を受け取る
export function listen(uid, cols, { onFamily, onCollection, onError }) {
  const fam = F.doc(db, 'families', uid);
  const unsubs = [
    F.onSnapshot(fam, (s) => onFamily(s.exists() ? s.data() : null, s.metadata.fromCache), onError),
    ...cols.map((c) => F.onSnapshot(F.collection(fam, c), (s) => onCollection(c, s.docs.map((d) => d.data())), onError)),
  ];
  return () => unsubs.forEach((u) => u());
}

// ops: [{ type: 'set' | 'del', col?, id?, data? }]（col がないものは families/{uid} 本体）
export async function commit(uid, ops) {
  const fam = F.doc(db, 'families', uid);
  for (let i = 0; i < ops.length; i += 400) {
    const batch = F.writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => {
      const ref = op.col ? F.doc(fam, op.col, op.id) : fam;
      if (op.type === 'set') batch.set(ref, op.data);
      else batch.delete(ref);
    });
    await batch.commit();
  }
}
