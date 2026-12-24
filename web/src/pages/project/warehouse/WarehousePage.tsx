import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { useAuth } from '../../../context/AuthContext';
import { useWhDocs } from '../../../lib/flows';
import { useGlobal, useItems } from '../../../lib/hooks';
import { can } from '../../../lib/permissions';
import type { Project } from '../../../lib/types';
import type { CatItem, Contract, DocType, Quota, Supplier, Team, WhDoc } from '../../../lib/warehouse';
import { Spinner, toast } from '../../../components/ui';
import { reqProg, type Req } from '../MaterialRequestsPage';
import { stock as stockOf } from '../../../lib/warehouse';
import { DocForm } from './DocForm';
import { DocDetail } from './DocDetail';
import { DocList, HoldingsView, LookupView, OverviewView, StockView, Stocktake } from './Views';
import { QuotaView } from './Quotas';
import { ContractView } from './Contracts';
import { CatalogView } from './Catalog';
import { ImportData } from './ImportData';

/** Dữ liệu dùng chung cho các màn hình kho */
export interface WH {
  project: Project;
  docs: WhDoc[];
  quotas: Quota[];
  contracts: Contract[];
  catalog: CatItem[];
  teams: Team[];
  suppliers: Supplier[];
  /** mở màn hình nhập dữ liệu từ Excel */
  importXlsx: () => void;
  item: (code: string) => CatItem | undefined;
  canDoc: (a: 'create' | 'edit' | 'delete') => boolean;
  canQuota: (a: 'view' | 'create' | 'edit' | 'delete') => boolean;
  canContract: (a: 'view' | 'create' | 'edit' | 'delete') => boolean;
  newDoc: (t: DocType, preset?: Partial<WhDoc>) => void;
  openDoc: (d: WhDoc) => void;
  editDoc: (d: WhDoc) => void;
  go: (tab: string) => void;
}

const TABS: { key: string; label: string; need?: 'quota' | 'contract' }[] = [
  { key: 'overview', label: 'Tổng quan kho' },
  { key: 'Nhập', label: 'Nhập vật tư về' },
  { key: 'Xuất', label: 'Bàn giao tổ đội' },
  { key: 'Hoàn trả', label: 'Hoàn trả' },
  { key: 'Hao hụt', label: 'Hao hụt & kiểm kê' },
  { key: 'stock', label: 'Xuất nhập tồn' },
  { key: 'hold', label: 'Vật tư tại tổ đội' },
  { key: 'lookup', label: 'Tra cứu & thống kê' },
  { key: 'quota', label: 'Định mức theo tầng', need: 'quota' },
  { key: 'contract', label: 'Hợp đồng', need: 'contract' },
  { key: 'catalog', label: 'Danh mục & tổ đội' },
];

