/** File OLE (Word / Excel 97–2003): trả về hàm lấy một luồng theo tên */
export function oleFile(b: Uint8Array): (name: string) => Uint8Array | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => dv.getUint32(o, true), u16 = (o: number) => dv.getUint16(o, true);
  const ss = 1 << u16(30), ms = 1 << u16(32), cutoff = u32(56), per = ss / 4;
  const END = 0xfffffffa; // mã đặc biệt từ đây trở lên
  const at = (s: number) => (s + 1) * ss;
  const max = Math.ceil(b.length / ss);
  const fatSecs: number[] = [];
  for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < END) fatSecs.push(s); }
  for (let s = u32(68), n = 0; s < END && n < max; n++) {
    for (let i = 0; i < per - 1; i++) { const x = u32(at(s) + i * 4); if (x < END) fatSecs.push(x); }
    s = u32(at(s) + (per - 1) * 4);
  }
  const next = (s: number) => { const f = fatSecs[Math.floor(s / per)]; return f === undefined ? 0xffffffff : u32(at(f) + (s % per) * 4); };
  const chain = (start: number) => {
    const secs: number[] = [];
    for (let s = start; s < END; s = next(s)) { if (secs.length > max) throw new Error('File bị lỗi cấu trúc'); secs.push(s); }
    const out = new Uint8Array(secs.length * ss);
    secs.forEach((x, i) => out.set(b.subarray(at(x), at(x) + ss), i * ss));
    return out;
  };
  const dir = chain(u32(48)), dd = new DataView(dir.buffer);
  let root: { start: number; size: number } | null = null;
  const map = new Map<string, { start: number; size: number }>();
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dd.getUint16(o + 64, true), type = dir[o + 66];
    if (!type || nl < 2) continue;
    let name = '';
    for (let i = 0; i < nl - 2; i += 2) name += String.fromCharCode(dd.getUint16(o + i, true));
    const e = { start: dd.getUint32(o + 116, true), size: dd.getUint32(o + 120, true) };
    if (type === 5) root = e; else if (type === 2 && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), e);
  }
  return (name) => {
    const e = map.get(name.toLowerCase());
    if (!e) return null;
    if (e.size >= cutoff || !root) return chain(e.start).slice(0, e.size);
    const mini = chain(root.start), mf = chain(u32(60)), md = new DataView(mf.buffer), out = new Uint8Array(Math.ceil(e.size / ms) * ms);
    for (let s = e.start, i = 0; s < END && i * ms < e.size; s = md.getUint32(s * 4, true), i++) out.set(mini.subarray(s * ms, s * ms + ms), i * ms);
    return out.slice(0, e.size);
  };
}
