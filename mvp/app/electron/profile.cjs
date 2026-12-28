// CatMaster CR-0018/0019/0022（v1.0.0）：多貓收藏櫃與偏好管理（userData/catmaster-profile.json）
// - 既有可可／賓賓／橘子無縫升級為 VRoid CC0 分件素體＋獨立貓尾＋對應毛色瞳色服飾（完整保留暱稱、個性、縮圖與獨立對話記憶）。
// - 支援「匯入新貓咪照片」即時提取毛色秒生分件素體，也相容使用者手動匯入的自備標準分件 VRM。
// - library:remove 只把貓咪移出清單，絕不刪除磁碟上的任何原始檔案。
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { app, nativeImage } = require('electron');

const FILE = () => path.join(app.getPath('userData'), 'catmaster-profile.json');
const HOME = require('os').homedir();
const MAX_CHAT_MSGS = 20;

function load() { try { return JSON.parse(fs.readFileSync(FILE(), 'utf8')); } catch { return {}; } }
function save(p) {
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  const tmp = FILE() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(p, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, FILE());
}

function readTraits(out) {
  try {
    const d = path.join(out, '00_cat2anime');
    const tr = JSON.parse(fs.readFileSync(path.join(d, 'cat_traits.json'), 'utf8'));
    let gender = null;
    try { gender = JSON.parse(fs.readFileSync(path.join(d, 'prompt.json'), 'utf8')).gender || null; } catch {}
    const { _source, ...rest } = tr;
    return { traits: rest, gender };
  } catch { return { traits: null, gender: null }; }
}

function runInfo(out) {
  let photo = null, char2d = null;
  try {
    const r = JSON.parse(fs.readFileSync(path.join(out, 'pipeline_report.json'), 'utf8'));
    if (r.photo && fs.existsSync(r.photo)) photo = r.photo;
    else if (r.input_type !== 'photo' && r.input && fs.existsSync(r.input)) char2d = r.input;
  } catch {}
  const c = path.join(out, '00_cat2anime', 'character.png');
  if (fs.existsSync(c)) char2d = c;
  return { photo, char2d };
}

const PATTERN_ZH = { tortoiseshell: '玳瑁', calico: '三花', tuxedo: '賓士（黑白）', bicolor: '雙色', tabby: '虎斑', solid: '純色', colorpoint: '重點色', van: '梵色' };
const COLOR_ZH = { orange: '橘', ginger: '橘', white: '白', black: '黑', brown: '棕', cream: '奶油', gray: '灰', grey: '灰', blue: '藍灰', silver: '銀' };
function coatSummary(tr) {
  if (!tr) return '';
  let pat = PATTERN_ZH[tr.pattern] || '';
  if (tr.pattern === 'bicolor' && Array.isArray(tr.coat_colors)) pat = tr.coat_colors.map((c) => COLOR_ZH[c.name] || '').join('') + '雙色';
  const fur = tr.fur_length === 'long' ? '長毛' : tr.fur_length === 'short' ? '短毛' : '';
  const eye = tr.eye_color && tr.eye_color !== 'unknown' ? '・' + ({ green: '綠', yellow: '黃', blue: '藍', amber: '琥珀', orange: '橘', brown: '棕' }[tr.eye_color] || tr.eye_color) + '眼' : '';
  return (pat + fur + eye).slice(0, 30);
}

function newId() { return 'cat_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'); }
function sameFile(a, b) {
  if (!a || !b) return false;
  try { return path.resolve(a) === path.resolve(b); } catch { return false; }
}

function inferPaletteKey(cat) {
  if (cat.paletteKey) return cat.paletteKey;
  const hay = `${cat.id || ''} ${cat.runName || ''} ${cat.nickname || ''} ${cat.coat || ''}`.toLowerCase();
  if (/cocoa|可可|photo1|tortoiseshell|玳瑁/.test(hay)) return 'cocoa';
  if (/binbin|賓賓|photo2|tuxedo|賓士/.test(hay)) return 'binbin';
  if (/orange|橘子|photo4|ginger|橘/.test(hay)) return 'orange';
  return 'orange';
}

