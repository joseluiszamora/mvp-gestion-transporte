import { authenticatedRequest } from '../auth/api';

export type AuditLogEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: { id: string; name: string; email: string } | null;
  reason: string | null;
  requestId: string;
  createdAt: string;
};

export type AuditPage = {
  scope: 'COMPANY' | 'FINANCIAL';
  data: AuditLogEntry[];
  nextCursor: string | null;
};

export type AuditFilters = {
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
};

function query(filters: AuditFilters, cursor?: string) {
  const params = new URLSearchParams({ limit: '25' });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

export const auditApi = {
  list: (filters: AuditFilters, cursor?: string) =>
    authenticatedRequest<AuditPage>(`/audit-logs?${query(filters, cursor)}`),
};
