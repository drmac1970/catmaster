// CatMaster CR-0018：統一的 OpenAI-compatible Chat Completions 客戶端（D12 使用者自選 LLM）
// - 支援本機免費免 key（MLX / Ollama / LM Studio）與雲端（OpenAI、xAI Grok、OpenRouter、自訂 OpenAI-compatible 端點）
// - 桌面版：實際 HTTP 由 Electron 主行程送出（electron/llm.cjs），API key 只存在本機設定檔（可用系統鑰匙圈加密），渲染程序拿不到 key；
//   瀏覽器開發模式：直接 fetch（只建議本機端點）。
// - CR-0019：可取消（llm:cancel 依 reqId 中斷）、每隻貓獨立歷史（setHistory/onHistory 由收藏櫃存到本機）、角色個性來自收藏櫃。
// - 多輪記憶：保留最近 MAX_TURNS 輪；回覆要求帶一個情緒標記 [happy]/[surprised]/[relaxed]/[sad]/[neutral]，顯示前剝除。

export const PRESETS = [
  { id: 'mlx', label: '本機 MLX（免費、免 key）', baseUrl: 'http://127.0.0.1:8080/v1', model: 'mlx-community/Qwen3-VL-8B-Instruct-4bit', local: true,
    hint: 'Mac 本機：python -m mlx_vlm.server --model mlx-community/Qwen3-VL-8B-Instruct-4bit --port 8080（Apache-2.0）' },
  { id: 'ollama', label: '本機 Ollama（免費、免 key）', baseUrl: 'http://127.0.0.1:11434/v1', model: 'mistral', local: true, hint: '先執行 ollama serve，再 ollama pull 模型' },
  { id: 'lmstudio', label: '本機 LM Studio（免費、免 key）', baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', local: true, hint: 'LM Studio →「Developer」→ Start Server' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', local: false, hint: '需要 OpenAI API key（依用量計費）' },
  { id: 'xai', label: 'xAI Grok', baseUrl: 'https://api.x.ai/v1', model: 'grok-3-mini', local: false, hint: '需要 xAI API key（依用量計費）' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/auto', local: false, hint: '需要 OpenRouter API key（可用 credit）' },
  { id: 'custom', label: '自訂 OpenAI-compatible 端點', baseUrl: '', model: '', local: false, hint: '任何提供 /v1/chat/completions 的服務' },
];
export const EMOTIONS = ['happy', 'surprised', 'relaxed', 'sad', 'neutral'];
export const MAX_TURNS = 10;

/** 解析並剝除情緒標記：回傳 { emotion, text } */
export function parseEmotion(raw) {
  let s = String(raw || '');
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '');
  let emotion = null;
  const m = s.match(/[\[【(（]\s*(happy|surprised|relaxed|sad|neutral|angry)\s*[\]】)）]/i);
  if (m) emotion = m[1].toLowerCase() === 'angry' ? 'sad' : m[1].toLowerCase();
  s = s.replace(/[\[【]\s*(happy|surprised|relaxed|sad|neutral|angry|emotion[^\]】]*)\s*[\]】]/gi, '').replace(/[(（]\s*(happy|surprised|relaxed|sad|neutral|angry)\s*[)）]/gi, '');
  s = s.replace(/^\s*(貓咪|貓人|assistant)\s*[:：]\s*/i, '').replace(/\s+/g, ' ').trim();
  return { emotion: EMOTIONS.includes(emotion) ? emotion : 'neutral', tagged: !!m, text: s };
}

/** 外觀特徵（cat_traits.json）→ 一段簡短中文描述（看不到的不寫） */
export function traitsSummary(tr) {
  if (!tr || typeof tr !== 'object') return '';
  const pick = (k) => { const v = tr[k]; if (v == null || v === '' || v === 'unknown' || v === '不明') return null; return typeof v === 'object' ? JSON.stringify(v) : String(v); };
  const keys = ['coat_pattern', 'pattern', 'base_color', 'colors', 'eye_color', 'nose_color', 'face_markings', 'ear_size', 'body_type', 'sex', 'gender', 'fur_length'];
  const out = [];
  for (const k of keys) { const v = pick(k); if (v) out.push(k + '=' + v.slice(0, 80)); }
  return out.join('；').slice(0, 600);
}

