/** Xem file ngay trong app (chỉ xem): PDF, ảnh, Excel, Word, văn bản. Mở bằng viewFile(file, danh sách) từ bất kỳ đâu; <FileViewer/> đặt một lần ở App. */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Minus, Plus, X } from 'lucide-react';
import { downloadFile, fetchBlob, fmtSize } from '../lib/r2';
import type { FileRef } from '../lib/types';
import type { SheetView } from '../lib/sheetHtml';
import { Button, Spinner, toast } from './ui';

let show: (f: FileRef, all: FileRef[]) => void = () => {};
export const viewFile = (f: FileRef, all: FileRef[] = [f]) => show(f, all);

type View = { kind: 'pdf' | 'img'; url: string } | { kind: 'xl'; sheets: SheetView[] } | { kind: 'doc'; html: string; note?: string } | { kind: 'docx'; blob: Blob } | { kind: 'none'; msg: string };
const ext = (n: string) => n.split('.').pop()!.toLowerCase();
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

async function load(f: FileRef): Promise<View> {
  const e = ext(f.name);
  if (['dwg', 'dxf', 'rvt', 'nwd', 'mpp', 'zip', 'rar', '7z', 'ppt', 'pptx', 'mp4', 'mov'].includes(e)) return { kind: 'none', msg: `Chưa xem được file .${e} trên app. Tải về máy để mở.` };
  const blob = await fetchBlob(f.key), b = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const zip = b[0] === 0x50 && b[1] === 0x4b, ole = b[0] === 0xd0 && b[1] === 0xcf;
  if (b[0] === 0x25 && b[1] === 0x50) return { kind: 'pdf', url: URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })) };
  if (/^(png|jpe?g|gif|webp|bmp|avif)$/.test(e)) return { kind: 'img', url: URL.createObjectURL(blob) };
  if (/^xls[xm]?$/.test(e) && (zip || ole)) return { kind: 'xl', sheets: await (await import('../lib/sheetHtml')).sheetsToHtml(blob) };
  if (/^doc[xm]?$/.test(e) && zip) return { kind: 'docx', blob };
  if (/^docx?$/.test(e) && ole) return { kind: 'doc', html: (await import('../lib/docReader')).docToHtml(new Uint8Array(await blob.arrayBuffer())), note: 'File Word đời cũ (.doc): hiện chữ, bảng và đánh số; không hiện hình ảnh, đầu và chân trang. Cần đối chiếu đúng trình bày thì tải về.' };
  if (/^(txt|csv|log|md)$/.test(e)) return { kind: 'doc', html: `<pre>${esc((await blob.text()).slice(0, 500000))}</pre>` };
  return { kind: 'none', msg: `Chưa xem được file .${e} trên app. Tải về máy để mở.` };
}

const CSS = `html{background:#e2e8f0}body{margin:0;font-family:"Times New Roman",Times,serif;color:#000}
.page{background:#fff;width:210mm;max-width:100%;min-height:200px;box-sizing:border-box;margin:16px auto;padding:18mm 16mm;box-shadow:0 1px 6px #0003;font-size:12pt;line-height:1.3;overflow-wrap:anywhere}
.page p{margin:0 0 2pt}.page p.h{font-weight:700}.page table{border-collapse:collapse;width:100%;margin:4pt 0;table-layout:fixed;max-width:100%}.page table.bare td{border-color:transparent}.page td{border:1px solid #555;padding:2pt 4pt;vertical-align:top}
.page p[data-t]{contain:layout}.page .tab{display:inline-block;width:0;height:.8em;box-sizing:border-box;text-indent:0}.page .tab.dot{border-bottom:1.5px dotted #333}.page .tab.lin{border-bottom:1px solid #333}.page .no{text-indent:0}.page pre{white-space:pre-wrap;font:10pt/1.45 Consolas,monospace;margin:0}
del{color:#dc2626}ins{color:#1d4ed8;text-decoration:underline}
table.xl{border-collapse:separate;border-spacing:0;table-layout:fixed;background:#fff;font:10pt/1.3 Arial,sans-serif}.xl td{border:solid #cbd5e1;border-width:0 1px 1px 0;padding:2px 4px;vertical-align:top;overflow-wrap:anywhere}
.xl th{background:#f1f5f9;color:#64748b;font-weight:400;border:solid #cbd5e1;border-width:0 1px 1px 0;padding:2px;text-align:center;position:sticky;left:0;z-index:1}.xl thead th{top:0;z-index:2}.xl thead th:first-child{z-index:3}.empty{padding:24px;font-family:Arial}
.docx-wrapper{background:none!important;padding:16px!important}@media(max-width:700px){.page{padding:8mm 5mm!important;margin:0 0 8px}}`;

