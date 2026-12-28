<div align="center">

# CatMaster

**把自家貓咪，變成住在桌面上的 3D 動漫貓人夥伴。**

上傳一張貓照，選牠是女生還是男生——毛色、瞳色、體型、穿搭自動上身。

<sub>macOS（Apple Silicon）· Windows 10 / 11（64 位元）· v1.21.5 · Apache-2.0 · Electron + VRM + WebGPU</sub>

<sub><b>繁體中文</b> | <a href="./README.en.md">English</a></sub>

</div>

<p align="center">
  <sub><b>English:</b> Turn your own cat into a 3D anime cat-person companion living on your desktop — upload one photo, pick girl or boy, and coat, eyes, body and outfit are generated automatically. Free &amp; open source (Apache-2.0) for macOS (Apple Silicon) and Windows. The macOS build is signed with a Developer ID certificate by LiteSpring and notarized by Apple. <a href="./README.en.md"><b>Read the full English README →</b></a></sub>
</p>

<p align="center">
  <img src="assets/readme/demo.gif" alt="13 秒實機示範：桌面上的 3D 貓人 → 主選單上傳貓照 → 進階設定調整尺寸 → 貓人揮手打招呼 → 語音對話列" width="440">
</p>
<p align="center">
  <sub><b>13 秒實機示範</b>（macOS 實機錄影，循環播放；Windows 版介面相同）</sub>
</p>

<p align="center">
  <img src="assets/readme/showcase.png" alt="CatMaster 實機畫面：左為透明置頂桌面上的 3D 貓人，中為主選單與貓咪收藏櫃，右為進階設定（貓人尺寸、衣櫃、AI 與語音）" width="880">
</p>
<p align="center">
  <sub><b>macOS 實機畫面</b>（Windows 版介面相同；截圖為 v1.20.0，v1.21 新增的「V2 藍圖」分頁與分享卡未入鏡）— 左：透明置頂桌面・中：主選單・右：進階設定</sub>
</p>

<p align="center">
  <a href="https://github.com/drmac1970/catmaster/releases/latest">
    <img src="assets/readme/download-macos.png" alt="下載 macOS 版（Apple Silicon）" width="400">
  </a>
  &nbsp;
  <a href="https://github.com/drmac1970/catmaster/releases/latest">
    <img src="assets/readme/download-windows.png" alt="下載 Windows 版（Windows 10/11 64 位元）" width="400">
  </a>
</p>

<p align="center">
  <sub><b>macOS（Apple Silicon）</b>：<code>CatMaster-1.21.5-macOS-arm64.dmg</code> 約 280 MB ｜ <b>Windows</b>：安裝版約 271 MB、免安裝版約 238 MB</sub><br>
  <sub><a href="https://github.com/drmac1970/catmaster/releases">所有版本與 SHA-256</a> ｜ 兩平台都自帶執行環境，不需要安裝 Node.js</sub>
</p>

> [!IMPORTANT]
> **macOS 版已由 LiteSpring 以 Developer ID 簽章並經 Apple 公證**：下載 `CatMaster-1.21.5-macOS-arm64.dmg` 後，把 **CatMaster** 拖進「應用程式」即可直接開啟，不需要到「隱私權與安全性」調設定，也不需要右鍵→開啟。