function isModularCat(cat) {
  if (!cat) return true;
  if (cat.renderMode === 'external') return false;
  if (cat.renderMode === 'modular') return true;
  // CR-0022：舊單體 pipeline/builtin 貓人自動升級使用 CC0 分件素體＋對應配色；僅使用者手動匯入外部 VRM 維持 external
  return cat.source !== 'manual';
}

function upsertCat(p, info, { makeCurrent = true } = {}) {
  p.cats = Array.isArray(p.cats) ? p.cats : [];
  const now = new Date().toISOString();
  let cat = info.id ? p.cats.find((c) => c.id === info.id) : null;
  if (!cat && info.vrmPath) cat = p.cats.find((c) => c.vrmPath && sameFile(c.vrmPath, info.vrmPath));
  if (!cat && info.paletteKey && info.source === 'builtin') {
    cat = p.cats.find((c) => c.paletteKey === info.paletteKey || (info.runName && c.runName === info.runName));
  }
  if (!cat) {
    cat = {
      id: info.id || newId(),
      nickname: '',
      vrmPath: info.vrmPath || null,
      photoPath: null,
      photoPaths: [],
      char2dPath: null,
      gender: null,
      traits: null,
      coat: '',
      persona: '',
      source: info.source || 'builtin',
      renderMode: info.renderMode || (info.source === 'manual' ? 'external' : 'modular'),
      paletteKey: info.paletteKey || null,
      palette: info.palette || null,
      createdAt: now,
      lastUsedAt: null,
    };
    p.cats.push(cat);
  }
  if (info.nickname) cat.nickname = String(info.nickname).trim().slice(0, 20);
  if (info.vrmPath && !cat.vrmPath) cat.vrmPath = info.vrmPath;
  if (info.photoPath) cat.photoPath = info.photoPath;
  // CR-0031：多張貓照（1–5 張）全部保留在本機收藏櫃，原檔不動、不複製
  if (Array.isArray(info.photoPaths)) {
    const ps = info.photoPaths.filter((f) => typeof f === 'string' && f).slice(0, 5);
    if (ps.length) { cat.photoPaths = ps; if (!cat.photoPath) cat.photoPath = ps[0]; }
  }
  if (cat.photoPath && !Array.isArray(cat.photoPaths)) cat.photoPaths = [cat.photoPath];
  if (cat.photoPath && Array.isArray(cat.photoPaths) && !cat.photoPaths.includes(cat.photoPath)) cat.photoPaths.unshift(cat.photoPath);
  if (info.char2dPath) cat.char2dPath = info.char2dPath;
  if (info.gender) cat.gender = info.gender;
  if (info.traits) { cat.traits = info.traits; cat.coat = coatSummary(info.traits) || cat.coat; }
  if (info.coat && !cat.coat) cat.coat = info.coat;
  if (info.persona && !cat.persona) cat.persona = info.persona;
  if (info.runName) cat.runName = info.runName;
  if (info.paletteKey) cat.paletteKey = info.paletteKey;
  if (info.palette) cat.palette = info.palette;
  if (info.renderMode) cat.renderMode = info.renderMode;
  if (makeCurrent) { p.currentCatId = cat.id; cat.lastUsedAt = now; }
  return cat;
}

function rememberResult(r, opts = {}) {
  try {
    if (!r || !r.final_vrm || !fs.existsSync(r.final_vrm)) return;
    const out = path.dirname(r.final_vrm); const t = readTraits(out); const ri = runInfo(out);
    const p = load();
    p.lastVrm = { path: r.final_vrm, md5: r.md5 || null, source: 'pipeline', out, savedAt: new Date().toISOString() };
    p.character = { nickname: String(opts.nickname || '').trim().slice(0, 20), genderPref: opts.gender || 'auto', gender: t.gender, traits: t.traits, photo: opts.image ? path.basename(opts.image) : null };
    const photoPath = ri.photo || (opts.image && fs.existsSync(opts.image) && opts.inputType === 'photo' ? opts.image : null);
    upsertCat(p, { vrmPath: r.final_vrm, photoPath, char2dPath: ri.char2d || (opts.inputType !== 'photo' ? opts.image : null), gender: t.gender, traits: t.traits, nickname: opts.nickname, source: 'pipeline', runName: path.basename(out) });
    save(p);
  } catch (e) { console.warn('[profile] 無法記住結果：', e.message); }
}

