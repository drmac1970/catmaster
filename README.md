<div align="center">

# CatMaster

**把自家貓咪變成活在桌面上的 3D 擬人動漫貓人夥伴。**

Electron · WebGPU / Three.js TSL · VRM

</div>

---

## 這是什麼

CatMaster 是一款桌面寵物應用：貓人住在透明、置頂的桌面視窗裡，可以換裝、做動作、用語音或文字和你對話。

上傳 1–5 張貓咪照片，CatMaster 會分析毛色花紋、瞳色、體型與氣質，產生具有辨識度的貓人角色，並把毛色拓撲同步投影到髮絲、貓耳與貓尾。

日常使用只有兩步：**上傳一張貓照 → 選牠是女生還是男生**，其餘全自動。畫面不再有常駐工具列；想打開選單，**輕敲貓人頭頂 3 下**（前兩下會顯示「再敲 N 下」的提示；第一次也可以點畫面下方的提示膠囊）。學會之後，提示膠囊也一併收起，畫面只留貓人。所有細節都收在「進階設定」裡。

也可以**用滑鼠按住貓人直接拖曳**，放開就把牠搬到螢幕上的新位置，位置會自動記住；敲頭 3 下開選單照常使用。

## 功能亮點

- **極簡主選單**：上傳貓照 → 選女生／男生，花色、瞳色、體型、年齡、髮型、服裝自動決定，並自動取一個好叫的名字（撞名自動加序號）。
- **敲頭呼叫選單**：浮動工具列移除；2.4 秒內連敲頭頂 3 下（或點提示膠囊、系統列 Tray）才浮現選單抽屜，Esc／✕ 收合。學會之後，平時只留貓人──左上名牌、底部對話列（輸入列）與底部提示膠囊都會自動收起，打開選單、叫出對話或錄音時才出現。進階設定可重看提示。
- **快速啟動＋首次啟動進度**：`npm run desktop` 會先比對原始碼與建置時間，沒改就跳過 `vite build` 直接開 Electron；第一次啟動或更新後需要重建時，Electron 視窗會先顯示「第一次啟動：正在建立模型…」進度條，重建完成才載入 App。App 內建啟動進度卡（第一次啟動會標明「正在建立 3D 模型」），依真實階段更新百分比，完成後淡出。渲染器同時並行預載 VRM／動作／衣櫃與收藏櫃清單、PBR 貼圖與渲染管線並行，冷啟動不再重複烘焙第二次外觀貼圖。
- **貓人尺寸可調**：進階設定的「貓人尺寸」可把桌面上的貓人真正即時縮放到 50%–160%（另有 70%／100%／130% 一鍵預設；抽屜打開時在左側預覽區完整顯示、不切邊），設定自動記住；標準 100% 約佔視窗一半高，160% 為滿版。縮放或更換髮型／服裝／體型後，真髮絲與髮片骨架保持一致、跟著頭部一起縮放不脫離。
- **勻稱福態體態**：「圓潤肥胖／臃腫大胖」不再把臉、頭髮、裙襬一起吹成氣球──軀幹與裙襬溫和圓潤，手臂、大腿、小腿同步長肉，臉頰只微幅圓潤、外圈髮束不跟著膨脹，雙手自然外展落在身側；西裝褲、連帽衫長褲與貴族長褲在胯下／大腿內側也不露皮膚破口。
- **進階設定分組**：照片生成進階選項（1–5 張多照投票、指定髮型／服裝／體型／年齡）、花色手動微調、衣櫃與造型、AI 對話與語音、動作與對嘴、視窗與互動、開發與診斷。本機免費 AI 引擎的狀態與啟停統一收在「進階設定 → AI 對話與語音」，對話區不再常駐狀態列（只在送出失敗時顯示即時錯誤與「啟動本機免費 AI」／「打開 AI 設定」按鈕）。
- **桌面貓人**：透明無邊框置頂視窗、點擊穿透、系統列常駐；同一時間只會有一隻貓（重複啟動會把既有貓人叫回前景並提示，不會疊出多隻），選單右上角「結束」按一次就真正關閉。
- **3A 渲染管線**：WebGPU + Three.js TSL，MSAA、Bloom、景深、ACES 色調映射與電影級調色；PBR 皮膚／髮絲／布料貼圖、2K HDRI 環境光。
- **真髮絲幾何**：由 VRM 髮片解析生成數千根截面微管髮絲，帶各向異性高光與 SpringBone 物理甩動；髮絲層只合併同一組骨架且仍在場景內的髮片，換造型或調整貓人尺寸後自動重建，不殘留舊骨架。
- **貓咪特徵捕捉**：前景分離 → 花色校正 → 24×24 Coat Identity Map → 髮絲／貓耳／貓尾同步投影，並提供 0–100 的客觀辨識度分數。
- **中性與多元造型**：男、女、中性三種選項；多套髮型、服裝與主題。
- **語音與對話**：預設以 **BlueMagpie-TTS**（台灣口音、中英夾雜）朗讀，「自動」會依貓咪性別切換（母貓→女聲小貝、公貓→男聲雲健），也可自行指定聲線、做成自訂聲線，或改用 Kokoro／系統語音；另有本機語音輸入（whisper.cpp）、全域熱鍵、語音打斷（barge-in）、脣形同步、本機或自選 LLM 連線。
- **拖曳搬到新位置**：用滑鼠按住 3D 貓人拖曳、放開，整個透明視窗就移到螢幕上的新位置並記住座標（下次啟動回到原位）；拖曳中不會誤觸敲頭，敲頭 3 下開選單不變。
- **每貓長期記憶**：記住名字、喜好、事件與相處點滴，可手動新增、刪除或讓 LLM 整理。