export default function WarehousePage({ project }: { project: Project }) {
  const { profile, perms } = useAuth();
  const cq = (a: any) => can(profile, project, perms, 'quotas', a);
  const cc = (a: any) => can(profile, project, perms, 'contracts', a);
  const docsRaw = useWhDocs(project.id), nav = useNavigate();
  const { items: quotasRaw } = useItems(project.id, 'quotas', cq('view'));
  const { items: ctRaw } = useItems(project.id, 'contracts', cc('view'));
  const catalogRaw = useGlobal<CatItem>('catalog');
  const teamsRaw = useGlobal<Team>('teams');
  const suppliersRaw = useGlobal<Supplier>('suppliers');
  const [tab, setTab] = useState('overview'), [imp, setImp] = useState(false);
  const [form, setForm] = useState<Partial<WhDoc> | null>(null);
  const [view, setView] = useState<WhDoc | null>(null);
  const [stk, setStk] = useState(false);
  const [sp, setSp] = useSearchParams();
  // mở thẳng một thẻ từ ô Tìm mục: ?v=stock
  useEffect(() => { const v = sp.get('v'); if (v && TABS.some((t) => t.key === v)) { setTab(v); setSp({}, { replace: true }); } }, [sp]);
  const fromReq = sp.get('req');
  const { items: reqItems } = useItems(project.id, 'materialRequests', !!fromReq);

  const catalog = useMemo(() => [...(catalogRaw ?? [])].sort((a, b) => a.code.localeCompare(b.code, 'vi')), [catalogRaw]);
  const byCode = useMemo(() => new Map(catalog.map((i) => [i.code, i])), [catalog]);
  const docs: WhDoc[] = docsRaw ?? [];

  // Lập phiếu nhập / bàn giao theo đề xuất (mở từ màn hình Đề xuất vật tư)
  useEffect(() => {
    if (!fromReq || !docsRaw || !catalogRaw || !reqItems) return;
    const t = (sp.get('t') === 'Xuất' ? 'Xuất' : 'Nhập') as DocType;
    const r = reqItems.find((x) => x.no === fromReq) as Req | undefined;
    setSp({}, { replace: true });
    if (!r || !Array.isArray(r.lines)) return void toast('Không tìm thấy đề xuất ' + fromReq, 'err');
    const pg = reqProg(r, docs), st = stockOf(docs);
    const L = r.lines.map((l) => {
      const a = +(l.appr ?? l.qty) || 0, x = pg[l.code];
      const rem = t === 'Nhập' ? a - x.recv : Math.min(a - x.iss, Math.max(st[l.code] ?? 0, 0));
      return { code: l.code, qty: rem > 0 ? rem : 0, note: l.note ?? '', loc: t === 'Xuất' ? l.loc ?? '' : '' };
    }).filter((l) => l.qty > 0 && byCode.has(l.code));
    const skip = r.lines.filter((l) => !byCode.has(l.code)).length;
    if (!L.length) return void toast(t === 'Nhập' ? 'Đề xuất này đã nhập về đủ.' : 'Kho dự án chưa có vật tư để cấp theo đề xuất này. Hãy nhập vật tư về trước.', 'err');
    if (skip) toast(`${skip} dòng vật tư chưa có trong danh mục nên không đưa vào phiếu.`, 'err');
    setTab(t);
    setForm({ type: t, req: r.no, team: r.team, sys: '', note: `Theo đề xuất ${r.no}${r.desc ? ' – ' + r.desc : ''}`, ...(t === 'Nhập' ? { sup: 'Phòng vật tư' } : {}), lines: L });
  }, [fromReq, docsRaw, catalogRaw, reqItems]);

  if (!docsRaw || !catalogRaw || !teamsRaw) return <Spinner />;

  const W: WH = {
    project, docs, catalog,
    quotas: (quotasRaw ?? []) as Quota[],
    contracts: (ctRaw ?? []) as Contract[],
    teams: teamsRaw.filter((t) => !t.proj || t.proj === project.id).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    suppliers: [...(suppliersRaw ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    importXlsx: () => setImp(true),
    item: (c) => byCode.get(c),
    canDoc: (a) => can(profile, project, perms, 'whDocs', a),
    canQuota: cq, canContract: cc,
    newDoc: (t, preset) => setForm({ type: t, ...preset }),
    openDoc: (d) => (d.tf ? nav(`/projects/${project.id}/transfers?id=${d.tf}`) : setView(d)),
    editDoc: (d) => { setView(null); setForm(d); },
    go: (t) => (t === 'Nhận chuyển' || t === 'Chuyển đi' ? nav(`/projects/${project.id}/transfers`) : setTab(t)),
  };
  const tabs = TABS.filter((t) => (t.need === 'quota' ? cq('view') : t.need === 'contract' ? cc('view') : true));
  const fresh = view ? docs.find((d) => d.id === view.id) ?? view : null;

  return (
    <div className="space-y-4">
      <div className="no-print">
        <div className="seg flex-wrap">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={clsx('rounded-lg px-3 py-1.5 text-sm transition', tab === t.key ? 'seg-on' : 'text-slate-700 hover:bg-slate-50')}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && <OverviewView W={W} />}
      {(['Nhập', 'Xuất', 'Hoàn trả', 'Hao hụt'] as DocType[]).includes(tab as DocType) && (
        <DocList W={W} type={tab as DocType} extra={tab === 'Hao hụt' && W.canDoc('create') ? () => setStk(true) : undefined} />
      )}
      {tab === 'stock' && <StockView W={W} />}
      {tab === 'hold' && <HoldingsView W={W} />}
      {tab === 'lookup' && <LookupView W={W} />}
      {tab === 'quota' && <QuotaView W={W} />}
      {tab === 'contract' && <ContractView W={W} />}
      {tab === 'catalog' && <CatalogView W={W} />}

      {form && <DocForm W={W} initial={form} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); setView(d); }} />}
      {fresh && <DocDetail W={W} doc={fresh} onClose={() => setView(null)} />}
      {imp && <ImportData W={W} onClose={() => setImp(false)} />}
      {stk && <Stocktake W={W} onClose={() => setStk(false)} />}
    </div>
  );
}