const BUILTINS = [
  { id: 'builtin_cocoa', paletteKey: 'cocoa', run: 'E2E_photo1_CR0017b', nickname: '可可', coat: '玳瑁短毛・綠眼', gender: 'female', persona: '優雅又愛撒嬌，偶爾傲嬌、嘴硬心軟' },
  { id: 'builtin_binbin', paletteKey: 'binbin', run: 'E2E_photo2_CR0017', nickname: '賓賓', coat: '賓士黑白・綠眼', gender: 'male', persona: '紳士派、好奇心旺盛，喜歡陪主人工作' },
  { id: 'builtin_orange', paletteKey: 'orange', run: 'E2E_photo4_CR0018', nickname: '橘子', coat: '橘白雙色・琥珀眼', gender: 'female', persona: '愛曬太陽、貪吃又超黏人，個性溫暖' },
];

function runsDirs() {
  return [process.env.CATMASTER_3D_ROOT && path.join(process.env.CATMASTER_3D_ROOT, 'pipeline', 'runs'), path.join(HOME, 'CatMaster-3d', 'pipeline', 'runs')].filter(Boolean);
}

function scanBuiltins(p) {
  const added = [], found = [];
  for (const b of BUILTINS) {
    let vrm = null, t = { traits: null, gender: b.gender }, ri = { photo: null, char2d: null };
    for (const rd of runsDirs()) {
      const cand = path.join(rd, b.run, 'cat_ready.vrm');
      if (fs.existsSync(cand)) {
        vrm = cand;
        const out = path.dirname(cand);
        t = readTraits(out);
        ri = runInfo(out);
        break;
      }
    }
    const existed = (p.cats || []).some((c) => c.id === b.id || c.paletteKey === b.paletteKey || c.runName === b.run || (vrm && sameFile(c.vrmPath, vrm)));
    const cat = upsertCat(p, {
      id: existed ? undefined : b.id,
      vrmPath: vrm,
      photoPath: ri.photo,
      char2dPath: ri.char2d,
      gender: t.gender || b.gender,
      traits: t.traits,
      coat: b.coat,
      source: 'builtin',
      renderMode: 'modular',
      paletteKey: b.paletteKey,
      runName: b.run,
      nickname: existed ? null : b.nickname,
      persona: b.persona,
    }, { makeCurrent: false });
    found.push(cat.id);
    if (!existed) added.push(cat.id);
  }
  return { added, found };
}

function initLibrary(p) {
  p.cats = Array.isArray(p.cats) ? p.cats : [];
  let changed = false;
  if (!p.libraryInit) {
    if (p.lastVrm?.path && fs.existsSync(p.lastVrm.path)) {
      const out = p.lastVrm.out || path.dirname(p.lastVrm.path);
      const ri = p.lastVrm.source === 'pipeline' ? runInfo(out) : {};
      upsertCat(p, { vrmPath: p.lastVrm.path, photoPath: ri.photo, char2dPath: ri.char2d, gender: p.character?.gender, traits: p.character?.traits, nickname: p.character?.nickname, source: p.lastVrm.source || 'manual', runName: path.basename(out) });
    }
    if (p.cats.length < 3) scanBuiltins(p);
    p.libraryInit = true;
    changed = true;
  } else if (p.cats.length === 0) {
    scanBuiltins(p);
    changed = true;
  }
  // CR-0022 無縫升級既有 cats[] 的 paletteKey 與 renderMode
  for (const c of p.cats) {
    if (!c.paletteKey && isModularCat(c)) {
      c.paletteKey = inferPaletteKey(c);
      changed = true;
    }
  }
  return changed;
}

const thumbCache = new Map();
function thumbOf(file) {
  if (!file) return null;
  try {
    const st = fs.statSync(file);
    const key = file + ':' + st.mtimeMs;
    if (thumbCache.has(key)) return thumbCache.get(key);
    if (st.size > 30 * 1024 * 1024) return null;
    let img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return null;
    const s = img.getSize();
    if (s.height > 192) img = img.resize({ height: 192, quality: 'good' });
    const url = img.toDataURL();
    thumbCache.set(key, url);
    return url;
  } catch { return null; }
}

