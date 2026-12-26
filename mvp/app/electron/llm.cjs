// CatMaster CR-0018：AI 對話主行程端（OpenAI-compatible Chat Completions）
// - 設定檔：<userData>/catmaster-ai.json（只存本機）；API key 優先用 Electron safeStorage（macOS 鑰匙圈）加密，絕不回傳給渲染程序、不印到 console。
// - CR-0019：llm:cancel（依 reqId 中斷等待中的請求）；llm:setConfig 可由「啟動本機免費 AI」自動切到 mlx preset。
// - 渲染程序只能送 messages（白名單欄位），端點與 key 只來自設定檔；所有錯誤轉成友善中文，不丟出未捕捉例外。
const path = require('path');
const fs = require('fs');
const { app, safeStorage } = require('electron');

const FILE = () => path.join(app.getPath('userData'), 'catmaster-ai.json');
const PRESET_IDS = ['mlx', 'ollama', 'lmstudio', 'openai', 'xai', 'openrouter', 'custom'];
// CR-0047（v1.21.4）：貓的靈魂（soul）預設主子模式；舊版預設個性字串自動遷移，避免與靈魂語氣打架。
const SOUL_DEFAULT = '主子模式：你是這戶人家的貓老大、主子，使用者是你的奴才（鏟屎官／僕人）。用主人、老大對小弟或奴才的口吻說話：自稱「本喵」「朕」或「老大」，稱呼對方「奴才」「鏟屎官」「人類」。可以高傲、頤指氣使、愛下命令、嫌棄奴才伺候得不夠好，但骨子裡是嘴硬心軟的寵溺；這是貓與奴才的玩笑，不可出現真實辱罵、人身攻擊、歧視、威脅或色情內容。';
const OLD_DEFAULT_PERSONA = '溫柔、好奇、有點撒嬌的貓咪';
const DEFAULTS = { preset: 'mlx', baseUrl: 'http://127.0.0.1:8080/v1', model: 'mlx-community/Qwen3-VL-8B-Instruct-4bit', charName: '', soul: SOUL_DEFAULT, persona: '好奇、聰明、有主見的貓咪', useTraits: true };

function load() {
  try {
    const c = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE(), 'utf8')) };
    if (c.persona === OLD_DEFAULT_PERSONA) c.persona = DEFAULTS.persona;
    if (typeof c.soul !== 'string' || !c.soul.trim()) c.soul = SOUL_DEFAULT;
    return c;
  } catch { return { ...DEFAULTS }; }
}
function save(c) { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); const tmp = FILE() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(c, null, 1), { mode: 0o600 }); fs.renameSync(tmp, FILE()); }
function getKey(c) {
  try { if (c.apiKeyEnc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(c.apiKeyEnc, 'base64')); } catch {}
  return c.apiKey || '';
}
function publicView(c) {
  const { apiKey, apiKeyEnc, ...rest } = c;
  return { ...rest, hasKey: !!(apiKey || apiKeyEnc), keyStorage: apiKeyEnc ? 'keychain' : apiKey ? 'plain' : 'none', presets: PRESET_IDS };
}
function cleanUrl(u) { const s = String(u || '').trim().replace(/\/+$/, ''); if (!/^https?:\/\/[^\s]+$/i.test(s)) return null; return s; }

const inflight = new Map(); // CR-0019：reqId → AbortController
async function request(c, pathname, body, timeoutMs, reqId) {
  const base = cleanUrl(c.baseUrl); if (!base) return { ok: false, code: 'config', error: '還沒設定正確的 baseUrl（需以 http:// 或 https:// 開頭）' };
  const key = getKey(c); const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  if (/openrouter\.ai/i.test(base)) { headers['HTTP-Referer'] = 'https://catmaster.local'; headers['X-Title'] = 'CatMaster'; }
  const ac = new AbortController(); let timedOut = false; const tm = setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs);
  if (reqId) inflight.set(reqId, ac);
  const t0 = Date.now();
  try {
    const res = await fetch(base + pathname, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
    const txt = await res.text(); let j = null; try { j = JSON.parse(txt); } catch {}
    if (!res.ok) {
      const msg = (j && (j.error?.message || j.error || j.detail)) || txt.slice(0, 160);
      const code = res.status === 401 || res.status === 403 ? 'auth' : res.status === 404 ? 'notfound' : res.status === 429 ? 'ratelimit' : 'http';
      const zh = { auth: 'API key 無效或沒有權限（' + res.status + '）', notfound: '找不到端點或模型（404），請確認 baseUrl 與 model', ratelimit: '請求太頻繁或額度不足（429）', http: '伺服器回應錯誤 ' + res.status }[code];
      return { ok: false, code, status: res.status, error: zh + (msg ? '：' + String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 160) : ''), ms: Date.now() - t0 };
    }
    return { ok: true, json: j, ms: Date.now() - t0 };
  } catch (e) {
    const aborted = e && e.name === 'AbortError';
    const cause = String(e?.cause?.code || e?.code || '');
    if (aborted && !timedOut) return { ok: false, code: 'cancelled', error: '已取消' };
    if (aborted) return { ok: false, code: 'timeout', error: '等了 ' + Math.round(timeoutMs / 1000) + ' 秒沒有回應（模型可能還在載入或太慢）' };
    return { ok: false, code: 'offline', error: '連不上 ' + base + (cause ? '（' + cause + '）' : '') + '：本機 LLM 伺服器可能沒有開，或網址打錯' };
  } finally { clearTimeout(tm); if (reqId) inflight.delete(reqId); }
}

