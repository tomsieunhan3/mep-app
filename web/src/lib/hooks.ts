import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { useAuth } from '../context/AuthContext';
import { isDirector } from './permissions';
import type { ItemRecord, Project } from './types';

/** Danh sách dự án: Giám đốc thấy tất cả, nhân viên thấy dự án mình tham gia */
export function useProjects() {
  const { profile } = useAuth();
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    if (!profile) return;
    const base = collection(db, 'projects');
    const q = isDirector(profile) ? query(base) : query(base, where('memberIds', 'array-contains', profile.uid));
    return onSnapshot(
      q,
      (s) => setProjects(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Project).sort((a, b) => a.name.localeCompare(b.name, 'vi'))),
      () => setProjects([]),
    );
  }, [profile?.uid, profile?.role]);
  return projects;
}

export function useProject(id?: string) {
  const [project, setProject] = useState<Project | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    return onSnapshot(doc(db, 'projects', id), (s) => setProject(s.exists() ? ({ id: s.id, ...s.data() } as Project) : null), () => setProject(null));
  }, [id]);
  return project;
}

export const itemsCol = (projectId: string, moduleKey: string) => collection(db, 'projects', projectId, 'modules', moduleKey, 'items');

export function useItems(projectId: string, moduleKey: string, enabled = true) {
  const [items, setItems] = useState<ItemRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    setItems(null);
    return onSnapshot(
      query(itemsCol(projectId, moduleKey), orderBy('createdAt', 'desc')),
      (s) => setItems(s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as ItemRecord)),
      (e) => { setError(e.message); setItems([]); },
    );
  }, [projectId, moduleKey, enabled]);
  return { items, error };
}

/** Danh mục dùng chung toàn công ty: vật tư ('catalog'), tổ đội ('teams') */
export function useGlobal<T>(name: 'catalog' | 'teams' | 'suppliers') {
  const [rows, setRows] = useState<T[] | null>(null);
  useEffect(() => onSnapshot(collection(db, name), (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }) as T)), () => setRows([])), [name]);
  return rows;
}

/** Theo dõi nhiều phân hệ cùng lúc (dùng cho trường liên kết, bảng điều hành) */
export function useMultiItems(projectId: string, mods: string[]) {
  const [data, setData] = useState<Record<string, ItemRecord[]>>({});
  useEffect(() => {
    const uns = mods.map((m) => onSnapshot(query(itemsCol(projectId, m)),
      (s) => setData((d) => ({ ...d, [m]: s.docs.map((x) => ({ id: x.id, ...x.data() }) as ItemRecord) })), () => setData((d) => ({ ...d, [m]: [] }))));
    return () => uns.forEach((u) => u());
  }, [projectId, mods.join()]);
  return data;
}
