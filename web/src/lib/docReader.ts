/**
 * Đọc file Word 97–2003 (.doc) ngay trên trình duyệt để XEM: chữ, bảng, đánh số tự động, căn lề, đậm / nghiêng, nội dung thêm – xóa (track changes).
 * Không hiển thị: hình ảnh, đầu / chân trang, chú thích cuối trang. Kết quả là HTML đã mã hóa ký tự (an toàn để hiển thị).
 */
import { oleFile } from './ole';

type Pr = Record<number, number>; // mã sprm → giá trị (đủ dùng cho các thuộc tính 1/2/4 byte)
type Tab = [number, number, number]; // vị trí (twip), căn (0 trái 1 giữa 2 phải 3 thập phân), đường dẫn (1 chấm…)
type Pap = Pr & { tdef?: { edges: number[]; tc: number[]; line: boolean }; tabDel?: number[]; tabs?: Tab[]; grid?: boolean };
/** gộp thuộc tính đoạn: mốc tab cộng dồn, trừ mốc bị xóa */
const mix = (...ps: (Pap | undefined)[]): Pap => ps.reduce<Pap>((a, b) => { if (!b) return a; const tabs = [...(a.tabs ?? []).filter((t) => !b.tabDel?.some((d) => Math.abs(d - t[0]) < 26) && !b.tabs?.some((x) => x[0] === t[0])), ...(b.tabs ?? [])]; return { ...a, ...b, tabs } as Pap; }, {} as Pap);
type Lvl = { start: number; nfc: number; legal: boolean; text: string; pap: Pap; follow: number };
const P = { jc: 0x2403, jc2: 0x2461, left: 0x840f, left2: 0x845e, first: 0x8411, first2: 0x8460, before: 0xa413, after: 0xa414, ilvl: 0x260a, ilfo: 0x460b, inTbl: 0x2416, ttp: 0x2417, pageBreak: 0x2407 };
const C = { del: 0x0800, ins: 0x0801, bold: 0x0835, italic: 0x0836, strike: 0x0837, caps: 0x083b, hide: 0x083c, under: 0x2a3e, size: 0x4a43, color: 0x6870, ico: 0x2a42, pos: 0x2a48 };
const ICO = ['', '#000', '#00f', '#0ff', '#0f0', '#f0f', '#f00', '#ff0', '#fff', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#c0c0c0'];
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function docToHtml(file: Uint8Array): string {
  const ole = oleFile(file), w = ole('WordDocument');
  if (!w) throw new Error('File .doc không đúng định dạng Word');
  const dw = new DataView(w.buffer, w.byteOffset, w.byteLength), flags = dw.getUint16(10, true);
  if (dw.getUint16(0, true) !== 0xa5ec || dw.getUint16(2, true) < 0xc1) throw new Error('File Word bản quá cũ');
  if (flags & 0x100) throw new Error('File Word có đặt mật khẩu');
  const t = ole(flags & 0x200 ? '1Table' : '0Table');
  if (!t) throw new Error('File Word bị lỗi cấu trúc');
  const dt = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const fc = (i: number): [number, number] => [dw.getUint32(0x9a + i * 8, true), dw.getUint32(0x9e + i * 8, true)];
  const total = dw.getUint32(0x4c, true);

  // ---- thuộc tính (sprm) ----
  const sprms = (b: Uint8Array, from: number, to: number, out: Pap = {}) => {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let o = from; o + 2 < to + 1 && o + 2 <= b.length;) {
      const id = d.getUint16(o, true), k = id >> 13; o += 2;
      let n = [1, 1, 2, 4, 2, 2, -1, 3][k];
      if (n < 0) {
        if (id === 0xd608 && o + 3 <= to) {
          const cols = b[o + 2], e: number[] = [], tc: number[] = [], end = o + 1 + d.getUint16(o, true);
          for (let i = 0; i <= cols && o + 5 + i * 2 <= to; i++) e.push(d.getInt16(o + 3 + i * 2, true));
          let line = false;
          for (let i = 0; i < cols; i++) { const q = o + 3 + (cols + 1) * 2 + i * 20, okc = q + 2 <= Math.min(end, to); tc.push(okc ? d.getUint16(q, true) : 0); if (okc && q + 20 <= end) for (let k = 0; k < 4; k++) { const ty = b[q + 5 + k * 4]; if (ty && ty !== 255) line = true; } }
          out.tdef = { edges: e, tc, line }; o = end;
        } else if (id === 0xc60d || id === 0xc615) { // mốc tab
          const cb = b[o], big = id === 0xc615; let q = o + 1; const nd = b[q++], del: number[] = [], add: Tab[] = [];
          for (let i = 0; i < nd; i++, q += 2) del.push(d.getInt16(q, true)); if (big) q += nd * 2;
          const na = b[q++]; for (let i = 0; i < na && q + i * 2 + 2 <= to; i++) { const x = b[q + na * 2 + i]; add.push([d.getInt16(q + i * 2, true), x & 7, (x >> 3) & 7]); }
          out.tabDel = del; out.tabs = add; o = cb === 255 ? q + na * 3 : o + 1 + cb;
        } else if (id === 0xd605 || id === 0xd613) { // viền bảng
          const cb = b[o], st = id === 0xd605 ? 4 : 8, at = id === 0xd605 ? 1 : 5; let any = false;
          for (let k = 0; k * st + at < cb; k++) { const ty = b[o + 1 + k * st + at]; if (ty && ty !== 255) any = true; }
          out.grid = any; o += 1 + cb;
        } else o += 1 + (b[o] ?? 0);
        continue;
      }
      if (o + n > to) break;
      out[id] = n === 1 ? b[o] : n === 2 ? (k === 4 || k === 5 ? d.getInt16(o, true) : d.getUint16(o, true)) : n === 4 ? d.getUint32(o, true) : 0;
      o += n;
    }
    return out;
  };

  // ---- kiểu (styles) ----
  const styles: { base: number; pap: Pap; chp: Pr; head: boolean }[] = [];
  {
    const [o0, l] = fc(1); const n = dt.getUint16(o0 + 2, true), baseLen = dt.getUint16(o0 + 4, true);
    let o = o0 + 2 + dt.getUint16(o0, true);
    for (let i = 0; i < n && o + 2 <= o0 + l; i++) {
      const cb = dt.getUint16(o, true), s = o + 2; o = s + cb;
      if (!cb) { styles.push({ base: 0xfff, pap: {}, chp: {}, head: false }); continue; }
      const sti = dt.getUint16(s, true) & 0xfff, w1 = dt.getUint16(s + 2, true), stk = w1 & 15;
      let q = s + baseLen; q += 2 + dt.getUint16(q, true) * 2 + 2;
      const even = () => { if ((q - s) & 1) q++; };
      const st = { base: w1 >> 4, pap: {} as Pap, chp: {} as Pr, head: sti >= 1 && sti <= 9 };
      try {
        if (stk === 1) { even(); const n1 = dt.getUint16(q, true); q += 2; st.pap = sprms(t, q + 2, q + n1); q += n1; even(); }
        if (stk === 1 || stk === 2) { const n2 = dt.getUint16(q, true); q += 2; st.chp = sprms(t, q, q + n2); }
      } catch { /* kiểu lỗi → bỏ qua */ }
      styles.push(st);
    }
  }
  const cache: { pap: Pap; chp: Pr; head: boolean }[] = [];
  const styleOf = (i: number, deep = 0): { pap: Pap; chp: Pr; head: boolean } => {
    if (cache[i]) return cache[i];
    const s = styles[i]; if (!s || deep > 12) return { pap: {}, chp: {}, head: false };
    const b = s.base < 0xfff && s.base !== i ? styleOf(s.base, deep + 1) : { pap: {}, chp: {}, head: false };
    return (cache[i] = { pap: mix(b.pap, s.pap), chp: { ...b.chp, ...s.chp }, head: s.head });
  };

  // ---- định dạng đoạn / ký tự theo vị trí trong file ----
  type Run = { a: number; b: number; istd: number; pr: Pap };
  const runs = (idx: number, para: boolean): Run[] => {
    const [o, l] = fc(idx), n = Math.floor((l - 4) / 8), out: Run[] = [];
    for (let i = 0; i < n; i++) {
      const pg = (dt.getUint32(o + (n + 1) * 4 + i * 4, true) & 0x3fffff) * 512; if (pg + 512 > w.length) continue;
      const c = w[pg + 511];
      for (let r = 0; r < c; r++) {
        const a = dw.getUint32(pg + r * 4, true), b = dw.getUint32(pg + r * 4 + 4, true), x = w[pg + (c + 1) * 4 + r * (para ? 13 : 1)] * 2;
        if (!x) { out.push({ a, b, istd: 0, pr: {} }); continue; }
        if (!para) { out.push({ a, b, istd: 0, pr: sprms(w, pg + x + 1, pg + x + 1 + w[pg + x]) }); continue; }
        const cb = w[pg + x], s = cb ? pg + x + 1 : pg + x + 2, e = s + (cb ? cb * 2 - 1 : w[pg + x + 1] * 2);
        out.push({ a, b, istd: dw.getUint16(s, true), pr: sprms(w, s + 2, e) });
      }
    }
    return out.sort((p, q) => p.a - q.a);
  };
  const papR = runs(13, true), chpR = runs(12, false);
  const find = (rs: Run[], f: number) => { let lo = 0, hi = rs.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (f < rs[m].a) hi = m - 1; else if (f >= rs[m].b) lo = m + 1; else return rs[m]; } return undefined; };

  // ---- đánh số tự động ----
  const lists = new Map<number, Lvl[]>(), lfos: { lsid: number; over: Map<number, { start?: number; lvl?: Lvl }>; used: Set<number> }[] = [];
  const readLvl = (o: number): [Lvl, number] => {
    const pc = t[o + 24], pp = t[o + 25]; let q = o + 28 + pc + pp; const n = dt.getUint16(q, true); q += 2;
    let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dt.getUint16(q + i * 2, true));
    return [{ start: dt.getInt32(o, true), nfc: t[o + 4], legal: !!(t[o + 5] & 4), text: s, pap: sprms(t, o + 28, o + 28 + pp), follow: t[o + 15] }, q + n * 2];
  };
  try {
    const [lo, ll] = fc(73);
    if (ll) {
      const n = dt.getUint16(lo, true); let q = lo + ll; if (ll > 2 + n * 28) q = lo + 2 + n * 28;
      for (let i = 0; i < n; i++) { const e = lo + 2 + i * 28, ls: Lvl[] = []; for (let k = t[e + 26] & 1 ? 1 : 9; k > 0; k--) { const [v, nx] = readLvl(q); ls.push(v); q = nx; } lists.set(dt.getInt32(e, true), ls); }
    }
    const [fo, fl] = fc(74);
    if (fl) {
      const n = dt.getUint32(fo, true); let q = fo + 4 + n * 16;
      for (let i = 0; i < n; i++) lfos.push({ lsid: dt.getInt32(fo + 4 + i * 16, true), over: new Map(), used: new Set() });
      for (let i = 0; i < n && q < fo + fl; i++) {
        q += 4;
        for (let k = t[fo + 4 + i * 16 + 12]; k > 0; k--) { const st = dt.getInt32(q, true), f = dt.getUint32(q + 4, true); q += 8; let lvl: Lvl | undefined; if (f & 32) { const [v, nx] = readLvl(q); lvl = v; q = nx; } lfos[i].over.set(f & 15, { start: f & 16 ? lvl?.start ?? st : undefined, lvl }); }
      }
    }
  } catch { /* thiếu bảng đánh số → vẫn hiện nội dung */ }
  const roman = (n: number) => { let s = ''; ([[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as [number, string][]).forEach(([v, c]) => { while (n >= v) { s += c; n -= v; } }); return s; };
  const abc = (n: number) => (n > 0 ? String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1) : '');
  const numFmt = (n: number, f: number) => (f === 1 ? roman(n).toUpperCase() : f === 2 ? roman(n) : f === 3 ? abc(n).toUpperCase() : f === 4 ? abc(n) : f === 22 ? String(n).padStart(2, '0') : f === 255 ? '' : String(n));
  const counts = new Map<number, number[]>();
  const lvlOf = (ilfo: number, lv: number): Lvl | undefined => { const f = lfos[ilfo - 1], ls = f && lists.get(f.lsid); return f?.over.get(lv)?.lvl ?? ls?.[lv]; };
  const label = (ilfo: number, lv: number) => {
    const f = lfos[ilfo - 1], ls = f && lists.get(f.lsid); if (!ls) return '';
    const L = (i: number) => f.over.get(i)?.lvl ?? ls[i] ?? ls[0], c = counts.get(f.lsid) ?? []; counts.set(f.lsid, c);
    const ov = f.over.get(lv)?.start;
    if (ov !== undefined && !f.used.has(lv)) c[lv] = ov; else c[lv] = c[lv] === undefined ? L(lv).start : c[lv] + 1;
    f.used.add(lv); c.length = lv + 1;
    for (let i = 0; i < lv; i++) c[i] ??= L(i).start;
    const v = L(lv); if (!v) return '';
    if (v.nfc === 23) return /[-–+*]/.test(v.text) ? v.text : v.text === 'o' ? '◦' : '•';
    return [...v.text].map((ch) => { const i = ch.charCodeAt(0); return i < 9 ? numFmt(c[i] ?? L(i).start, v.legal && i < lv ? 0 : L(i).nfc) : ch; }).join('');
  };

  // ---- đọc nội dung ----
  const pieces: { cp: number; end: number; fc: number; wide: boolean }[] = [];
  {
    const [o0, l] = fc(33); let o = o0;
    while (o < o0 + l && t[o] === 1) o += 3 + dt.getUint16(o + 1, true);
    if (t[o] !== 2) throw new Error('File Word bị lỗi cấu trúc');
    const n = Math.floor((dt.getUint32(o + 1, true) - 4) / 12), q = o + 5;
    for (let i = 0; i < n; i++) { const f = dt.getUint32(q + (n + 1) * 4 + i * 8 + 2, true), c8 = !!(f & 0x40000000), at = f & 0x3fffffff; pieces.push({ cp: dt.getUint32(q + i * 4, true), end: dt.getUint32(q + i * 4 + 4, true), fc: c8 ? at / 2 : at, wide: !c8 }); }
  }
  // khổ giấy và lề của từng phần (section)
  const secs: { end: number; css: string }[] = [];
  {
    const [o, l] = fc(6), n = Math.floor((l - 4) / 16);
    for (let i = 0; i < n; i++) {
      const at = dt.getUint32(o + (n + 1) * 4 + i * 12 + 2, true), s = at < w.length - 2 ? sprms(w, at + 2, at + 2 + dw.getUint16(at, true)) : {}, pt = (k: number, d: number) => Math.max(0, (s[k] ?? d) / 20);
      const W = pt(0xb01f, 12240), L = pt(0xb021, 1800), R = pt(0xb022, 1800);
      secs.push({ end: dt.getUint32(o + (i + 1) * 4, true), css: `width:${W}pt;padding-left:${L}pt;padding-right:${R}pt` });
    }
  }
  let sec = 0;
  const pageOpen = () => `<div class="page" style="${secs[Math.min(sec, secs.length - 1)]?.css ?? ''}">`;
  const out: string[] = [pageOpen()];
  let html = '', plain = '', buf = '', css = '', cur: Run | undefined, field: boolean[] = [];
  let cell: string[] = [], row: string[] = [], table: { cells: string[]; def?: Pap['tdef']; grid?: boolean }[] = [];
  type Bit = { s: string; r?: Run }; let bits: Bit[] = [];
  const flush = () => { if (buf) bits.push({ s: buf, r: cur }); buf = ''; };
  const endPara = (f: number, isCell: boolean) => {
    flush();
    const pr = find(papR, f), st = styleOf(pr?.istd ?? 0), p = mix(st.pap, pr?.pr);
    html = ''; plain = ''; let css1 = '';
    for (const { s, r } of bits) {
      const c: Pr = { ...st.chp, ...r?.pr };
      const on = (k: number) => { const v = r?.pr[k]; return v === 0x81 ? !st.chp[k] : v === 0x80 || v === undefined ? !!st.chp[k] : !!v; };
      if (on(C.hide)) continue;
      css = '';
      if (on(C.bold)) css += 'font-weight:700;'; if (on(C.italic)) css += 'font-style:italic;'; if (on(C.caps)) css += 'text-transform:uppercase;';
      const col = c[C.color] !== undefined && !(c[C.color] >>> 24) ? '#' + [0, 8, 16].map((x) => ((c[C.color] >>> x) & 255).toString(16).padStart(2, '0')).join('') : ICO[c[C.ico]] ?? '';
      if (col && col !== '#fff' && col !== '#ffffff') css += `color:${col};`;
      if (c[C.size]) css += `font-size:${c[C.size] / 2}pt;`;
      if (c[C.pos] === 1) css += 'vertical-align:super;font-size:70%;'; if (c[C.pos] === 2) css += 'vertical-align:sub;font-size:70%;';
      if (c[C.under]) css += 'text-decoration:underline;'; if (on(C.strike)) css += 'text-decoration:line-through;';
      const tag = c[C.del] ? 'del' : c[C.ins] ? 'ins' : 'span', body = esc(s).replace(/\n/g, '<br>').replace(/\t/g, '<span class="tab"></span>');
      if (!plain) css1 = css; html += css || tag !== 'span' ? `<${tag} style="${css}">${body}</${tag}>` : body; plain += s;
    }
    bits = [];
    const ilfo = p[P.ilfo] ?? 0, no = ilfo > 0 && ilfo < 0x7ff && (plain.trim() || !isCell) ? label(ilfo, Math.min(8, p[P.ilvl] ?? 0)) : '';
    const jc = pr?.pr[P.jc2] ?? pr?.pr[P.jc] ?? p[P.jc2] ?? p[P.jc] ?? 0, tw = (x?: number) => Math.max(-60, Math.min(300, (x ?? 0) / 20));
    // thụt lề: trực tiếp trên đoạn → của kiểu (nếu kiểu tự đánh số) → của cấp đánh số
    const lv = ilfo > 0 && ilfo < 0x7ff ? lvlOf(ilfo, Math.min(8, p[P.ilvl] ?? 0)) : undefined, lp: Pap = lv?.pap ?? {}, fromStyle = !!st.pap[P.ilfo] && pr?.pr[P.ilfo] === undefined;
    const ind = (a: number, b: number) => pr?.pr[a] ?? pr?.pr[b] ?? (fromStyle ? st.pap[a] ?? st.pap[b] : undefined) ?? lp[a] ?? lp[b] ?? st.pap[a] ?? st.pap[b];
    let left = tw(ind(P.left2, P.left)); const first = tw(ind(P.first2, P.first));
    if (left + Math.min(0, first) < 0) left = -Math.min(0, first);
    const style = [jc === 1 ? 'text-align:center' : jc === 2 ? 'text-align:right' : jc >= 3 ? 'text-align:justify' : '', left ? `margin-left:${left}pt` : '', first ? `text-indent:${first}pt` : '', p[P.before] ? `margin-top:${Math.min(30, p[P.before] / 20)}pt` : '', p[P.after] ? `margin-bottom:${Math.min(30, p[P.after] / 20)}pt` : ''].filter(Boolean).join(';');
    const brk = !!p[P.pageBreak] && !isCell && !p[P.inTbl];
    const tabs = mix(lp, p).tabs ?? [], gap = !no ? '' : lv?.follow === 1 ? ' ' : lv?.follow === 2 ? '' : '<span class="tab"></span>';
    const hasTab = html.includes('class="tab"') || gap.length > 1;
    return { p, brk, h: `<p${st.head ? ' class="h"' : ''}${hasTab ? ` data-t="${tabs.sort((a, b) => a[0] - b[0]).map((t) => t.join(',')).join(';')}" data-l="${left}"` : ''} style="${style}">${no ? `<span class="no" style="${css1.replace(/text-decoration[^;]*;|vertical-align[^;]*;/g, '')}">${esc(no)}</span>${gap}` : ''}${html || (no ? '' : '&nbsp;')}</p>` };
  };
  const closeTable = () => { if (table.length) { out.push(renderTable(table)); table = []; } };
  for (const pc of pieces) for (let cp = pc.cp; cp < pc.end && cp < total; cp++) {
    const f = pc.fc + (cp - pc.cp) * (pc.wide ? 2 : 1); if (f + (pc.wide ? 2 : 1) > w.length) break;
    let c = pc.wide ? dw.getUint16(f, true) : w[f];
    if (c === 0x13) { flush(); field.push(true); continue; }
    if (c === 0x14) { if (field.length) field[field.length - 1] = false; continue; }
    if (c === 0x15) { field.pop(); continue; }
    if (field.some(Boolean) && c !== 0x0d && c !== 0x07) continue;
    if (c === 0x0d || c === 0x07 || c === 0x0c) {
      const e = endPara(f, c === 0x07);
      if (c === 0x07 && e.p[P.ttp]) { table.push({ cells: row, def: e.p.tdef, grid: e.p.grid }); row = []; cell = []; }
      else if (c === 0x07) { cell.push(e.h); row.push(cell.join('')); cell = []; }
      else if (e.p[P.inTbl]) cell.push(e.h);
      else { closeTable(); if (e.brk && !out[out.length - 1].startsWith('<div class="page"')) out.push('</div>', pageOpen()); if (c === 0x0c) { if (plain.trim()) out.push(e.h); while (secs[sec] && cp + 1 >= secs[sec].end) sec++; if (cp + 1 < total) out.push('</div>', pageOpen()); } else out.push(e.h); }
      cur = undefined; continue;
    }
    if (c < 32 && c !== 9 && c !== 0x0b && c !== 0x1e) continue;
    if (!cur || f < cur.a || f >= cur.b) { flush(); cur = find(chpR, f); }
    if (c === 0x0b) buf += '\n'; else if (c === 0x1e) buf += '\u2011';
    else if (!pc.wide && c >= 0x80 && c < 0xa0) buf += CP1252[c - 0x80];
    else buf += c >= 0xf000 && c < 0xf100 ? (c === 0xf0b7 ? '•' : c === 0xf0a3 || c === 0xf06f || c === 0xf0a8 ? '☐' : c === 0xf0fe || c === 0xf052 ? '☑' : '•') : String.fromCharCode(c);
  }
  if (buf || bits.length) out.push(endPara(0, false).h);
  closeTable();
  out.push('</div>');
  return out.join('');
}

