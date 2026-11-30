# まいにちスタンプ

親子で筋トレ・ストレッチを記録する Web App。需求請見 [要件定義.md](要件定義.md)。

資料存在 Firebase（雲端），手機和電腦登入同一個帳號就會自動同步。

---

## 第一次設定（大約 15 分鐘）

### 1. 建立 Firebase 專案

1. 用 Google 帳號開啟 <https://console.firebase.google.com>
2. 「建立專案」（Create a project）→ 輸入名稱（例：`mainichi-stamp`）
3. Google Analytics 選**不需要**，建立

### 2. 開啟 Email／密碼登入

1. 左側選單「セキュリティ」（Security）→「Authentication」→「始める」（Get started）
2. 「ログイン方法」（Sign-in method）分頁 →「メール / パスワード」（Email/Password）→ 開啟第一個「有効にする」開關 → 保存

### 3. 建立資料庫

1. 左側選單「Database と Storage」→「Firestore」→「データベースを作成」（Create database）
2. 位置選 **`asia-northeast1`（東京）**，之後不能改
3. 選「以正式版模式啟動」（production mode）→ 建立
4. 建好後打開「規則」（Rules）分頁，把內容**全部換成**這個資料夾裡的 [firestore.rules](firestore.rules)，按「發布」（Publish）

> 這個規則讓每個帳號只能讀寫自己家的資料。

### 4. 取得設定碼

1. 左上角齒輪 ⚙ →「專案設定」（Project settings）
2. 下方「你的應用程式」（Your apps）→ 點 `</>`（Web）圖示
3. 輸入暱稱（例：`web`），**不用**勾 Firebase Hosting → 註冊應用程式
4. 畫面上會出現 `const firebaseConfig = { ... }`，把裡面的值逐一貼到 [js/firebase-config.js](js/firebase-config.js)

```js
export const FIREBASE_CONFIG = {
  apiKey: 'AIza....',
  authDomain: 'mainichi-stamp.firebaseapp.com',
  projectId: 'mainichi-stamp',
  storageBucket: 'mainichi-stamp.firebasestorage.app',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef',
};
```

> 這些值是設計上就會公開在網頁裡的，不是密碼。資料由第 3 步的規則保護。

### 5. 放到 GitHub Pages

1. 在 GitHub 建立一個 repository（例：`mainichi-stamp`），把這個資料夾的檔案全部上傳
2. repository 的「Settings」→「Pages」→ Source 選「Deploy from a branch」→ Branch 選 `main`、資料夾選 `/ (root)` → Save
3. 幾分鐘後網址會出現，例如 `https://（你的帳號）.github.io/mainichi-stamp/`

### 6. 允許 GitHub Pages 的網址登入

Firebase 左側「Authentication」→「設定」（Settings）分頁 →「授權網域」（Authorized domains）→「新增網域」→ 輸入 `（你的帳號）.github.io`

### 7. 開始使用

1. 用手機打開 GitHub Pages 的網址
2. **先「加入主畫面」**（iPhone：分享 →「加入主畫面」），之後都從主畫面的圖示打開
3. 「はじめて使う → アカウントを つくる」→ 輸入 Email 和密碼建立家庭帳號
4. 輸入家長和小孩的名字、PIN
5. 在電腦上打開同一個網址，用同一組 Email 和密碼「ログイン」，就會看到同樣的資料

### （建議）建立帳號後關閉新註冊

家庭帳號建好之後，可以讓其他人不能再註冊：
Firebase「Authentication」→「設定」→「使用者動作」（User actions）→ 關閉「啟用建立（註冊）」（Enable create (sign-up)）→ 儲存

---

## 費用

在 Firebase 免費方案（Spark）範圍內，一個家庭使用不會產生費用，也不需要登記信用卡。

## 在電腦上執行（開發用）

```bash
python3 -m http.server 8765
```

開啟 <http://localhost:8765>。網址加上 `?fakecloud`（<http://localhost:8765/?fakecloud>）會改用「測試用的模擬雲端」，資料只存在這個瀏覽器，不需要 Firebase。

## 檔案結構

| 檔案 | 內容 |
|---|---|
| `index.html` | 頁面骨架 |
| `css/style.css` | 畫面設計 |
| `js/app.js` | 各畫面與操作 |
| `js/store.js` | 零用錢計算、結算、徽章，以及與雲端的同步 |
| `js/cloud.js` | Firebase（登入與資料庫） |
| `js/firebase-config.js` | Firebase 設定碼（第 4 步） |
| `js/assets.js` | 插畫素材一覽 |
| `js/dev/cloud-fake.js` | 開發測試用的模擬雲端（`?fakecloud`） |
| `firestore.rules` | 資料庫的安全規則（第 3 步） |
| `img/` | 插畫（stamp、頭像、徽章、App 圖示） |
| `sw.js`, `manifest.webmanifest` | 加到主畫面、離線使用 |

## 換成正式插畫

- **同檔名覆蓋**：例如把畫好的鬼的 stamp 存成 `img/stamps/oni.svg` 覆蓋即可
- **用 PNG**：放入 `img/stamps/oni.png`，再把 `js/assets.js` 裡對應那行的 `.svg` 改成 `.png`
- **新增插畫**：放進對應資料夾，在 `js/assets.js` 加一行，就能在「おとなメニュー」選用
- 建議規格：正方形、透明背景、512×512px 以上