function registerLlm(ipcMain) {
  ipcMain.handle('llm:getConfig', () => publicView(load()));
  ipcMain.handle('llm:setConfig', (_e, patch = {}) => {
    const c = load();
    if (PRESET_IDS.includes(patch.preset)) c.preset = patch.preset;
    if (typeof patch.baseUrl === 'string') c.baseUrl = patch.baseUrl.trim().slice(0, 300);
    if (typeof patch.model === 'string') c.model = patch.model.trim().slice(0, 200);
    if (typeof patch.charName === 'string') c.charName = patch.charName.trim().slice(0, 20);
    if (typeof patch.persona === 'string') c.persona = patch.persona.trim().slice(0, 400);
    if (typeof patch.soul === 'string') c.soul = patch.soul.trim().slice(0, 400) || SOUL_DEFAULT;
    if (typeof patch.useTraits === 'boolean') c.useTraits = patch.useTraits;
    if (patch.clearKey === true) { delete c.apiKey; delete c.apiKeyEnc; }
    if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
      const k = patch.apiKey.trim().slice(0, 400); delete c.apiKey; delete c.apiKeyEnc;
      try { if (safeStorage.isEncryptionAvailable()) c.apiKeyEnc = safeStorage.encryptString(k).toString('base64'); else c.apiKey = k; } catch { c.apiKey = k; }
    }
    try { save(c); return { ok: true, config: publicView(c) }; } catch (e) { return { ok: false, error: '無法儲存設定：' + e.message }; }
  });
  ipcMain.handle('llm:test', async () => {
    const c = load(); const r = await request(c, '/models', null, 8000);
    if (!r.ok) return r;
    const ids = Array.isArray(r.json?.data) ? r.json.data.map((m) => m.id).slice(0, 30) : [];
    return { ok: true, models: ids, hasModel: !c.model || ids.length === 0 || ids.includes(c.model), ms: r.ms };
  });
  ipcMain.handle('llm:chat', async (_e, req = {}) => {
    const c = load();
    if (!c.model) return { ok: false, code: 'config', error: '還沒設定 model 名稱' };
    const msgs = Array.isArray(req.messages) ? req.messages.filter((m) => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-24).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })) : [];
    if (!msgs.length) return { ok: false, code: 'config', error: '沒有訊息' };
    const body = { model: c.model, messages: msgs, max_tokens: Math.min(512, Math.max(16, Number(req.maxTokens) || 160)), temperature: Math.min(1.5, Math.max(0, Number(req.temperature ?? 0.7))), stream: false };
    const reqId = typeof req.reqId === 'string' ? req.reqId.slice(0, 64) : null;
    const r = await request(c, '/chat/completions', body, 90000, reqId);
    if (!r.ok) return r;
    const content = r.json?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return { ok: false, code: 'format', error: '回應格式不是 OpenAI Chat Completions' };
    return { ok: true, content, model: r.json?.model || c.model, ms: r.ms, usage: r.json?.usage || null };
  });
}
function registerCancel(ipcMain) { ipcMain.handle('llm:cancel', (_e, { reqId } = {}) => { const ac = inflight.get(String(reqId || '')); if (!ac) return { ok: false }; ac.abort(); return { ok: true }; }); }
module.exports = { registerLlm: (ipcMain) => { registerLlm(ipcMain); registerCancel(ipcMain); }, parseForTest: { cleanUrl } };