/** ghép ô theo mép cột để ra đúng cột gộp ngang / dọc */
function renderTable(rows: { cells: string[]; def?: Pap['tdef']; grid?: boolean }[]) {
  const bare = rows.every((r) => r.grid === false && !r.def?.line);
  const near = (a: number[], x: number) => a.findIndex((y) => Math.abs(y - x) <= 15);
  const grid: number[] = []; rows.forEach((r) => r.def?.edges.forEach((x) => near(grid, x) < 0 && grid.push(x))); grid.sort((a, b) => a - b);
  const W = grid.length ? grid[grid.length - 1] - grid[0] : 0;
  type T = { a: number; b: number; h: string; v: number; span: number };
  const m: T[][] = rows.map((r) => {
    const o: T[] = [];
    r.cells.forEach((h, i) => {
      const e = r.def?.edges, tc = r.def?.tc[i] ?? 0;
      if (!e || i + 1 >= e.length) { o.push({ a: i, b: i + 1, h, v: 0, span: 1 }); return; }
      const a = near(grid, e[i]), b = near(grid, e[i + 1]);
      if ((tc & 3) === 2 && o.length) o[o.length - 1].b = b; else o.push({ a, b, h, v: (tc >> 5) & 3, span: 1 });
    });
    return o;
  });
  m.forEach((r, i) => r.forEach((c) => { if (c.v === 3) for (let j = i + 1; j < m.length; j++) { const d = m[j].find((x) => x.a === c.a && x.b === c.b && x.v === 1); if (!d) break; d.span = 0; c.span++; } }));
  return `<table class="${bare ? 'bare' : ''}"${W ? ` style="width:${Math.round(W / 20)}pt"` : ''}>${W ? `<colgroup>${grid.slice(1).map((x, i) => `<col style="width:${(((x - grid[i]) / W) * 100).toFixed(2)}%">`).join('')}</colgroup>` : ''}${m.map((r) => `<tr>${r.filter((c) => c.span).map((c) => `<td${c.b - c.a > 1 ? ` colspan="${c.b - c.a}"` : ''}${c.span > 1 ? ` rowspan="${c.span}"` : ''}>${c.h}</td>`).join('')}</tr>`).join('')}</table>`;
}
