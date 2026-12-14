export type RoleOption = {
  id: string;
  code: string;
  name: string;
  userCount?: number;
  permissions?: string[];
};
export type PermissionItem = { id: string; code: string; description: string };
export type Account = {
  id: string;
  emailNormalized: string;
  name: string;
  active?: boolean;
  roles?: RoleOption[];
};
export type Profile = {
  user: { id: string; emailNormalized: string; name: string };
  company: { id: string; name: string };
  roles: string[];
  permissions: string[];
};

type Session = { accessToken: string; accessExpiresAt: string };
type AccountPage = { data: Account[]; nextCursor: string | null };
type RolePage = { data: RoleOption[]; nextCursor: string | null };
type RequestOptions = {
  body?: unknown;
  method?: 'POST' | 'PATCH' | 'DELETE';
  accessToken?: string;
  download?: boolean;
  headers?: Record<string, string>;
};

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly details?: Record<string, unknown>) {
    super(message);
  }
}

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '');

async function request<T>(path: string, { body, method, accessToken, download, headers }: RequestOptions = {}): Promise<T> {
  const file = body instanceof Blob ? body : undefined;
  const response = await fetch(`${apiBase}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    credentials: 'include',
    cache: 'no-store',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': file ? file.type || 'application/octet-stream' : 'application/json' }),
      ...(body !== undefined || method === 'DELETE' ? { 'X-CSRF-Protection': '1' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
    signal: AbortSignal.timeout(file || download ? 60_000 : 15_000),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      typeof error.message === 'string' ? error.message : 'No se pudo completar la solicitud.',
      typeof error.code === 'string' ? error.code : undefined,
      error.details && typeof error.details === 'object' ? error.details as Record<string, unknown> : undefined,
    );
  }
  if (download) return await response.blob() as T;
  return response.status === 204 ? undefined as T : response.json();
}

async function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  if (navigator.locks) return await navigator.locks.request('transporte:auth-session', operation);
  return operation();
}

let session: Session | undefined;
let restoring: Promise<Profile> | undefined;

async function renew() {
  session = undefined;
  session = await request<Session>('/auth/refresh', { body: { client: 'web' } });
  return session;
}

export function authenticatedRequest<T>(path: string, options: RequestOptions = {}) {
  return withSessionLock(async () => {
    const expired = !session || Date.parse(session.accessExpiresAt) <= Date.now();
    const current = expired ? await renew() : session!;
    try {
      return await request<T>(path, { ...options, accessToken: current.accessToken });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      const renewed = await renew();
      return request<T>(path, { ...options, accessToken: renewed.accessToken });
    }
  });
}

export const authApi = {
  login: (email: string, password: string) => withSessionLock(async () => {
    session = await request<Session>('/auth/login', { body: { client: 'web', email, password } });
    return request<Profile>('/auth/me', { accessToken: session.accessToken });
  }),
  restore: () => restoring ??= withSessionLock(async () => {
    const current = await renew();
    return request<Profile>('/auth/me', { accessToken: current.accessToken });
  }).finally(() => { restoring = undefined; }),
  logout: () => withSessionLock(async () => {
    await request<void>('/auth/logout', { body: { client: 'web' } });
    session = undefined;
  }),
  clearAccess: () => { session = undefined; },
  accounts: (cursor?: string, includeInactive = false) => {
    const params = new URLSearchParams({ limit: '25', includeInactive: String(includeInactive) });
    if (cursor) params.set('cursor', cursor);
    return authenticatedRequest<AccountPage>(`/users?${params}`);
  },
  roles: () => authenticatedRequest<RolePage>('/roles?limit=50'),
  permissions: () => authenticatedRequest<{ data: PermissionItem[] }>('/roles/permissions'),
  createRole: (body: { code: string; name: string; permissionCodes: string[] }) =>
    authenticatedRequest<RoleOption>('/roles', { method: 'POST', body }),
  updateRole: (id: string, body: { name?: string; permissionCodes?: string[] }) =>
    authenticatedRequest<RoleOption>(`/roles/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  createUser: (body: { name: string; email: string; password: string; roleIds: string[] }) =>
    authenticatedRequest<Account>('/users', { method: 'POST', body }),
  updateUser: (id: string, body: { name?: string; active?: boolean; roleIds?: string[] }) =>
    authenticatedRequest<Account>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  changePassword: (id: string, password: string) => authenticatedRequest<void>(
    `/users/${encodeURIComponent(id)}/password`,
    { method: 'PATCH', body: { password } },
  ),
};

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'No se pudo conectar. Verifica tu conexión e inténtalo de nuevo.';
}
