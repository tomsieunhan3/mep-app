import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Project } from './types';

/** Gán / đổi / gỡ vai trò của 1 người trong 1 dự án */
export async function setProjectMember(project: Project, uid: string, role: string | null) {
  const ids = new Set(project.memberIds ?? []);
  role ? ids.add(uid) : ids.delete(uid);
  await updateDoc(doc(db, 'projects', project.id), {
    [`members.${uid}`]: role ?? deleteField(),
    memberIds: [...ids],
  });
}
