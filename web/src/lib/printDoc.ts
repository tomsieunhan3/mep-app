/**
 * In tài liệu A4 với lề tự tạo trong trang (không phụ thuộc mục "Lề" của hộp thoại in / máy in):
 * @page margin 0 + bảng có thead/tfoot 15mm lặp lại mỗi trang; lề trái 20mm, phải 15mm (khổ đứng) / 15mm hai bên (khổ ngang).
 */
import { esc } from './print';
import { toast } from '../components/ui';

export function printDoc(title: string, body: string, css = '', landscape = false) {
  const w = window.open('', '_blank');
  if (!w) { toast('Trình duyệt đã chặn cửa sổ in – hãy cho phép cửa sổ bật lên', 'err'); return; }
  const [l, r, width] = landscape ? [15, 15, 267] : [20, 15, 175];
  const base = `*{box-sizing:border-box}html,body{margin:0;padding:0}
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:0}
.pg{border-collapse:collapse;border-spacing:0;margin:0 ${r}mm 0 ${l}mm}.pg>thead>tr>td,.pg>tbody>tr>td,.pg>tfoot>tr>td{padding:0;border:0}
.pg .pt,.pg .pb{height:${landscape ? 12 : 15}mm}.pg .doc{width:${width}mm}
@media screen{body{background:#e5e7eb;padding:16px 0}.pg{background:#fff;margin:0 auto;box-shadow:0 1px 6px rgba(0,0,0,.15);border-left:${l}mm solid #fff;border-right:${r}mm solid #fff;border-collapse:separate}}`;
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${base}${css}</style></head><body>
  <table class="pg"><thead><tr><td><div class="pt"></div></td></tr></thead><tbody><tr><td><div class="doc">${body}</div></td></tr></tbody><tfoot><tr><td><div class="pb"></div></td></tr></tfoot></table>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
  w.document.close();
}
