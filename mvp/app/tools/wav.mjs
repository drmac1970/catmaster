// CatMaster CR-0012：最小 WAV 讀寫（PCM16 / Float32，單聲道或多聲道混成單聲道），Node 測試與校準工具用
import fs from 'node:fs';
export function readWav(path) {
  const b = fs.readFileSync(path); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('不是 WAV：' + path);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { format: dv.getUint16(p + 8, true), ch: dv.getUint16(p + 10, true), sr: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
    if (id === 'fmt ' && fmt.format === 0xfffe) fmt.format = dv.getUint16(p + 32, true);
    if (id === 'data') { data = { off: p + 8, size: Math.min(size, b.length - p - 8) }; break; }
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('WAV 缺 fmt / data');
  const bps = fmt.bits / 8, n = Math.floor(data.size / bps / fmt.ch), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const o = data.off + (i * fmt.ch + c) * bps;
      s += fmt.format === 3 ? (bps === 4 ? dv.getFloat32(o, true) : dv.getFloat64(o, true)) : bps === 2 ? dv.getInt16(o, true) / 32768 : bps === 3 ? ((dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16)) / 8388608) : bps === 1 ? (dv.getUint8(o) - 128) / 128 : dv.getInt32(o, true) / 2147483648;
    }
    out[i] = s / fmt.ch;
  }
  return { sampleRate: fmt.sr, pcm: out };
}
