<div align="center">

# CatMaster

**把自家貓咪變成活在桌面上的 3D 擬人動漫貓人夥伴。**

Electron · WebGPU / Three.js TSL · VRM

</div>

---

## 這是什麼

CatMaster 是一款桌面寵物應用：貓人住在透明、置頂的桌面視窗裡，可以換裝、做動作、用語音或文字和你對話。

上傳 1–5 張貓咪照片，CatMaster 會分析毛色花紋、瞳色、體型與氣質，產生具有辨識度的貓人角色，並把毛色拓撲同步投影到髮絲、貓耳與貓尾。

## 功能亮點

- **桌面貓人**：透明無邊框置頂視窗、點擊穿透、系統列常駐。
- **3A 渲染管線**：WebGPU + Three.js TSL，MSAA、Bloom、景深、ACES 色調映射與電影級調色；PBR 皮膚／髮絲／布料貼圖、2K HDRI 環境光。
- **真髮絲幾何**：由 VRM 髮片解析生成數千根截面微管髮絲，帶各向異性高光與 SpringBone 物理甩動。
- **貓咪特徵捕捉**：前景分離 → 花色校正 → 24×24 Coat Identity Map → 髮絲／貓耳／貓尾同步投影，並提供 0–100 的客觀辨識度分數。
- **中性與多元造型**：男、女、中性三種選項；多套髮型、服裝與主題。
- **語音與對話**：本機語音輸入（whisper.cpp）、全域熱鍵、語音打斷（barge-in）、脣形同步、本機或自選 LLM 連線。
- **每貓長期記憶**：記住名字、喜好、事件與相處點滴，可手動新增、刪除或讓 LLM 整理。

> 實際可用程度依平台與本機環境而異；本儲存庫為桌面版本原始碼，尚未提供已簽署的安裝包。

## 快速開始

需求：macOS（Apple Silicon 建議）、Node.js 20+、npm。

```bash
cd mvp/app
npm install
npm run desktop        # 建置前端後啟動 Electron 桌面應用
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

更完整的第三方位址、著作權與授權原文見各目錄下的 `THIRD_PARTY_NOTICES.md` 與 `LICENSE.txt`。

自有程式碼與原創素材採 **Apache License 2.0**（全文見 [`LICENSE`](./LICENSE)，著作權與第三方元件標示見 [`NOTICE`](./NOTICE)）：可依條款自由使用、修改與散布（含商業用途），散布時請保留授權與 NOTICE 標示。第三方素材與元件維持其各自授權（多為 CC0 1.0 或 MIT），見上表與各目錄的 `THIRD_PARTY_NOTICES.md`、`LICENSE.txt`。Apache-2.0 不授予 CatMaster／LiteSpring 的商標使用權（合理描述來源除外）。

## 致謝

- [Three.js](https://threejs.org/)、[@pixiv/three-vrm](https://github.com/pixiv/three-vrm)、[wLipSync](https://github.com/mrxz/wLipSync)、[whisper.cpp](https://github.com/ggml-org/whisper.cpp)、[Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app)、[Poly Haven](https://polyhaven.com/)