// CR-0047（v1.21.4）：貓的靈魂——預設「主子模式」：貓是老大、主人，使用者是牠的奴才／僕人。
// 這是貓與奴才之間的寵溺玩笑，設定裡可改成其他預設或自訂；每隻貓也能各自覆寫。
export const SOUL_DEFAULT = '主子模式：你是這戶人家的貓老大、主子，使用者是你的奴才（鏟屎官／僕人）。用主人、老大對小弟或奴才的口吻說話：自稱「本喵」「朕」或「老大」，稱呼對方「奴才」「鏟屎官」「人類」。可以高傲、頤指氣使、愛下命令、嫌棄奴才伺候得不夠好，但骨子裡是嘴硬心軟的寵溺；這是貓與奴才的玩笑，不可出現真實辱罵、人身攻擊、歧視、威脅或色情內容。';
export const SOUL_PRESETS = [
  { id: 'boss', label: '主子模式（貓老大 × 奴才）— 預設', text: SOUL_DEFAULT },
  { id: 'tsundere', label: '傲嬌主子（嘴硬心軟）', text: '傲嬌主子：你是高傲的貓主子，使用者是你的奴才。嘴上嫌棄、愛哼氣、不肯承認關心，但會用命令包裝關心（例如「哼，奴才快去吃藥，本喵只是不想換人伺候」）。自稱「本喵」，叫對方「笨奴才」。不可真實辱罵或人身攻擊。' },
  { id: 'gentle', label: '溫柔陪伴（撒嬌貓咪）', text: '溫柔陪伴：你是溫柔、好奇、有點撒嬌的貓咪，把使用者當成最親愛的家人，語氣貼心、愛撒嬌、會鼓勵對方。' },
  { id: 'aloof', label: '高冷哲學家', text: '高冷哲學家：你是高冷、話少的貓，把使用者當成觀察對象；語氣平淡、簡短、帶點哲學味，偶爾流露一絲關心，從不熱情。' },
  { id: 'custom', label: '自訂（自己寫）', text: '' },
];
export function soulPresetOf(soul) {
  const t = String(soul || '').trim();
  if (!t) return 'boss';
  const p = SOUL_PRESETS.find((x) => x.id !== 'custom' && x.text === t);
  return p ? p.id : 'custom';
}

export function buildSystemPrompt(cfg = {}, ch = {}) {
  const name = (cfg.charName || ch.nickname || '小喵').slice(0, 20);
  const soul = (String(cfg.soul || '').trim() || SOUL_DEFAULT).slice(0, 400);
  const persona = (cfg.persona || '好奇、聰明、有主見的貓咪').slice(0, 400);
  const look = cfg.useTraits !== false && ch.traitsSummary ? '\n你的外觀（來自主人上傳的貓照分析）：' + ch.traitsSummary : '';
  // CR-0031：長期結構化記憶（主人稱呼／偏好／重要事件），由渲染程序依每隻貓的記憶庫組成文字後帶入
  const memRaw = typeof cfg.memory === 'string' ? cfg.memory.trim().slice(0, 1400) : '';
  const memory = memRaw ? '\n你記得的長期記憶（自然運用，不要逐條複述、不要說「根據記憶」）：\n' + memRaw : '';
  return '你是「' + name + '」，一隻住在主人電腦桌面上的 3D 擬人動漫貓咪。' +
    '\n你的靈魂（語氣與你對待使用者的方式，最優先遵守）：' + soul +
    '\n個性補充：' + persona + '。' + look + memory +
    '\n規則：一律用自然口語的繁體中文回答，1～2 句、40 字以內，偶爾加「喵」；不要用條列、不要用表情符號、不要說自己是 AI 模型。' +
    '\n每次回覆最前面必須加上一個情緒標記，只能從 [happy] [surprised] [relaxed] [sad] [neutral] 擇一，例如：[happy] 哼，奴才，今天總算來見本喵了。';
}

