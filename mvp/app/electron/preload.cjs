const { contextBridge, ipcRenderer, webUtils } = require('electron');
// CR-0012：tts(text) → { ok, wav: Uint8Array, voice, ms }（本機系統 TTS，供真實語音對嘴）
// CR-0015：pipeline.*（一鍵生成 3D 貓人：選圖 → 本機管線 → 進度事件 → 讀回 cat_ready.vrm）
// CR-0018：profile.*（記住最後的 VRM／角色）、llm.*（AI 對話；API key 只在主行程，渲染程序拿不到）、setIgnoreMouse（點擊穿透）
// CR-0019：library.*（多貓收藏櫃）、localLlm.*（本機免費 AI 引擎一鍵啟停＋狀態事件）、prefs.*、tts 語音／語速、llm.cancel、onUiCommand（Tray 指令）
// CR-0031：stt.*（本機 whisper.cpp 語音轉寫）、voice.*（全域熱鍵狀態與麥克風權限）、library 記憶（memory:*）、pipeline.pickImages（1–5 張多照投票）
contextBridge.exposeInMainWorld('catmaster', {
  isDesktop: true, platform: process.platform,
  quit: () => ipcRenderer.send('catmaster:quit'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('win:ignoreMouse', !!ignore),
  // CR-0039：按住 3D 貓人拖曳 → 主行程搬動視窗（start 記住游標與視窗起點、move 跟隨游標、end 立即存位置）
  dragWindow: {
    start: () => ipcRenderer.send('win:dragStart'),
    move: () => ipcRenderer.send('win:dragMove'),
    end: () => ipcRenderer.send('win:dragEnd'),
  },
  tts: (text, opts = {}) => ipcRenderer.invoke('catmaster:tts', { text, voice: opts.voice, rate: opts.rate, gender: opts.gender, ageStage: opts.ageStage }),
  listVoices: () => ipcRenderer.invoke('tts:listVoices'),
  onUiCommand: (cb) => { const h = (_e, c) => cb(c); ipcRenderer.on('ui:command', h); return () => ipcRenderer.removeListener('ui:command', h); },
  reportUiState: (s) => ipcRenderer.send('ui:state', s || {}),
  // CR-0044（v1.21.0）：V2 藍圖外部連結（主行程只允許 CatMaster 專案網址）與貓人分享卡存檔
  openExternal: (url) => ipcRenderer.invoke('catmaster:openExternal', { url }),
  saveShareCard: (opts = {}) => ipcRenderer.invoke('catmaster:saveShareCard', { dataUrl: opts.dataUrl, suggestedName: opts.suggestedName }),
  library: {
    list: (opts = {}) => ipcRenderer.invoke('library:list', { thumbs: opts.thumbs !== false }),
    select: (id) => ipcRenderer.invoke('library:select', { id }),
    update: (id, patch = {}) => ipcRenderer.invoke('library:update', { id, nickname: patch.nickname, persona: patch.persona, soul: patch.soul, gender: patch.gender, palette: patch.palette }),
    remove: (id) => ipcRenderer.invoke('library:remove', { id }),
    scanBuiltins: () => ipcRenderer.invoke('library:scanBuiltins'),
    addPhotoCat: (opts) => ipcRenderer.invoke('library:addPhotoCat', opts || {}),
    getChat: (id) => ipcRenderer.invoke('library:getChat', { id }),
    saveChat: (id, history) => ipcRenderer.invoke('library:saveChat', { id, history }),
    // CR-0031：每貓長期結構化記憶（主人稱呼／喜好／事件），可檢視、新增、刪除、清空
    memory: {
      get: (id) => ipcRenderer.invoke('memory:get', { id }),
      add: (id, facts) => ipcRenderer.invoke('memory:add', { id, facts }),
      remove: (id, factId) => ipcRenderer.invoke('memory:remove', { id, factId }),
      clear: (id) => ipcRenderer.invoke('memory:clear', { id }),
    },
  },
  localLlm: {
    status: () => ipcRenderer.invoke('localLlm:status'),
    start: () => ipcRenderer.invoke('localLlm:start'),
    stop: () => ipcRenderer.invoke('localLlm:stop'),
    onStatus: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('localLlm:status', h); return () => ipcRenderer.removeListener('localLlm:status', h); },
  },
  prefs: { get: () => ipcRenderer.invoke('prefs:get'), set: (patch) => ipcRenderer.invoke('prefs:set', patch || {}) },
  // CR-0048（v1.21.5）：自動更新（檢查／下載／狀態；設定存 prefs.autoUpdate）
  updater: {
    get: () => ipcRenderer.invoke('update:get'),
    setEnabled: (enabled) => ipcRenderer.invoke('update:setEnabled', { enabled: !!enabled }),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onStatus: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('update:status', h); return () => ipcRenderer.removeListener('update:status', h); },
  },
  // CR-0031：本機語音輸入（whisper.cpp）。wav 為 16 kHz 單聲道 16-bit WAV 位元組；音訊只交給本機主行程暫存轉寫，不上傳。
  stt: {
    status: () => ipcRenderer.invoke('stt:status'),
    transcribe: (wav, opts = {}) => ipcRenderer.invoke('stt:transcribe', { wav, language: opts.language || 'zh', prompt: opts.prompt, timeoutMs: opts.timeoutMs }),
    cancel: () => ipcRenderer.invoke('stt:cancel'),
  },
  voice: {
    status: () => ipcRenderer.invoke('voice:status'),
    ensureMic: () => ipcRenderer.invoke('voice:ensureMic'),
  },
  pipeline: {
    check: () => ipcRenderer.invoke('pipeline:check'),
    pickImage: (opts = {}) => ipcRenderer.invoke('pipeline:pickImage', { mode: opts.mode }),
    pickImages: (opts = {}) => ipcRenderer.invoke('pipeline:pickImages', { mode: opts.mode, max: opts.max || 5 }),
    selftestImage: () => ipcRenderer.invoke('pipeline:selftestImage'),
    run: (imagePath, opts = {}) => ipcRenderer.invoke('pipeline:run', { imagePath, reuse3d: opts.reuse3d, inputType: opts.inputType, gender: opts.gender, nickname: opts.nickname }),
    cancel: () => ipcRenderer.invoke('pipeline:cancel'),
    readResult: () => ipcRenderer.invoke('pipeline:readResult'),
    onProgress: (cb) => { const h = (_e, ev) => cb(ev); ipcRenderer.on('pipeline:progress', h); return () => ipcRenderer.removeListener('pipeline:progress', h); },
  },
  profile: {
    get: () => ipcRenderer.invoke('profile:get'),
    readLastVrm: () => ipcRenderer.invoke('profile:readLastVrm'),
    rememberVrmFile: (file) => { try { const p = webUtils.getPathForFile(file); return ipcRenderer.invoke('profile:rememberVrmFile', { path: p }); } catch { return Promise.resolve({ ok: false }); } },
    setCharacter: (patch) => ipcRenderer.invoke('profile:setCharacter', patch || {}),
  },
  llm: {
    getConfig: () => ipcRenderer.invoke('llm:getConfig'),
    setConfig: (patch) => ipcRenderer.invoke('llm:setConfig', patch || {}),
    test: () => ipcRenderer.invoke('llm:test'),
    chat: (req) => ipcRenderer.invoke('llm:chat', req || {}),
    cancel: (reqId) => ipcRenderer.invoke('llm:cancel', { reqId }),
  },
});

