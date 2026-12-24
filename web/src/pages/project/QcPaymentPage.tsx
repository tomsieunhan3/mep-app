import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Calculator, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../lib/permissions';
import { getModule } from '../../config/modules';
import type { Project } from '../../lib/types';
import { ModuleView } from '../../components/ModuleView';
import SubmittalsPage from './SubmittalsPage';

/**
 * Tab "Nghiệm thu & thanh toán":
 *  - Nghiệm thu – QC: phân hệ qcInspections (đạt / không đạt, NCR) – quyền theo qcInspections
 *  - Khối lượng & thanh toán: hồ sơ nhóm 'thanhtoan' (giai đoạn, quyết toán) của phân hệ records – quyền theo records
 */
export default function QcPaymentPage({ project }: { project: Project }) {
  const { profile, perms } = useAuth();
  const qc = can(profile, project, perms, 'qcInspections', 'view');
  const pay = can(profile, project, perms, 'records', 'view');
  const parts = [
    qc && { key: 'qc', label: 'Nghiệm thu – QC', icon: ShieldCheck },
    pay && { key: 'pay', label: 'Khối lượng & thanh toán', icon: Calculator },
  ].filter(Boolean) as { key: 'qc' | 'pay'; label: string; icon: typeof ShieldCheck }[];
  const [sp] = useSearchParams(), v = sp.get('v');
  const [part, setPart] = useState<'qc' | 'pay'>(parts[0]?.key ?? 'qc');
  useEffect(() => { if (v === 'qc' || v === 'pay') setPart(v); }, [v]);
  const cur = parts.some((p) => p.key === part) ? part : parts[0]?.key;

  if (!parts.length) return <div className="card p-8 text-center text-slate-500">Bạn chưa được phân quyền xem phần này.</div>;
  return (
    <div className="space-y-4">
      {parts.length > 1 && (
        <div className="no-print flex w-fit rounded-lg border border-slate-300 bg-white p-0.5">
          {parts.map((p) => (
            <button key={p.key} onClick={() => setPart(p.key)}
              className={clsx('flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm', cur === p.key ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50')}>
              <p.icon className="h-4 w-4" />{p.label}
            </button>
          ))}
        </div>
      )}
      {cur === 'qc' && <ModuleView key="qc" project={project} module={getModule('qcInspections')!} />}
      {cur === 'pay' && <SubmittalsPage key="pay" project={project} groups={['thanhtoan']} title="KHỐI LƯỢNG & THANH TOÁN" />}
    </div>
  );
}
