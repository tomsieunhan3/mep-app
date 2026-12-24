import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { mergePermissions, PERMS_VERSION } from '../lib/permissions';
import type { PermMap, UserProfile } from '../lib/types';
import { applySystems } from '../lib/systems';
import { SYSTEMS } from '../config/modules';
import { applyCustomRoles, type CustomRole } from '../config/roles';

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  users: Record<string, UserProfile>;
  userList: UserProfile[];
  perms: PermMap;
  permsInitialized: boolean;
  permsOutdated: boolean;
  /** danh sách hệ (cài đặt tại trang Phân quyền) */
  systems: string[];
  /** bộ phận tự thêm (đã gộp vào PROJECT_ROLES) */
  customRoles: CustomRole[];
  /** tab hiện sẵn theo bộ phận do Giám đốc chọn (config/tabs) */
  tabsCfg: Record<string, string[]>;
  loading: boolean;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState>(null as unknown as AuthState);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [users, setUsers] = useState<Record<string, UserProfile>>({});
  const [perms, setPerms] = useState<PermMap>(mergePermissions(null));
  const [permsInitialized, setPermsInitialized] = useState(true);
  const [permsOutdated, setPermsOutdated] = useState(false);
  const [systems, setSystems] = useState<string[]>([...SYSTEMS]);
  const [customRoles, setCustomRoles] = useState<CustomRole[]>([]);
  const [tabsCfg, setTabsCfg] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setUser(u);
        if (!u) {
          setProfile(null);
          setLoading(false);
          return;
        }
        // Tạo hồ sơ lần đầu đăng nhập (mặc định là Nhân viên)
        const ref = doc(db, 'users', u.uid);
        const snap = await getDoc(ref).catch(() => null);
        if (snap && !snap.exists()) {
          await setDoc(ref, {
            uid: u.uid,
            displayName: u.displayName || u.email?.split('@')[0] || 'Người dùng',
            email: u.email,
            photoURL: u.photoURL ?? null,
            role: 'member',
            active: true,
            createdAt: serverTimestamp(),
          });
        }
      }),
    [],
  );

  useEffect(() => {
    if (!user) return;
    const un1 = onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (s.exists()) {
        setProfile(s.data() as UserProfile);
        setLoading(false);
      }
    });
    const un2 = onSnapshot(collection(db, 'users'), (s) => {
      const map: Record<string, UserProfile> = {};
      s.forEach((d) => (map[d.id] = d.data() as UserProfile));
      setUsers(map);
    });
    const un3 = onSnapshot(doc(db, 'config', 'permissions'), (s) => {
      setPermsInitialized(s.exists());
      setPermsOutdated(s.exists() && (s.data().version ?? 1) < PERMS_VERSION);
      setPerms(mergePermissions(s.exists() ? (s.data().modules as PermMap) : null, s.data()?.version ?? 1));
    });
    const un4 = onSnapshot(doc(db, 'config', 'systems'), (s) => setSystems(applySystems(s.exists() ? s.data().list : null)), () => {});
    const un5 = onSnapshot(doc(db, 'config', 'roles'), (s) => setCustomRoles(applyCustomRoles(s.exists() ? s.data().list : null)), () => {});
    const un6 = onSnapshot(doc(db, 'config', 'tabs'), (s) => setTabsCfg((s.exists() ? s.data().map : null) ?? {}), () => {});
    return () => { un1(); un2(); un3(); un4(); un5(); un6(); };
  }, [user]);

  const value = useMemo<AuthState>(
    () => ({
      user, profile, users, perms, permsInitialized, permsOutdated, systems, customRoles, tabsCfg, loading,
      userList: Object.values(users).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi')),
      logout: () => signOut(auth),
    }),
    [user, profile, users, perms, permsInitialized, permsOutdated, systems, customRoles, tabsCfg, loading],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
