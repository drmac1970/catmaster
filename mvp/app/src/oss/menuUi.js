// CatMaster CR-0034 (v1.11.0)：極簡主選單的純邏輯（敲頭呼叫、自動命名、桌面尺寸換算）
// 不碰 DOM／Three.js，可在 Node 直接單元測試。

export const KNOCK_TAPS = 3;
export const KNOCK_WINDOW_MS = 2400;
export const CAT_SCALE_MIN = 0.5;
export const CAT_SCALE_MAX = 1.6;
export const CAT_SCALE_STEP = 0.05;
export const CAT_SCALE_DEFAULT = 1;

/**
 * 敲頭偵測器：在 time window 內連續 tap 同一區域 count 次即觸發。
 * 不採用固定 (window/count) 間隔，而是滑動視窗；觸發後自動清空。
 */
export function createKnockDetector({ taps = KNOCK_TAPS, windowMs = KNOCK_WINDOW_MS, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) } = {}) {
  const need = Math.max(1, Math.floor(taps));
  let hits = [];
  const prune = (t) => { hits = hits.filter((x) => t - x <= windowMs); };
  return {
    tap() {
      const t = now();
      prune(t);
      hits.push(t);
      if (hits.length >= need) {
        hits = [];
        return { count: need, need: 0, opened: true };
      }
      return { count: hits.length, need: need - hits.length, opened: false };
    },
    peek() {
      prune(now());
      return { count: hits.length, need: Math.max(0, need - hits.length), opened: false };
    },
    reset() { hits = []; },
  };
}

export function clampCatScale(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return CAT_SCALE_DEFAULT;
  const clamped = Math.min(CAT_SCALE_MAX, Math.max(CAT_SCALE_MIN, n));
  return Math.round(Math.round(clamped / CAT_SCALE_STEP) * CAT_SCALE_STEP * 100) / 100;
}

export function formatCatScale(v) {
  return Math.round(clampCatScale(v) * 100) + '%';
}

const NICKNAME_BY_PATTERN = {
  tortoiseshell: '焦糖',
  tuxedo: '芝麻',
  calico: '花卷',
  point: '奶蓋',
  blue_gray: '芋圓',
  white: '麻糬',
  black: '黑豆',
  spotted: '斑斑',
  tabby: '虎虎',
  bicolor: '豆花',
  solid: '小咪',
};

function isWarmOrange(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return r > 150 && r > g * 1.06 && g > b * 1.2 && b < 150;
}

/**
 * 由毛色拓撲結果自動取一個好叫的名字（不採用 IMG_1234 這種檔名）。
 * 若收藏櫃已有同名，依序加 2、3…
 */
export function autoNickname(pal, existingNames = []) {
  const type = pal?.patternType || 'solid';
  let base = NICKNAME_BY_PATTERN[type] || '小咪';
  if (isWarmOrange(pal?.primaryColor || pal?.hair) && ['tabby', 'bicolor', 'solid', 'calico', 'spotted'].includes(type)) base = '橘子';
  const used = new Set((existingNames || []).map((n) => String(n || '').trim()).filter(Boolean));
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = base + ' ' + i;
    if (!used.has(candidate)) return candidate;
  }
  return base + ' ' + Date.now().toString().slice(-4);
}