function publicCat(c, cur) {
  const modular = isModularCat(c);
  const exists = modular ? true : Boolean(c.vrmPath && fs.existsSync(c.vrmPath));
  return {
    id: c.id,
    nickname: c.nickname || '',
    gender: c.gender || null,
    coat: c.coat || '',
    persona: c.persona || '',
    soul: c.soul || '',
    source: c.source,
    renderMode: modular ? 'modular' : 'external',
    paletteKey: modular ? (c.paletteKey || inferPaletteKey(c)) : null,
    palette: c.palette || null,
    photoPath: c.photoPath || null,
    photoPaths: Array.isArray(c.photoPaths) && c.photoPaths.length ? c.photoPaths.slice(0, 5) : (c.photoPath ? [c.photoPath] : []),
    memoryCount: Array.isArray(c.memory) ? c.memory.length : 0,
    runName: c.runName || null,
    exists,
    current: c.id === cur,
    createdAt: c.createdAt,
    lastUsedAt: c.lastUsedAt,
  };
}

function cleanHistory(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_CHAT_MSGS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 800) }));
}

// CR-0040：視窗位置統一用 {x,y,width,height}（相容舊版 w/h）
function normalizeBounds(b) {
  if (!b || typeof b.x !== 'number' || typeof b.y !== 'number') return null;
  const width = Math.round(b.width ?? b.w), height = Math.round(b.height ?? b.h);
  if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  return { x: Math.round(b.x), y: Math.round(b.y), width, height };
}
const DEFAULT_PREFS = { voice: { name: 'auto', rate: 190, muted: false }, idle: { enabled: true }, alwaysOnTop: true, clickThrough: true, autoUpdate: true, windowBounds: null };
function getPrefs(p) {
  const pr = p?.prefs || {};
  return {
    voice: { ...DEFAULT_PREFS.voice, ...(pr.voice || {}) },
    idle: { ...DEFAULT_PREFS.idle, ...(pr.idle || {}) },
    alwaysOnTop: pr.alwaysOnTop !== false,
    clickThrough: pr.clickThrough !== false,
    autoUpdate: pr.autoUpdate !== false, // CR-0048：預設開啟自動更新
    windowBounds: normalizeBounds(pr.windowBounds),
  };
}

function setPrefs(patch = {}) {
  const p = load(); const cur = getPrefs(p);
  if (patch.voice) {
    if (typeof patch.voice.name === 'string') cur.voice.name = patch.voice.name.slice(0, 80);
    if (typeof patch.voice.rate === 'number') cur.voice.rate = Math.max(120, Math.min(280, Math.round(patch.voice.rate)));
    if (typeof patch.voice.muted === 'boolean') cur.voice.muted = patch.voice.muted;
  }
  if (patch.idle && typeof patch.idle.enabled === 'boolean') cur.idle.enabled = patch.idle.enabled;
  if (typeof patch.alwaysOnTop === 'boolean') cur.alwaysOnTop = patch.alwaysOnTop;
  if (typeof patch.clickThrough === 'boolean') cur.clickThrough = patch.clickThrough;
  if (typeof patch.autoUpdate === 'boolean') cur.autoUpdate = patch.autoUpdate;
  if (patch.windowBounds && typeof patch.windowBounds.x === 'number' && typeof patch.windowBounds.y === 'number') {
    cur.windowBounds = normalizeBounds(patch.windowBounds);
  }
  p.prefs = cur; save(p); return cur;
}