/** Dóng tab theo mốc trong file Word: chữ sau số mục thẳng hàng, số trang mục lục về lề phải có dấu chấm dẫn */
function layoutTabs(root: HTMLElement) {
  const PT = 96 / 72, doc = root.ownerDocument;
  root.querySelectorAll<HTMLElement>('p[data-t]').forEach((p) => {
    const ml = Number(p.dataset.l) || 0, box = p.getBoundingClientRect(), x0 = box.left - ml * PT, max = (box.right - x0) / PT;
    const stops = (p.dataset.t ? p.dataset.t.split(';').map((s) => s.split(',').map(Number)) : []).map(([a, j, l]) => [a / 20, j, l]);
    if (ml > 0 && !stops.some((s) => Math.abs(s[0] - ml) < 1)) { stops.push([ml, 0, 0]); stops.sort((a, b) => a[0] - b[0]); }
    const tabs = [...p.querySelectorAll<HTMLElement>('.tab')];
    tabs.forEach((t, i) => {
      const x = (t.getBoundingClientRect().left - x0) / PT;
      let [at, j, lead] = stops.find((s) => s[0] > x + 0.5) ?? [Math.floor(x / 36 + 1.02) * 36, 0, 0];
      let w = at - x;
      if (j === 1 || j === 2) {
        const r = doc.createRange(); r.setStartAfter(t); if (tabs[i + 1]) r.setEndBefore(tabs[i + 1]); else r.setEndAfter(p.lastChild!);
        at = Math.min(at, max); const tw = [...r.getClientRects()].reduce((m, b) => Math.max(m, b.right), 0) - [...r.getClientRects()].reduce((m, b) => Math.min(m, b.left), 1e9);
        w = at - x - (tw > 0 ? tw / PT : 0) / (j === 1 ? 2 : 1) - 0.8;
      }
      t.style.width = `${Math.max(3, Math.min(w, max - x))}pt`;
      if (lead) t.classList.add(lead === 1 ? 'dot' : 'lin');
    });
  });
}

/** Khung riêng, khóa script: nội dung file không chạm được vào app */
function Frame({ html, blob, zoom, fit, onZoom, onErr }: { fit: number; onZoom: (z: number) => void; html?: string; blob?: Blob; zoom: number; onErr: (m: string) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const d = ref.current?.contentDocument; if (!ready || !d) return;
    let off = false;
    const ct = d.getElementById('ct')!;
    (d.body.style as any).zoom = '1';
    if (html !== undefined) { ct.innerHTML = html; layoutTabs(ct); (d.body.style as any).zoom = String(zoom); }
    else if (blob) import('docx-preview').then((m) => !off && m.renderAsync(blob, ct, d.getElementById('dx')!, { inWrapper: true, useBase64URL: true, renderChanges: true, ignoreLastRenderedPageBreak: false })).catch((e) => onErr(e?.message ?? 'File Word bị lỗi'));
    d.defaultView?.scrollTo(0, 0);
    return () => { off = true; };
  }, [ready, html, blob]);
  useEffect(() => { const b = ref.current?.contentDocument?.body; if (b) (b.style as any).zoom = String(zoom); }, [zoom, ready, html]);
  // nút "Vừa khung": thu / phóng để nội dung vừa bề ngang
  useEffect(() => { const d = ref.current?.contentDocument, el = d?.querySelector<HTMLElement>('table.xl,.page,.docx-wrapper section'); if (!fit || !d || !el) return; const w = el.getBoundingClientRect().width / (Number((d.body.style as any).zoom) || 1); onZoom(Math.min(2, Math.max(0.3, Math.floor(((d.documentElement.clientWidth - 8) / w) * 100) / 100))); }, [fit]);
  return <iframe ref={ref} title="Nội dung file" sandbox="allow-same-origin" onLoad={() => setReady(true)} className="h-full w-full bg-slate-200" srcDoc={`<!doctype html><html lang="vi"><head><meta charset="utf-8"><base target="_blank"><style>${CSS}</style></head><body><div id="dx" style="display:none"></div><div id="ct"></div></body></html>`} />;
}