> 實際可用程度依平台與本機環境而異；本儲存庫為桌面版本原始碼，尚未提供已簽署的安裝包。

## 快速開始

需求：macOS（Apple Silicon 建議）、Node.js 20+、npm。

```bash
cd mvp/app
npm install
npm run desktop        # 啟動桌面應用（首次或原始碼有改才建置，之後直接開）
npm run desktop:rebuild # 一律重建前端再啟動 Electron
```

開發模式（需先建置過一次）：

```bash
npm run build
npm run desktop:dev
```

其他指令：

```bash
npm run dev            # 僅啟動 Vite 前端開發伺服器
npm run preview        # 預覽建置結果
```

### 選用元件

- **語音輸入（STT）**：需另行安裝 `whisper-cli` 與模型 `ggml-large-v3-turbo-q5_0.bin`（不隨儲存庫散布）。未安裝時文字對話仍可正常使用。
- **預設語音（BlueMagpie-TTS）**：執行 `bash mvp/app/tools/setup-bluemagpie.sh` 一次性安裝到 `~/CatMaster-3d/`（約 8 GB 模型，不隨儲存庫散布；需 macOS／Python 3.10–3.12）。未安裝時自動回退 Kokoro 或系統內建語音，可在語音設定按「↻ 重新整理語音清單」；自訂聲線用 `tools/bluemagpie_add_voice.py`。BlueMagpie-TTS 程式碼與權重為 Apache-2.0；官方 `checkpoints/` 內建語者向量僅限研究、本 App 不下載也不使用，預設 4 個聲線向量為自製（以 Kokoro 合成語音抽取）。
- **LLM 對話**：在應用程式設定中選擇連線的模型或本機服務。

## 專案結構

```
mvp/
├── app/                  # Electron 桌面應用
│   ├── electron/         # 主程序、預載腳本、效能設定、STT / TTS / LLM 橋接
│   ├── src/              # 渲染器：WebGPU 管線、角色、毛色分析、服裝、記憶
│   │   ├── oss/          # aaaRenderer、catPhotoAnalyzer、hairStrands、voiceInput…
│   │   ├── lipsync/      # 脣形同步引擎與特徵檔
│   │   └── motion/       # 動作播放與重定向
│   ├── public/assets/    # HDRI、PBR 貼圖、VRM / VRMA 模型
│   ├── assets/motions/   # 通用人形動作片段
│   └── tools/            # 貼圖／動作／語音校正等開發工具
└── tools/                # 程序化 PBR 貼圖產生器
```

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