// CR-0031：每隻貓的長期結構化記憶（存於 catmaster-profile.json 的 p.memory[catId]，與收藏櫃同進退）
const MEMORY_KINDS = ['owner', 'preference', 'dislike', 'catName', 'persona', 'event', 'fact'];
const MAX_MEMORY = 80;
function cleanMemory(arr, max = MAX_MEMORY) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set(); const out = [];
  for (const f of arr) {
    if (!f || typeof f !== 'object') continue;
    const text = String(f.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!text) continue;
    const key = text.replace(/[，。,.!?！？、\s]/g, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: typeof f.id === 'string' && f.id ? f.id.slice(0, 40) : 'm_' + crypto.randomBytes(4).toString('hex'),
      kind: MEMORY_KINDS.includes(f.kind) ? f.kind : 'fact',
      text,
      source: ['user', 'chat', 'manual', 'llm'].includes(f.source) ? f.source : 'chat',
      createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
    });
    if (out.length >= Math.max(1, max)) break;
  }
  return out;
}
function memId() { return 'm_' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'); }

function registerProfile(ipcMain) {
  ipcMain.handle('profile:get', () => {
    const p = load(); const inited = initLibrary(p); if (inited) save(p);
    const lv = p.lastVrm;
    return {
      ok: true,
      lastVrm: lv ? { ...lv, exists: Boolean(lv.path && fs.existsSync(lv.path)), name: lv.path ? path.basename(lv.path) : null } : null,
      character: p.character || null,
      currentCatId: p.currentCatId || null,
      catCount: (p.cats || []).length,
      prefs: getPrefs(p),
    };
  });
  ipcMain.handle('profile:readLastVrm', () => {
    const lv = load().lastVrm;
    if (!lv || !lv.path || !/\.(vrm|glb)$/i.test(lv.path) || !fs.existsSync(lv.path)) return { ok: false, error: '沒有可用的上次 VRM' };
    return { ok: true, name: path.basename(path.dirname(lv.path)) + '/' + path.basename(lv.path), bytes: fs.readFileSync(lv.path) };
  });
  ipcMain.handle('profile:rememberVrmFile', (_e, { path: fp } = {}) => {
    const rp = path.resolve(String(fp || ''));
    if (!/\.(vrm|glb)$/i.test(rp) || !fs.existsSync(rp)) return { ok: false };
    const pr = load();
    pr.lastVrm = { path: rp, md5: null, source: 'manual', savedAt: new Date().toISOString() };
    pr.character = { ...(pr.character || {}), traits: null, gender: null };
    const ri = runInfo(path.dirname(rp)); const t = readTraits(path.dirname(rp));
    const cat = upsertCat(pr, {
      vrmPath: rp, photoPath: ri.photo, char2dPath: ri.char2d,
      gender: t.gender, traits: t.traits, source: 'manual', renderMode: 'external',
      nickname: path.basename(rp).replace(/\.(vrm|glb)$/i, '').slice(0, 20),
    });
    save(pr); return { ok: true, catId: cat.id };
  });
  ipcMain.handle('profile:setCharacter', (_e, patch = {}) => {
    const pr = load(); pr.character = pr.character || {};
    if (typeof patch.nickname === 'string') pr.character.nickname = patch.nickname.trim().slice(0, 20);
    save(pr); return { ok: true, character: pr.character };
  });

  // ---- CR-0019/0022：多貓收藏櫃 ----
  ipcMain.handle('library:list', (_e, { thumbs = true } = {}) => {
    const p = load(); const inited = initLibrary(p); if (inited) save(p);
    const cats = (p.cats || []).map((c) => ({
      ...publicCat(c, p.currentCatId),
      thumb: thumbs ? thumbOf(c.char2dPath) || thumbOf(c.photoPath) : null,
      photoThumb: thumbs && c.char2dPath ? thumbOf(c.photoPath) : null,
    }));
    return { ok: true, cats, currentId: p.currentCatId || null, autoImported: inited };
  });

  ipcMain.handle('library:select', (_e, { id } = {}) => {
    const p = load(); const cat = (p.cats || []).find((c) => c.id === id);
    if (!cat) return { ok: false, error: '收藏櫃裡找不到這隻貓' };
    const t0 = Date.now();
    const modular = isModularCat(cat);
    let bytes = null;
    if (!modular) {
      if (!cat.vrmPath || !/\.(vrm|glb)$/i.test(cat.vrmPath) || !fs.existsSync(cat.vrmPath)) {
        return { ok: false, error: '找不到這隻貓的 VRM 檔（可能已被移動或刪除）：' + cat.vrmPath };
      }
      bytes = fs.readFileSync(cat.vrmPath);
    }
    p.currentCatId = cat.id;
    cat.lastUsedAt = new Date().toISOString();
    if (cat.vrmPath) p.lastVrm = { path: cat.vrmPath, md5: null, source: cat.source, out: path.dirname(cat.vrmPath), savedAt: cat.lastUsedAt };
    p.character = { nickname: cat.nickname || '', gender: cat.gender || null, traits: cat.traits || null, genderPref: p.character?.genderPref || 'auto', photo: cat.photoPath ? path.basename(cat.photoPath) : null };
    save(p);
    return { ok: true, cat: publicCat(cat, cat.id), bytes, readMs: Date.now() - t0, history: cleanHistory(p.chats?.[cat.id]) };
  });

  // CR-0024：從貓咪照片即時建立分件素體貓人（完整保存性別、真實花紋、色票與高訂服飾）
  ipcMain.handle('library:addPhotoCat', (_e, { nickname, photoPath, photoPaths, palette, persona, gender, coat } = {}) => {
    const p = load();
    const safeName = String(nickname || '新貓咪').trim().slice(0, 20) || '新貓咪';
    // CR-0031：多照（最多 5 張）＋ D13 中性性別
    const rawPaths = Array.isArray(photoPaths) && photoPaths.length ? photoPaths : (photoPath ? [photoPath] : []);
    const validPaths = rawPaths.filter((f) => typeof f === 'string' && fs.existsSync(f)).slice(0, 5);
    const validPhoto = validPaths[0] || null;
    const gRaw = gender || palette?.gender;
    const safeGender = gRaw === 'male' ? 'male' : gRaw === 'neutral' ? 'neutral' : 'female';
    const safeCoat = String(coat || palette?.coat || (palette?.patternLabel ? palette.patternLabel + '・照片提取' : '照片取色・分件素體')).slice(0, 60);
    const cat = upsertCat(p, {
      id: newId(),
      nickname: safeName,
      photoPath: validPhoto,
      photoPaths: validPaths,
      gender: safeGender,
      coat: safeCoat,
      persona: String(persona || (safeGender === 'male' ? '帥氣又溫柔的新夥伴，喜歡靜靜陪在主人身邊' : safeGender === 'neutral' ? '自在溫柔的新朋友，有自己的節奏，喜歡陪在主人身邊' : '剛來到桌面的新朋友，好奇又愛撒嬌')).trim().slice(0, 200),
      source: 'photo-modular',
      renderMode: 'modular',
      palette: palette ? { ...palette, gender: safeGender } : null,
      paletteKey: palette?.key || 'custom',
    }, { makeCurrent: true });
    if (p.character) p.character.gender = safeGender;
    save(p);
    return { ok: true, cat: publicCat(cat, p.currentCatId) };
  });

  ipcMain.handle('library:update', (_e, { id, nickname, persona, soul, gender, palette } = {}) => {
    const p = load(); const cat = (p.cats || []).find((c) => c.id === id);
    if (!cat) return { ok: false, error: '找不到這隻貓' };
    if (typeof nickname === 'string') cat.nickname = nickname.trim().slice(0, 20);
    if (typeof persona === 'string') cat.persona = persona.trim().slice(0, 200);
    if (typeof soul === 'string') cat.soul = soul.trim().slice(0, 400);
    if (gender === 'male' || gender === 'female' || gender === 'neutral') {
      cat.gender = gender;
      if (cat.palette) cat.palette = { ...cat.palette, gender };
      if (p.currentCatId === id && p.character) p.character.gender = gender;
    }
    if (palette && typeof palette === 'object') {
      cat.palette = { ...(cat.palette || {}), ...palette };
      if (palette.coat) cat.coat = String(palette.coat).slice(0, 60);
    }
    if (p.currentCatId === id && p.character) p.character.nickname = cat.nickname;
    save(p); return { ok: true, cat: publicCat(cat, p.currentCatId) };
  });

  ipcMain.handle('library:remove', (_e, { id } = {}) => {
    const p = load(); const i = (p.cats || []).findIndex((c) => c.id === id);
    if (i < 0) return { ok: false, error: '找不到這隻貓' };
    const [cat] = p.cats.splice(i, 1);
    if (p.chats) delete p.chats[id];
    if (p.memory) delete p.memory[id];
    if (p.currentCatId === id) p.currentCatId = null;
    save(p);
    return { ok: true, removed: cat.id, fileKept: Boolean(cat.vrmPath && fs.existsSync(cat.vrmPath)) };
  });

  ipcMain.handle('library:scanBuiltins', () => { const p = load(); const r = scanBuiltins(p); p.libraryInit = true; save(p); return { ok: true, ...r }; });
  ipcMain.handle('library:getChat', (_e, { id } = {}) => { const p = load(); return { ok: true, history: cleanHistory(p.chats?.[id]) }; });
  ipcMain.handle('library:saveChat', (_e, { id, history } = {}) => {
    const p = load();
    if (!id || !(p.cats || []).some((c) => c.id === id)) return { ok: false, error: '找不到這隻貓' };
    p.chats = p.chats || {}; p.chats[id] = cleanHistory(history); save(p); return { ok: true, n: p.chats[id].length };
  });

  // ---- CR-0031：每貓長期記憶 IPC ----
  const hasCat = (p, id) => id && (p.cats || []).some((c) => c.id === id);
  ipcMain.handle('memory:get', (_e, { id } = {}) => {
    const p = load();
    if (!hasCat(p, id)) return { ok: false, error: '找不到這隻貓', facts: [] };
    const facts = cleanMemory(p.memory?.[id]);
    return { ok: true, facts, kinds: MEMORY_KINDS, max: MAX_MEMORY };
  });
  ipcMain.handle('memory:add', (_e, { id, facts } = {}) => {
    const p = load();
    if (!hasCat(p, id)) return { ok: false, error: '找不到這隻貓', facts: [] };
    const incoming = (Array.isArray(facts) ? facts : [facts]).filter((f) => f && typeof f === 'object').slice(0, 20).map((f) => ({ id: memId(), kind: f.kind, text: f.text, source: f.source || 'chat', createdAt: f.createdAt || new Date().toISOString() }));
    p.memory = p.memory || {};
    const before = cleanMemory(p.memory[id]);
    const merged = cleanMemory([...before, ...incoming], 1000); // 先完整去重再淘汰，避免遺失最新記憶
    // 超過上限時先淘汰最舊的「chat 自動抽取」事實，手動／使用者明說的事實優先保留
    let trimmed = merged;
    if (trimmed.length > MAX_MEMORY) {
      let extra = trimmed.length - MAX_MEMORY;
      trimmed = trimmed.filter((f) => { if (extra > 0 && f.source === 'chat') { extra--; return false; } return true; });
      if (trimmed.length > MAX_MEMORY) trimmed = trimmed.slice(trimmed.length - MAX_MEMORY);
    }
    p.memory[id] = trimmed;
    const ids = new Set(trimmed.map((f) => f.id));
    save(p);
    return { ok: true, facts: trimmed, addedCount: trimmed.length - before.length };
  });
  ipcMain.handle('memory:remove', (_e, { id, factId } = {}) => {
    const p = load();
    if (!hasCat(p, id)) return { ok: false, error: '找不到這隻貓', facts: [] };
    p.memory = p.memory || {};
    const before = cleanMemory(p.memory[id]);
    const facts = before.filter((f) => f.id !== factId);
    p.memory[id] = facts; save(p);
    return { ok: true, facts, removed: before.length - facts.length };
  });
  ipcMain.handle('memory:clear', (_e, { id } = {}) => {
    const p = load();
    if (!hasCat(p, id)) return { ok: false, error: '找不到這隻貓' };
    p.memory = p.memory || {}; p.memory[id] = []; save(p);
    return { ok: true, facts: [] };
  });

  ipcMain.handle('prefs:get', () => ({ ok: true, prefs: getPrefs(load()) }));
  ipcMain.handle('prefs:set', (_e, patch = {}) => { try { return { ok: true, prefs: setPrefs(patch) }; } catch (e) { return { ok: false, error: e.message }; } });
}

module.exports = { registerProfile, rememberResult, getPrefs: () => getPrefs(load()), setPrefs, BUILTINS, cleanMemory, MEMORY_KINDS, MAX_MEMORY };
