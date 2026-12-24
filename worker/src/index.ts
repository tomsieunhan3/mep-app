/**
 * Cloudflare Worker – cổng lưu trữ file R2 cho app Phòng KT Thi công MEP
 *
 *  POST   /upload?projectId=&module=&name=   (body = file)   → cần quyền "create"
 *  GET    /file?key=                                         → cần quyền "view"
 *  DELETE /file?key=                                         → cần quyền "create" | "edit" | "delete"
 *  GET    /admin/list?cursor=  · POST /admin/delete {keys}   → chỉ Quản trị hệ thống (trang Quản trị → Bộ nhớ file)
 *
 * Xác thực: Firebase ID token (header Authorization: Bearer <token>)
 * Phân quyền: đọc users / projects / config/permissions qua Firestore REST
 *             bằng chính token của người dùng (Firestore Rules vẫn được áp dụng).
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface Env {
  BUCKET: R2Bucket;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGINS: string;
  MAX_UPLOAD_MB?: string;
}

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

type Action = 'view' | 'create' | 'edit' | 'delete' | 'approve';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    const cors: Record<string, string> = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    const fail = (msg: string, status: number) => new Response(msg, { status, headers: cors });

    try {
      const url = new URL(req.url);
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      if (!token) return fail('Thiếu token', 401);
      const uid = await verifyToken(token, env.FIREBASE_PROJECT_ID).catch(() => null);
      if (!uid) return fail('Token không hợp lệ', 401);

      // ---------- UPLOAD ----------
      if (url.pathname === '/upload' && req.method === 'POST') {
        const projectId = url.searchParams.get('projectId') ?? '';
        const module = url.searchParams.get('module') ?? '';
        const name = (url.searchParams.get('name') ?? 'file').slice(0, 200);
        if (!/^[\w-]+$/.test(projectId) || !/^[\w-]+$/.test(module)) return fail('Tham số không hợp lệ', 400);
        if (!(await checkAccess(env, token, uid, projectId, module, ['create', 'edit'])))
          return fail('Bạn không có quyền tải file lên phân hệ này', 403);

        const max = Number(env.MAX_UPLOAD_MB ?? 100) * 1024 * 1024;
        const size = Number(req.headers.get('Content-Length') ?? 0);
        if (size > max) return fail(`File vượt quá ${env.MAX_UPLOAD_MB} MB`, 413);

        const body = await req.arrayBuffer();
        if (body.byteLength > max) return fail(`File vượt quá ${env.MAX_UPLOAD_MB} MB`, 413);
        const type = req.headers.get('Content-Type') || 'application/octet-stream';
        const safe = name.replace(/[\\/:*?"<>|#%]+/g, '_');
        const key = `projects/${projectId}/${module}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${safe}`;
        await env.BUCKET.put(key, body, {
          httpMetadata: { contentType: type },
          customMetadata: { uploadedBy: uid, originalName: name },
        });
        return json({ key, name, size: body.byteLength, type });
      }

      // ---------- FILE (GET / DELETE) ----------
      if (url.pathname === '/file') {
        const key = url.searchParams.get('key') ?? '';
        const parts = key.split('/');
        if (parts[0] !== 'projects' || parts.length < 4 || key.includes('..')) return fail('Key không hợp lệ', 400);
        const [, projectId, module] = parts;

        if (req.method === 'GET') {
          if (!(await checkAccess(env, token, uid, projectId, module, ['view']))) return fail('Không có quyền', 403);
          const obj = await env.BUCKET.get(key);
          if (!obj) return fail('Không tìm thấy file', 404);
          const name = obj.customMetadata?.originalName ?? parts[parts.length - 1];
          return new Response(obj.body, {
            headers: {
              ...cors,
              'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
              'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
              'Cache-Control': 'private, max-age=3600',
            },
          });
        }
        if (req.method === 'DELETE') {
          if (!(await checkAccess(env, token, uid, projectId, module, ['create', 'edit', 'delete']))) return fail('Không có quyền', 403);
          await env.BUCKET.delete(key);
          return json({ ok: true });
        }
      }
      // ---------- QUẢN TRỊ BỘ NHỚ (chỉ admin) ----------
      if (url.pathname === '/admin/list' || url.pathname === '/admin/delete') {
        const user = await fsGet(env, token, `users/${uid}`);
        if (!user || user.active !== true || user.role !== 'admin') return fail('Chỉ Quản trị hệ thống được dùng', 403);
        if (url.pathname === '/admin/list' && req.method === 'GET') {
          const r = await env.BUCKET.list({ limit: 1000, cursor: url.searchParams.get('cursor') || undefined, include: ['httpMetadata', 'customMetadata'] } as R2ListOptions);
          return json({
            files: r.objects.map((o) => ({ key: o.key, size: o.size, at: o.uploaded.toISOString(), name: o.customMetadata?.originalName ?? o.key.split('/').pop(), by: o.customMetadata?.uploadedBy ?? '', type: o.httpMetadata?.contentType ?? '' })),
            cursor: r.truncated ? r.cursor : null,
          });
        }
        if (url.pathname === '/admin/delete' && req.method === 'POST') {
          const { keys } = (await req.json()) as { keys?: unknown };
          if (!Array.isArray(keys) || !keys.length || keys.length > 1000 || keys.some((k) => typeof k !== 'string' || !k.startsWith('projects/'))) return fail('Danh sách file không hợp lệ', 400);
          await env.BUCKET.delete(keys as string[]);
          return json({ ok: true, deleted: keys.length });
        }
      }
      return fail('Not found', 404);
    } catch (e: any) {
      return fail(`Lỗi máy chủ: ${e?.message ?? e}`, 500);
    }
  },
};

async function verifyToken(token: string, projectId: string): Promise<string> {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (!payload.sub) throw new Error('no sub');
  return payload.sub;
}

/** Kiểm tra quyền giống hệt logic của app & Firestore Rules */
async function checkAccess(env: Env, token: string, uid: string, projectId: string, module: string, actions: Action[]) {
  const [user, project, perms] = await Promise.all([
    fsGet(env, token, `users/${uid}`),
    fsGet(env, token, `projects/${projectId}`),
    fsGet(env, token, 'config/permissions'),
  ]);
  if (!user || user.active !== true) return false;
  if (user.role === 'admin' || user.role === 'director') return true;
  const role = project?.members?.[uid];
  if (!role) return false;
  if (role === 'cht') return true;
  const mp = perms?.modules?.[module] ?? {};
  return actions.some((a) => Array.isArray(mp[a]) && mp[a].includes(role));
}

/** Đọc 1 document Firestore qua REST bằng ID token của người dùng */
async function fsGet(env: Env, token: string, path: string): Promise<any | null> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) return null;
  const doc = (await res.json()) as { fields?: Record<string, any> };
  return doc.fields ? decodeFields(doc.fields) : {};
}

function decodeValue(v: any): any {
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields ?? {});
  return null;
}
function decodeFields(f: Record<string, any>) {
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decodeValue(v)]));
}
