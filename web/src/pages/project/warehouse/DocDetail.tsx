import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Pencil, Printer, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { itemsCol } from '../../../lib/hooks';
import { docHtml, openPrint } from '../../../lib/print';
import { fmtDate, fmtNum } from '../../../lib/format';
import { deleteFile } from '../../../lib/r2';
import { DOC_TYPES, FILE_GROUPS, missingInsp, missingSign, type FileGroups, type WhDoc } from '../../../lib/warehouse';
import { FieldInput } from '../../../components/FieldInput';
import { Badge, Button, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const MOD = 'whDocs';

export function printDoc(W: WH, d: WhDoc) {
  const tm = W.teams.find((t) => t.name === d.team);
  openPrint(d.no, docHtml(d, { projectName: W.project.name, projectCode: W.project.code, projectAddr: W.project.location, item: W.item, team: tm }));
}

export function DocDetail({ W, doc: d, onClose }: { W: WH; doc: WhDoc; onClose: () => void }) {
  const { profile, users } = useAuth();
  const T = DOC_TYPES[d.type];
  const canEdit = W.canDoc('edit') || d.createdBy === profile?.uid;

  async function setFiles(key: keyof FileGroups, v: any) {
    try { await updateDoc(doc(itemsCol(W.project.id, MOD), d.id), { [`files.${key}`]: v, updatedAt: serverTimestamp(), updatedBy: profile!.uid }); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền sửa phiếu' : e.message, 'err'); }
  }
  async function remove() {
    if (!confirm(`Xóa phiếu ${d.no}? Tồn kho sẽ được tính lại.`)) return;
    try {
      await deleteDoc(doc(itemsCol(W.project.id, MOD), d.id));
      Object.values(d.files ?? {}).flat().forEach((f) => f && deleteFile(f.key).catch(() => {}));
      toast('Đã xóa phiếu'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền xóa phiếu' : e.message, 'err'); }
  }

  return (
    <Modal open wide onClose={onClose} title={<span className="flex items-center gap-2">{d.no} <Badge className={T.color}>{T.label}</Badge></span>}
      footer={<>
        {W.canDoc('delete') && <Button variant="danger" onClick={remove}><Trash2 className="h-4 w-4" />Xóa</Button>}
        <Button variant="secondary" onClick={() => printDoc(W, d)}><Printer className="h-4 w-4" />In phiếu</Button>
        {canEdit && <Button onClick={() => W.editDoc(d)}><Pencil className="h-4 w-4" />Sửa</Button>}
      </>}>
      <div className="space-y-4 text-sm">
        {(missingSign(d) || missingInsp(d)) && (
          <div className="flex flex-wrap gap-2">
            {missingInsp(d) && <Badge className="bg-amber-100 text-amber-800"><AlertTriangle className="mr-1 h-3 w-3" />Thiếu biên bản nghiệm thu – cần bổ sung</Badge>}
            {missingSign(d) && <Badge className="bg-amber-100 text-amber-800"><AlertTriangle className="mr-1 h-3 w-3" />Chưa có bản cứng đã ký</Badge>}
          </div>
        )}
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          <Info l="Ngày" v={fmtDate(d.date)} />
          {d.type === 'Nhập' ? <><Info l="Nhà cung cấp" v={d.sup} /><Info l="Số phiếu giao hàng NCC" v={d.dn} />
            <Info l="Nghiệm thu" v={<Badge className={d.insp === 'Đạt' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}>{d.insp}</Badge>} />
            <Info l="CO" v={d.co} /><Info l="CQ" v={d.cq} />
            {d.inspNote && <div className="sm:col-span-3"><Info l="Vướng mắc nghiệm thu" v={d.inspNote} /></div>}</>
            : <><Info l="Tổ đội" v={d.team || 'Tại kho'} /><Info l={d.type === 'Hao hụt' ? 'Lý do' : 'Số đề xuất'} v={d.type === 'Hao hụt' ? d.reason : d.req} />
              {(d.sys || d.loc) && <Info l="Hệ / vị trí" v={[d.sys, d.loc].filter(Boolean).join(' · ')} />}</>}
          <Info l="Người lập" v={users[d.createdBy]?.displayName} />
          {d.note && <div className="sm:col-span-2"><Info l="Ghi chú" v={d.note} /></div>}
        </div>
        <table className="w-full">
          <thead className="bg-slate-50"><tr><th className="th">Mã</th><th className="th">Vật tư</th><th className="th">ĐVT</th><th className="th text-right">Số lượng</th>{d.lines.some((l) => l.loc) && <th className="th">Vị trí</th>}<th className="th">Ghi chú</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.lines.map((l, i) => { const it = W.item(l.code); return (
              <tr key={i}><td className="td font-medium">{l.code}</td><td className="td">{it?.name ?? <span className="text-rose-600">(không còn trong danh mục)</span>}{it?.spec && <span className="text-xs text-slate-400"> {it.spec}</span>}</td>
                <td className="td">{it?.unit}</td><td className="td text-right font-semibold">{fmtNum(l.qty)}</td>{d.lines.some((x) => x.loc) && <td className="td">{l.loc}</td>}<td className="td">{l.note}</td></tr>
            ); })}
          </tbody>
        </table>
        <div className="grid gap-3 sm:grid-cols-2">
          {FILE_GROUPS.filter((g) => !g.only || g.only === d.type).map((g) => (
            <div key={g.key}>
              <p className="label">{g.label}</p>
              {canEdit
                ? <FieldInput field={{ key: g.key, label: g.label, type: 'files' }} value={d.files?.[g.key] ?? []} project={W.project} moduleKey={MOD} onChange={(v) => setFiles(g.key, v)} />
                : (d.files?.[g.key]?.length ? <FieldInput field={{ key: g.key, label: g.label, type: 'files' }} value={d.files[g.key]} project={W.project} moduleKey={MOD} onChange={() => {}} /> : <p className="text-slate-400">Chưa có</p>)}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

const Info = ({ l, v }: { l: string; v: any }) => (<div><p className="label">{l}</p><div>{v || <span className="text-slate-300">—</span>}</div></div>);