> [!TIP]
> **Windows**：看到「Windows 已保護您的電腦」時，點 **「其他資訊」→「仍要執行」**（Windows 版尚未做程式碼簽章）。詳見下方 [第一次開啟說明](#first-launch)。

## 三步上桌

1. **下載並安裝**（選你的系統；兩者都自帶執行環境，**不需要安裝 Node.js**）
   - **macOS（Apple Silicon：M1 以上）**：下載 `CatMaster-1.21.5-macOS-arm64.dmg` → 打開後把 **CatMaster** 拖進「應用程式」→ 直接從「應用程式」開啟即可（已簽章並經 Apple 公證，不需調整安全設定）。
   - **Windows（10 / 11 64 位元）**：下載並執行 `CatMaster-Setup-1.21.5.exe`（安裝版），或 `CatMaster-Portable-1.21.5.exe`（免安裝，雙擊即用）。
2. **上傳貓咪照片 → 選牠是女生還是男生**：輕敲貓人頭頂 **3 下** 打開主選單（前兩下會提示「再敲 N 下」；第一次也可以點畫面下方的提示膠囊，之後提示會自動收起）。按 **「上傳貓咪照片」**，CatMaster 會在本機讀取花色、瞳色、體型與氣質，自動決定名字、髮型與服裝，貓人立刻上桌。
3. **接上 AI 大腦，開始聊天（一次設定）**：到 **「進階設定 → AI 對話與語音」**，把「快速切換」選成 **本機 Ollama（免費、免 key）**，照下方 [Ollama 設定](#ollama) 填入你下載的模型名稱，按「儲存」→「測試連線」。之後從主選單按 **「跟貓咪說話」**，就能打字或按 🎤 跟牠聊天（輸入列按 **✕** 或 **Esc** 可收合，平時不會擋在畫面上）。想用現成雲端模型，也可以改選 OpenAI／xAI／OpenRouter 並填入自己的 API key。macOS 另外內建 Apple Silicon 專用的「啟動本機免費 AI」與台灣口音語音選項，見下方 [兩平台功能範圍](#features)。

> 日常操作：平時只留貓人，左上名牌只在打開選單時出現；**輕敲頭頂 3 下**開選單、**按住貓人拖曳**搬家、**系統列圖示**可以顯示／隱藏貓咪或結束程式。想聊天時從主選單按 **「跟貓咪說話」**，對話列按 **✕** 或 **Esc** 收合，下次啟動不會自動彈出。

## 系統需求（兩平台）

| 項目 | macOS 版 | Windows 版 |
|---|---|---|
| 系統 | **macOS 13 以上、Apple Silicon**（M1 / M2 / M3 / M4 系列；未提供 Intel 版） | Windows 10 / 11，64 位元 |
| 顯示 | 需要可用的 WebGPU（Apple Silicon 內建 GPU 與 Metal 即可） | 需要可用的 WebGPU（請保持 Windows 與顯示卡驅動更新；遠端桌面或虛擬機可能無法正常顯示 3D 畫面） |
| 下載大小 | DMG 約 **280 MB** | 安裝檔約 **271 MB**、免安裝版約 **238 MB** |
| 第一次開啟 | 需要數秒載入 3D 貓人、動作與材質（依電腦效能而異）；**不會**在背景下載大型模型 | 同左 |
| 另外安裝（選用） | 想聊天請安裝 [Ollama](https://ollama.com) 或填入 API key；不裝也能上桌、換裝、看動作與試聽語音 | 同左 |

實際檔案大小與 SHA-256 以 [Release 頁面](https://github.com/drmac1970/catmaster/releases/latest) 為準（Windows 的雜湊在 `SHA256SUMS.txt`，macOS 的在 `SHA256SUMS-macOS.txt`）。

## 三個畫面看 CatMaster

- **透明置頂桌面** — 貓人住在透明、無邊框、永遠置頂的視窗裡，只留貓人，其他視窗照常使用。
- **主選單** — 上傳貓照 → 選女生／男生 → 自動決定花色、瞳色、體型、髮型與服裝；下方是貓咪收藏櫃。
- **進階設定** — 貓人尺寸、衣櫃與造型、AI 對話與語音、動作與對嘴都收在抽屜裡，平常不打擾。

<a id="features"></a>
## 兩平台功能範圍

| 功能 | macOS（Apple Silicon） | Windows |
|---|---|---|
| 上傳貓照 → 選女／男 → 貓人上桌 | ✅ 內建（本機快速分析毛色、瞳色與花色拓撲，套用內建素體與造型） | ✅ 內建（同左） |
| 多貓收藏櫃、敲頭 3 下選單、拖曳搬家、尺寸 50%–160% | ✅ 內建 | ✅ 內建 |
| 服裝、髮型、體型、年齡、花色微調 | ✅ 內建 | ✅ 內建 |
| 動作、表情、對嘴、系統列常駐、單一實例 | ✅ 內建 | ✅ 內建 |
| 貓人分享卡（1080×1350 PNG，底部帶來源連結與 V2 提示） | ✅ 內建（主選單「分享卡」；不連網） | ✅ 內建（同左） |
| 「V2 藍圖」分頁（V2 概念預覽） | ✅ 內建（純靜態說明；等候名單另開 GitHub 討論串） | ✅ 內建（同左） |
| 自動更新（啟動時自動檢查並下載新版本，下次啟動自動套用；進階設定可關閉，預設開啟） | ✅ 內建（Developer ID 簽章＋Apple 公證的更新檔） | ✅ 內建（安裝版；免安裝版請手動下載新版） |
| AI 對話（文字） | ✅ 內建介面；需設定 Ollama 或 OpenAI 相容 API key | ✅ 內建介面；需設定 Ollama 或 OpenAI 相容 API key |
| 貓的靈魂（語氣） | ✅ 預設「主子模式」：貓老大對奴才的語氣；可換傲嬌主子／溫柔陪伴／高冷哲學家／自訂，每隻貓可各自覆寫（AI 設定或收藏櫃 ✎） | ✅ 內建（同左） |
| 語音朗讀（系統內建語音） | ✅ macOS 內建 `say`；中文語音依系統清單，偏好台灣腔 | ✅ Windows 內建語音（System.Speech）；中文語音依系統語言包而定 |
| BlueMagpie-TTS 台灣口音 | ✅ 選用元件（另跑安裝腳本，約 8 GB，見下方開發者章節） | ➖ macOS 選用元件；Windows 使用系統內建語音 |
| 「啟動本機免費 AI」（MLX） | ✅ 選用（Apple Silicon；需自備 `~/CatMaster-3d/pipeline/cat2anime/.venv` Python 環境） | ➖ 未內建；Windows 請用 Ollama |
| 完整「照片 → 生成全新 3D 模型」8 階段管線（進階設定 → 照片生成進階選項） | ➖ 未內建；需自行準備本機生成環境與模型，不隨安裝檔散布 | ➖ 未內建（同左） |
| whisper.cpp 語音輸入 | ➖ 未內建；文字聊天仍可正常使用（進階使用者可自行安裝並設定環境變數） | ➖ 未內建（同左） |

<a id="roadmap-v2"></a>
## Roadmap：CatMaster V2（概念預覽）

**V1 會一直免費、開源**，也繼續用 Apache-2.0 釋出。V2 是我們正在打造的雲端延伸，仍在開發中——目前**沒有收費、沒有封測名額**，也還不能上傳貓照生成專屬模型。

| V2 方向 | 想解決的 V1 限制 |
|---|---|
| **My Cat Forge** | V1 是用內建素體依花色、瞳色、體型換裝；V2 會用你家貓的正面／側面／背面三視圖生成專屬 3D 貓人，可匯出 VRM。 |
| **表情與動作工坊** | V1 是通用動作庫；V2 會加入你家貓特有的表情、嘴型、耳朵與尾巴反應，以及可帶著走的自訂動作包。 |
| **貓腦記憶＋同步** | V1 的收藏櫃與對話記憶只留在這台電腦；V2 會跨裝置記得你和每隻貓的故事。 |

**想收到 V2 開放通知？** 到 GitHub Discussions 的等候名單串留言「+1」即可（不用留 email，V1 應用程式不會回傳任何使用資料）：
👉 **<https://github.com/drmac1970/catmaster/discussions/1>**

### V1.21 的 V2 種子（只在你想多看一點時出現）

- 主選單的 **「V2 藍圖」** 分頁：上面這份藍圖的 App 內版本（純靜態，不連網、不追蹤）。
- **情境提示**（可隨手 ✕ 收起，記住不再出現）：調 3 項以上外觀、換 3 個以上動作、按「再變身一隻」完成第 2 隻、或聊天時提到「更像我的貓／三視圖／生成專屬貓人」才會出現；乾淨的預設畫面與一般使用不會被打擾。
- **貓人分享卡**：主選單 →「分享卡」，儲存 1080×1350 PNG；卡片底部固定帶 `github.com/drmac1970/catmaster` 與「V2 My Cat Forge 開發中」。

> V2 的功能、時程與定價都還在假設階段，可能調整；任何收費都會在 V2 正式開放前另行公告，不影響 V1 的免費開源。

## 常見問題

<a id="first-launch"></a>
<details>
<summary><b>第一次開啟被 macOS 或 Windows 擋住，該怎麼辦？</b></summary>

v1.21.5 的 **macOS 版已由 LiteSpring 以 Developer ID 簽章、啟用 hardened runtime 並經 Apple 公證**；公證票據已固定在 App 與 DMG 上。正常情況下，從本儲存庫 Releases 頁面下載後把 **CatMaster** 拖進「應用程式」即可直接開啟，不會被 Gatekeeper 擋住，也不需要調整「隱私權與安全性」。
- 若 macOS 仍跳出警告，通常代表檔案不是從官方 Release 下載、下載不完整，或被第三方重新打包：請對照 `SHA256SUMS-macOS.txt` 的 SHA-256，並只從本儲存庫的 Releases 頁面重新下載。
- Windows 版尚未做程式碼簽章（未簽署 EV／OV 憑證），首次開啟會先被 SmartScreen 提示一次；安裝檔由本儲存庫的 GitHub Actions 從原始碼建置，並附上 `SHA256SUMS.txt` 供核對。

**Windows（SmartScreen）**
1. 點對話框裡的 **「其他資訊」**（More info）。
2. 再點 **「仍要執行」**（Run anyway）。
</details>

<a id="auto-update"></a>
<details>
<summary><b>怎麼更新到新版本？自動更新會不會偷偷做什麼？</b></summary>

CatMaster 預設開啟**自動更新**：每次啟動後會在背景向本儲存庫的 [GitHub Releases](https://github.com/drmac1970/catmaster/releases/latest) 檢查最新版本；有新版本就自動下載（可在「進階設定 → 程式更新」看到進度，下載期間可照常使用），下載完成後在**下次啟動時自動套用**，也可以按「立即重新啟動並更新」。不想自動更新時，到 **進階設定 → 程式更新** 取消勾選「啟動時自動檢查更新」即可，之後仍可按「立即檢查更新」手動檢查。
- 更新檔只從本儲存庫的官方 Releases 下載，並核對通道描述檔（`latest-mac.yml`／`latest.yml`）的 SHA-512；macOS 由系統更換前再驗證 Developer ID 簽章，Windows 安裝版安裝時由 NSIS 更新器接手。
- **Windows 免安裝版（Portable）不支援自動更新**，請到 Releases 頁面下載新版的免安裝檔替換。
- V1 只做上述版本檢查與下載，不會上傳任何使用資料。
</details>

<a id="ollama"></a>
<details>
<summary><b>怎麼免費跟貓人聊天？（Ollama 設定，macOS 與 Windows 相同）</b></summary>

兩平台的安裝檔都不附大型語言模型；聊天需要一個 OpenAI 相容的 AI 服務。推薦免費、在本機執行的 **Ollama**：

1. 到 <https://ollama.com/download> 安裝 Ollama（macOS 版或 Windows 版）。
2. 開啟「終端機」（Windows 請開 PowerShell），下載一個模型，例如：

   ```bash
   ollama pull qwen2.5:7b
   ```

   中文對話建議 `qwen2.5:7b`；記憶體較小（8 GB 以下）可改用 `qwen2.5:3b` 或 `gemma3:4b`。
3. 回到 CatMaster，打開 **「進階設定 → AI 對話與語音」**：
   - **快速切換**：選「本機 Ollama（免費、免 key）」
   - **baseUrl**：保持 `http://127.0.0.1:11434/v1`
   - **model**：填你下載的模型，例如 `qwen2.5:7b`（預設欄位的 `mistral` 要改成你實際下載的模型）
   - 按 **「儲存」** → **「測試連線」**，看到「✔ 連線成功」就可以聊天了。
4. Ollama 不需要 API key。第一次回覆會慢一點（模型要載入記憶體），之後會快一些。

> macOS 版另有 Apple Silicon 專用的「啟動本機免費 AI」（MLX）按鈕，需自備 `~/CatMaster-3d/pipeline/cat2anime/.venv` 的 Python 環境；沒裝時用 Ollama 即可。Windows 版沒有 MLX，請用 Ollama。Ollama 尚未設定好時，聊天會顯示連不上 AI，但上傳貓照、換裝、動作與語音試聽仍可正常使用。
</details>

<a id="api-key"></a>
<details>
<summary><b>可以用自己的 API key 嗎？</b></summary>

可以。在 **「進階設定 → AI 對話與語音」** 的「快速切換」選 OpenAI／xAI Grok／OpenRouter，或「自訂 OpenAI-compatible 端點」，填入 baseUrl、model 與 API key，按「儲存」→「測試連線」。

API key 只留存在這台電腦的使用者設定中（作業系統支援時會加密），不會寫進專案、不會出現在原始碼，也不會送到 CatMaster 的伺服器（CatMaster 沒有營運伺服器）。使用雲端模型時，對話內容會傳給你選擇的服務商，費用與隱私依該服務商條款計算。
</details>

<details>
<summary><b>貓人講話沒聲音、腔調怪怪的？</b></summary>

兩平台都會先用**系統內建語音**，不需要 API key、可離線運作：

- **Windows**：使用 **Windows 內建語音（System.Speech）**。若系統沒有安裝繁體中文語音，會退回使用預設語音朗讀中文，聽起來可能不自然。可到 **Windows 設定 → 時間與語言 → 語言與地區**，確認已安裝「中文（繁體）」及其中文語音；也可以先用「靜音（只顯示文字泡泡）」模式。
- **macOS**：使用 macOS 內建 `say`（清單取自系統語音，偏好台灣腔）。若聲音不自然，可到 **系統設定 → 輔助使用 → 朗讀內容 → 系統聲音 → 管理聲音** 下載「中文（台灣）」語音。

**BlueMagpie-TTS（台灣口音）** 是 macOS 的選用語音引擎（約 8 GB，需執行一次安裝腳本，見下方開發者章節）；未安裝時自動退回系統語音。Kokoro 為另一個選用引擎。
</details>

<a id="privacy"></a>
<details>
<summary><b>我的貓咪照片、對話和 API key 會被上傳嗎？</b></summary>

- **貓咪照片**：只在你自己的電腦上解碼、分析毛色與特徵，不會上傳到 CatMaster 或第三方。
- **角色設定、收藏櫃、對話記憶**：保存在本機的使用者資料夾，不會同步到雲端。
- **API key**：只保存在本機設定中；使用本機 Ollama 時完全不需要金鑰。
- **語音**：使用系統內建語音朗讀（macOS `say`、Windows System.Speech）；照片與文字不會因為語音功能而外傳。選用的 BlueMagpie-TTS 也在本機執行。
- **例外**：只有你主動設定的**雲端 LLM**（OpenAI、xAI、OpenRouter 或自訂端點）會收到你送出的對話文字；改用 Ollama 即可完全在本機對話。
- **解除安裝**：從「設定 → 應用程式」移除 CatMaster，或直接刪除免安裝版 `.exe`。既有的貓咪設定與收藏櫃會留在使用者資料夾，不會被安裝程式自動刪除。
</details>

---

## 給開發者

### 從原始碼執行（macOS 與 Windows 皆可）

需求：Node.js **22.12+**、npm，以及可執行 Electron 的桌面環境（本專案於 macOS Apple Silicon 開發，Windows 為相同程式碼的跨平台建置）。

```bash
cd mvp/app
npm ci
npm run desktop            # 需要時先 Vite 建置，再啟動 Electron
npm run desktop:rebuild    # 強制重建前端後啟動
```

其他指令：

```bash
npm run build          # 只建置前端到 mvp/app/dist
npm run desktop:dev    # 直接以 Electron 開啟（需先 build）
npm run desktop:build  # build 後開啟 Electron
npm run pack           # 打包目前平台的未封裝目錄到 mvp/app/release
npm run dist:mac       # 在 macOS 上產生 Apple Silicon DMG（CatMaster-<version>-macOS-arm64.dmg）
npm run dist:win       # 在 Windows 上產生 NSIS 安裝檔 + 免安裝版（輸出到 mvp/app/release）
```

### 打包與發行（macOS / Windows）

- 設定在 [`mvp/app/package.json`](mvp/app/package.json) 的 `build` 欄位（electron-builder），兩平台的封裝都只含 `dist/`、`electron/`、`package.json` 與正式相依套件；原始碼、備份檔與本機檔案不會進入安裝包。
  - **Windows**：`CatMaster-Setup-<version>.exe`（NSIS 安裝版）與 `CatMaster-Portable-<version>.exe`（免安裝單檔）。
  - **macOS**：`CatMaster-<version>-macOS-arm64.dmg`（Apple Silicon；內含 `CatMaster.app` 與「應用程式」捷徑）。
- macOS 版以 **LiteSpring 的 Developer ID Application 憑證**由 electron-builder 正式簽章，啟用 hardened runtime，憑證與私鑰只放在簽章機的 keychain、不進 repo。entitlements 只保留必要權限（`allow-jit`、`allow-unsigned-executable-memory`、麥克風 `device.audio-input`，見 [`build/entitlements.mac.plist`](mvp/app/build/entitlements.mac.plist) 與 [`build/entitlements.mac.inherit.plist`](mvp/app/build/entitlements.mac.inherit.plist)）；v1.21.1 以前 ad-hoc 用的 `disable-library-validation` 已移除。簽完後 [`tools/afterSign.cjs`](mvp/app/tools/afterSign.cjs) 會檢查簽章鏈（Developer ID）、hardened runtime、entitlements，並以 `ELECTRON_RUN_AS_NODE=1` 實際載入一次 Electron Framework 當作啟動閘門，不合格就讓建置失敗。
- 公證與封裝用 [`tools/release-mac.sh`](mvp/app/tools/release-mac.sh)（`npm run release:mac`）：Developer ID 簽章 → `notarytool submit --wait` 公證 `.app` 並 `stapler staple` → 用已 staple 的 App 壓成自動更新用的 `CatMaster-<version>-macOS-arm64.zip` 並產生 `latest-mac.yml`（`tools/make-update-yml.mjs`，帶 SHA-512 與大小）→ 用已 staple 的 App 產生 DMG → 公證並 staple DMG → 驗證（`codesign`、`spctl`、`stapler validate`、隔離旗標模擬、更新 zip 解壓後重驗、`latest-mac.yml` 對照、headless 啟動閘門）→ 產生 `SHA256SUMS-macOS.txt`。公證用 App Store Connect API key，以環境變數 `APPLE_API_KEY`（`.p8` 路徑）、`APPLE_API_KEY_ID`、`APPLE_API_ISSUER` 傳入，不寫進 repo。
- 自動更新使用 [`electron-updater`](https://github.com/electron-userland/electron-builder)（MIT），GitHub provider 設定在 `package.json` 的 `build.publish`。macOS 的更新通道是 `latest-mac.yml` + 已簽章公證的 zip；Windows 安裝版的通道是 `latest.yml` + `CatMaster-Setup-<version>.exe`（`node mvp/app/tools/make-update-yml.mjs win <Setup.exe> <version> --out <資料夾>` 產生，LiteSpring 於 Windows 建置完成後上傳到同一個 Release）。
- 自動化流程：
  - [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml)：推送 `v*` 標籤時在 `windows-latest` 建置兩個 `.exe`、產生 `SHA256SUMS.txt`，建立／更新 GitHub Release 並上傳；`workflow_dispatch` 可填 `release_tag`（例如 `v1.20.0`）附加到既有 Release，留空只上傳 Actions artifact。Windows 自動更新通道的 `latest.yml` 於建置完成後由 LiteSpring 用 `tools/make-update-yml.mjs` 產生並上傳到同一個 Release。
  - macOS 目前由 LiteSpring 在自己的 Mac 以 `npm run release:mac` 建置、公證並上傳 DMG、`CatMaster-<version>-macOS-arm64.zip`、`latest-mac.yml` 與 `SHA256SUMS-macOS.txt`（LiteSpring 的 Developer ID 憑證與公證金鑰只在簽章機的 keychain／環境變數中，不進 repo，也尚未放進 GitHub Actions）。
- Windows 目前未設定程式碼簽章（流程中設 `CSC_IDENTITY_AUTO_DISCOVERY=false`）；等日後取得憑證再補上簽章步驟，README 的 SmartScreen 說明即可移除。

### 專案結構

```
.
├── .github/workflows/    # GitHub Actions：Windows 安裝檔建置與 Release 上傳
├── assets/readme/        # README 實機截圖、下載按鈕、Social Preview
└── mvp/
    ├── app/              # Electron 桌面應用
    │   ├── build/        # 應用程式圖示與打包資源
    │   ├── electron/     # 主程序、預載腳本、LLM / TTS / STT / 管線橋接
    │   ├── src/          # 渲染器：WebGPU 管線、角色、毛色分析、服裝、動作、記憶
    │   │   ├── oss/      # aaaRenderer、catPhotoAnalyzer、hairStrands、voiceInput…
    │   │   ├── lipsync/  # 脣形同步引擎與特徵檔
    │   │   └── motion/   # 動作播放與重定向
    │   ├── public/assets/# HDRI、PBR 貼圖、VRM / VRMA 模型
    │   ├── assets/motions/# 通用人形動作片段
    │   └── tools/        # 貼圖／動作／語音校正等開發工具、選用安裝腳本與 macOS 簽章／公證腳本（afterSign.cjs、release-mac.sh）
    └── tools/            # 程序化 PBR 貼圖產生器
```

### 選用元件（不隨 macOS／Windows 安裝檔散布）

- **本機免費 AI（MLX）**：macOS Apple Silicon 專用，使用 `mlx_vlm.server` 與 `Qwen3-VL-8B-Instruct-4bit`；原始碼在 `mvp/app/electron/local_llm.cjs`。需要 `~/CatMaster-3d/pipeline/cat2anime/.venv` 的 Python 環境（或以 `CATMASTER_LLM_PY` 指定），也可用 `CATMASTER_LLM_MODEL` 換模型。Windows 請改用 Ollama。
- **預設語音（BlueMagpie-TTS）**：執行 `bash mvp/app/tools/setup-bluemagpie.sh` 一次性安裝到 `~/CatMaster-3d/`（約 8 GB 模型，不隨儲存庫散布；需 macOS Apple Silicon／Python 3.10–3.12）。未安裝時自動回退 Kokoro 或系統內建語音，可在語音設定按「↻ 重新整理語音清單」；自訂聲線用 `tools/bluemagpie_add_voice.py`。BlueMagpie-TTS 程式碼與權重為 Apache-2.0；官方 `checkpoints/` 內建語者向量僅限研究、本 App 不下載也不使用，預設 4 個聲線向量為自製（以 Kokoro 合成語音抽取）。
- **語音輸入（STT）**：需另行安裝 `whisper-cli` 與模型 `ggml-large-v3-turbo-q5_0.bin`；可用環境變數 `CATMASTER_STT_BIN`、`CATMASTER_STT_MODEL` 指定路徑。未安裝時文字對話仍可正常使用。
- **完整照片 → 3D 生成管線**：`electron/pipeline.cjs` 會呼叫外部 `run_pipeline.py` 與本機 Python 環境（預設 `~/CatMaster-3d/`），需要自備 BiRefNet、TripoSG、Blender 等大型模型與工具；不隨儲存庫或安裝檔散布。

## 素材與第三方授權

本儲存庫包含下列第三方素材，各自依其原始授權條款散布：

| 素材 | 來源 | 授權 |
|---|---|---|
| `public/assets/hdri/` | [Poly Haven — Studio Small 08](https://polyhaven.com/a/studio_small_08) | CC0 1.0 |
| `assets/motions/`、動作轉換工具 | [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) | CC0 1.0（素材）／MIT（工具） |
| `src/lipsync/` 演算法與特徵檔 | [uLipSync](https://github.com/hecomi/uLipSync)、[wLipSync](https://github.com/mrxz/wLipSync) | MIT |
| VRM 角色模型 | VRoid Studio 範本模型（Sendagaya Shino 等），經 CatMaster 加工 | CC0 1.0 |
| PBR 貼圖、動作資料 | CatMaster 原創（`mvp/tools/gen_pbr_textures.mjs` 等程序生成） | Apache-2.0 |
| 預設語音聲線向量（`electron/voices/bluemagpie/*.pt`） | CatMaster 原創（以 Kokoro-82M 合成語音抽取的語者向量） | Apache-2.0 |

更完整的第三方位址、著作權與授權原文見各目錄下的 `THIRD_PARTY_NOTICES.md` 與 `LICENSE.txt`。

自有程式碼與原創素材採 **Apache License 2.0**（全文見 [`LICENSE`](./LICENSE)，著作權與第三方元件標示見 [`NOTICE`](./NOTICE)）：可依條款自由使用、修改與散布（含商業用途），散布時請保留授權與 NOTICE 標示。第三方素材與元件維持其各自授權（多為 CC0 1.0 或 MIT），見上表與各目錄的 `THIRD_PARTY_NOTICES.md`、`LICENSE.txt`。Apache-2.0 不授予 CatMaster／LiteSpring 的商標使用權（合理描述來源除外）。

## 致謝

- [Three.js](https://threejs.org/)、[@pixiv/three-vrm](https://github.com/pixiv/three-vrm)、[wLipSync](https://github.com/mrxz/wLipSync)、[whisper.cpp](https://github.com/ggml-org/whisper.cpp)、[Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app)、[Poly Haven](https://polyhaven.com/)、[BlueMagpie-TTS](https://github.com/OpenFormosa/BlueMagpie-TTS)