export function FileViewer() {
  const [st, setSt] = useState<{ f: FileRef; all: FileRef[] } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [tab, setTab] = useState(0), [zoom, setZoom] = useState(1), [fit, setFit] = useState(0);
  useEffect(() => { show = (f, all) => setSt({ f, all }); return () => { show = () => {}; }; }, []);
  const f = st?.f, i = st ? st.all.findIndex((x) => x.key === st.f.key) : -1;
  const go = (n: number) => st?.all[i + n] && setSt({ ...st, f: st.all[i + n] });
  useEffect(() => {
    setView(null); setTab(0); setZoom(1); setFit(0); if (!f) return;
    let off = false, url = '';
    load(f).then((v) => { if ('url' in v) url = v.url; if (off) { if (url) URL.revokeObjectURL(url); } else { if (v.kind === 'xl') setZoom(v.sheets[0]?.zoom ?? 1); setView(v); } }).catch((e) => !off && setView({ kind: 'none', msg: e?.message || 'Không mở được file' }));
    return () => { off = true; if (url) URL.revokeObjectURL(url); };
  }, [f?.key]);
  useEffect(() => {
    if (!st) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setSt(null); } else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
    window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true);
  }, [st]);
  if (!st || !f) return null;
  const err = (m: string) => setView({ kind: 'none', msg: `Không hiển thị được: ${m}` });
  const z = (d: number) => setZoom((x) => Math.min(3, Math.max(0.4, Math.round((x + d) * 10) / 10)));
  const btn = 'rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30';
  const note = view?.kind === 'doc' ? view.note : view?.kind === 'xl' ? view.sheets[tab]?.note : '';
  return (
    <div role="dialog" aria-label={`Xem ${f.name}`} className="fixed inset-0 z-[60] flex flex-col bg-white">
      <div className="flex items-center gap-1 border-b border-slate-200 px-3 py-2">
        <FileText className="h-5 w-5 shrink-0 text-brand-600" /><p className="min-w-0 flex-1 truncate px-1 font-medium" title={f.name}>{f.name} <span className="text-xs font-normal text-slate-400">{fmtSize(f.size)}</span></p>
        {st.all.length > 1 && <><button aria-label="File trước" className={btn} disabled={i <= 0} onClick={() => go(-1)}><ChevronLeft className="h-5 w-5" /></button><span className="text-xs text-slate-500">{i + 1}/{st.all.length}</span><button aria-label="File sau" className={btn} disabled={i >= st.all.length - 1} onClick={() => go(1)}><ChevronRight className="h-5 w-5" /></button></>}
        {view && view.kind !== 'pdf' && view.kind !== 'none' && <><button aria-label="Thu nhỏ" className={btn} onClick={() => z(-0.1)}><Minus className="h-4 w-4" /></button><button className="w-11 text-xs text-slate-500" title="Về 100%" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button><button aria-label="Phóng to" className={btn} onClick={() => z(0.1)}><Plus className="h-4 w-4" /></button>{view.kind !== 'img' && <button className="rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-100" onClick={() => setFit((n) => n + 1)}>Vừa khung</button>}</>}
        {view && 'url' in view && <a aria-label="Mở ở tab mới" title="Mở ở tab mới" className={btn} href={view.url} target="_blank" rel="noreferrer"><ExternalLink className="h-5 w-5" /></a>}
        <button aria-label="Tải về" title="Tải về" className={btn} onClick={() => downloadFile(f).catch((e) => toast(e.message, 'err'))}><Download className="h-5 w-5" /></button>
        <button aria-label="Đóng" title="Đóng (phím Esc)" className="ml-2 flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700" onClick={() => setSt(null)}><X className="h-4 w-4" />Đóng</button>
      </div>
      {note && <p className="border-b border-amber-100 bg-amber-50 px-4 py-1.5 text-xs text-amber-800">{note}</p>}
      <div className="min-h-0 flex-1 overflow-auto bg-slate-200">
        {!view ? <Spinner /> : view.kind === 'pdf' ? <iframe title={f.name} src={view.url} className="h-full w-full" />
          : view.kind === 'img' ? <div className="flex min-h-full items-center justify-center p-4"><img src={view.url} alt={f.name} style={{ width: zoom === 1 ? undefined : `${zoom * 100}%` }} className={clsx('bg-white shadow', zoom === 1 && 'max-h-[85vh] max-w-full object-contain')} /></div>
          : view.kind === 'none' ? <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-slate-600"><p>{view.msg}</p><Button onClick={() => downloadFile(f).catch((e) => toast(e.message, 'err'))}><Download className="h-4 w-4" />Tải về</Button></div>
          : <Frame key={f.key} zoom={zoom} fit={fit} onZoom={setZoom} onErr={err} blob={view.kind === 'docx' ? view.blob : undefined} html={view.kind === 'xl' ? view.sheets[tab]?.html ?? '' : view.kind === 'doc' ? (view.note ? view.html : `<div class="page">${view.html}</div>`) : undefined} />}
      </div>
      {view?.kind === 'xl' && <div className="flex gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 px-2 py-1">{view.sheets.map((s, n) => <button key={n} onClick={() => { setTab(n); setZoom(s.zoom); }} className={clsx('whitespace-nowrap rounded px-3 py-1 text-sm', n === tab ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-500 hover:bg-white')}>{s.name}</button>)}</div>}
    </div>
  );
}
