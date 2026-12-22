// CatMaster v1.2.0（CR-0024）成熟開源 3D 技術棧＋男女雙性別分件素體＋9 大花紋提取＋Kokoro-82M 本機自然 AI 語音
export const STATUS_LABEL = { done: '已整合', ready: '已就緒' };

export const PIPELINE = [
  { name: '男女雙性別 CC0 分件素體與 4 款高訂服飾', tool: 'VRoid CC0（女：千金洋裝／學院西裝；男：學院紳士西裝／英倫暖男開襟）＋獨立 3D 貓耳與 6 節花紋貓尾', license: 'CC0-1.0', status: 'done', note: '支援一鍵男女切換與 4 款獨立分件高訂服飾，男生具俐落短髮＋立體獨立貓耳（無女生雙馬尾），衣服與肢體 100% 分離。' },
  { name: '前景去背貓照 9 大花紋提取與 UV 烘焙', tool: 'catPhotoAnalyzer（玳瑁／賓士／虎斑／三花／重點色／藍貓／純白／黑貓／雙色）＋ 2048px UV 烘焙', license: 'MIT', status: 'done', note: '自動去背景干擾、提取真實毛色／花紋／瞳色與性別搭配服飾，支援高解析 >8MB 手機原照與 HEIC，上傳秒變身並入庫。' },
  { name: '本機自然 AI 神經語音（取代生硬系統語音）', tool: 'Sherpa-ONNX ＋ Kokoro-82M multi-lang v1.0（4 中文女聲＋4 中文男聲＋英文）＋ wLipSync WASM 對嘴', license: 'Apache-2.0 / MIT', status: 'done', note: 'Apple Silicon Mac 本機 <0.8s 產出 24kHz 自然神經語音 WAV，依貓咪性別自動選女聲／男聲並驅動原生母音嘴型；自動保留系統語音回退。' },
  { name: '寶石貓瞳、視線與表情', tool: '@pixiv/three-vrm 3.4 ＋ 寶石多層虹膜重繪 ＋ moeru-ai/airi 眼部表情', license: 'MIT', status: 'done', note: '重繪 1024px 寶石感微貓瞳與雙星芒高光，保留原生 56 表情變形、追視、微跳視與自然眨眼。' },
  { name: '標準骨骼動作庫', tool: '@pixiv/three-vrm-animation ＋ Mesh2Motion 8 動作 .vrma', license: 'MIT / CC0', status: 'done', note: '男女素體全通用 52 骨標準 VRMA（待機／揮手／開心／拍手／說話／點頭／鞠躬／走路），120Hz 絕不轉圈。' },
  { name: '本機免費 AI 對話', tool: '內建 MLX 引擎（Qwen3-VL / Qwen2.5）＋多貓獨立記憶', license: 'Apache-2.0', status: 'ready', note: '一鍵啟停本機免費 AI，每隻貓保有獨立暱稱、性別、個性與最近 10 輪記憶。' },
];