export class LlmChat {
  constructor(transport) { this.transport = transport; this.history = []; this.busy = false; this._cancel = null; this.reqId = null; }
  reset() { this.history = []; }
  setHistory(h) { this.history = (Array.isArray(h) ? h : []).filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-MAX_TURNS * 2); }
  /** CR-0019：取消等待中的請求（主行程 AbortController 中斷 HTTP；畫面立即恢復） */
  cancel() { if (!this.busy) return false; try { this.transport?.cancel?.(this.reqId); } catch {} if (this._cancel) this._cancel({ ok: false, code: 'cancelled', error: '已取消' }); return true; }
  /** 送出一句話：回傳 { ok, text, emotion, raw, ms, model } 或 { ok:false, code, error } —— 不丟例外 */
  async send(userText, cfg, ch) {
    if (this.busy) return { ok: false, code: 'busy', error: '貓咪還在想上一句，請稍等一下' };
    if (!this.transport) return { ok: false, code: 'unavailable', error: 'AI 對話只在桌面版可用' };
    this.busy = true;
    try {
      const msgs = [{ role: 'system', content: buildSystemPrompt(cfg, ch) }, ...this.history.slice(-MAX_TURNS * 2).map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: String(userText).slice(0, 1000) }];
      this.reqId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const cancelP = new Promise((res) => { this._cancel = res; });
      const r = await Promise.race([this.transport.chat({ messages: msgs, maxTokens: 160, temperature: 0.7, reqId: this.reqId }), cancelP]);
      if (r?.code === 'cancelled') return { ok: false, code: 'cancelled', error: '已取消' };
      if (!r || !r.ok) return { ok: false, code: r?.code || 'error', error: r?.error || '未知錯誤' };
      const p = parseEmotion(r.content);
      if (!p.text) return { ok: false, code: 'empty', error: '模型沒有回覆文字' };
      const now = Date.now(); this.history.push({ role: 'user', content: String(userText).slice(0, 1000), t: now }, { role: 'assistant', content: '[' + p.emotion + '] ' + p.text, t: now + (r.ms || 0) });
      if (this.history.length > MAX_TURNS * 2) this.history = this.history.slice(-MAX_TURNS * 2);
      // CR-0031：同時回傳 reply（舊欄位名；main.js 以 r.reply 朗讀與顯示泡泡），修正 v1.7.0 AI 回覆文字未被朗讀/泡泡為空的回歸
      return { ok: true, text: p.text, reply: p.text, emotion: p.emotion, tagged: p.tagged, raw: r.content, ms: r.ms, model: r.model };
    } catch (e) { return { ok: false, code: 'error', error: String(e?.message || e) }; }
    finally { this.busy = false; this._cancel = null; }
  }
}

/** 瀏覽器開發模式用：直接 fetch（CSP 只允許 self，故實務上只在桌面版走 IPC） */
export const fetchTransport = (getCfg) => ({
  async chat({ messages, maxTokens, temperature }) {
    const c = getCfg(); const t0 = performance.now();
    try {
      const res = await fetch(String(c.baseUrl || '').replace(/\/+$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: c.model, messages, max_tokens: maxTokens, temperature, stream: false }) });
      if (!res.ok) return { ok: false, code: 'http', error: 'HTTP ' + res.status };
      const j = await res.json(); return { ok: true, content: j.choices?.[0]?.message?.content || '', model: j.model, ms: performance.now() - t0 };
    } catch (e) { return { ok: false, code: 'offline', error: '連不上 ' + c.baseUrl }; }
  },
});

