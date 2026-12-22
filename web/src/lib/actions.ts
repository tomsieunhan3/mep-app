import { arrayUnion, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import type { ActionCtx, ActionDef, ModuleDef } from '../config/modules';
import { itemsCol } from './hooks';
import { can } from './permissions';
import type { ItemRecord, PermMap, Project, UserProfile } from './types';

export function actionCtx(profile: UserProfile | null, project: Project, perms: PermMap, module: ModuleDef, r: ItemRecord): ActionCtx {
  const uid = profile?.uid ?? '';
  return {
    uid,
    isAssignee: !!uid && r.assignee === uid,
    isCreator: r.createdBy === uid,
    canEdit: can(profile, project, perms, module.key, 'edit') || r.createdBy === uid,
    canApprove: can(profile, project, perms, module.key, 'approve'),
  };
}

export function availableActions(profile: UserProfile | null, project: Project, perms: PermMap, module: ModuleDef, r: ItemRecord): ActionDef[] {
  const c = actionCtx(profile, project, perms, module, r);
  return (module.actions ?? []).filter((a) => a.when(r, c));
}

/** Chuyển trạng thái + ghi lịch sử (ai, lúc nào, thao tác, ghi chú) */
export async function runAction(project: Project, module: ModuleDef, r: ItemRecord, action: ActionDef, uid: string, note?: string) {
  const data: Record<string, any> = {
    [module.statusField!]: action.to,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
    history: arrayUnion({ at: new Date().toISOString(), by: uid, action: action.label, note: note ?? '' }),
  };
  if (action.note) data[action.note.field] = note ?? '';
  if (module.approvalStatuses?.includes(action.to)) {
    data.approvedBy = uid;
    data.approvedAt = serverTimestamp();
  }
  await updateDoc(doc(itemsCol(project.id, module.key), r.id), data);
}
