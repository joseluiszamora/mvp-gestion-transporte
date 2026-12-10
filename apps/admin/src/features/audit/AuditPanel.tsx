import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage } from '../auth/api';
import { auditApi } from './api';
import type { AuditFilters, AuditLogEntry } from './api';

export function AuditPanel({
  isAdmin,
  onExpired,
}: {
  isAdmin: boolean;
  onExpired: (message: string) => void;
}) {
  const [filters, setFilters] = useState<AuditFilters>({});
  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (nextFilters: AuditFilters, cursor?: string) => {
    setBusy(true);
    setError('');
    try {
      const page = await auditApi.list(nextFilters, cursor);
      setRows((current) => (cursor ? [...current, ...page.data] : page.data));
      setNextCursor(page.nextCursor);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      } else {
        setError(errorMessage(failure));
      }
    } finally {
      setBusy(false);
    }
  }, [onExpired]);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilters({
      entityType: String(form.get('entityType') ?? '').trim() || undefined,
      action: String(form.get('action') ?? '').trim() || undefined,
      from: String(form.get('from') ?? '') || undefined,
      to: String(form.get('to') ?? '') || undefined,
    });
  }

  return (
    <section className="finance-panel mt-6" aria-labelledby="audit-title">
      <div className="finance-heading">
        <div>
          <p className="finance-eyebrow">Registro inmutable · Solo lectura</p>
          <h2 id="audit-title">Bitácora de auditoría</h2>
          <p className="finance-hint">
            {isAdmin
              ? 'Eventos de acceso, finanzas, vehículos, catálogos e importaciones de la empresa.'
              : 'Cambios financieros auditados de la empresa.'}
          </p>
        </div>
      </div>

      <form className="finance-filters" onSubmit={applyFilters}>
        {isAdmin && (
          <label>Entidad
            <select name="entityType" defaultValue={filters.entityType ?? ''}>
              <option value="">Todas</option>
              <option value="financial-movement">Movimientos</option>
              <option value="import-batch">Importaciones</option>
              <option value="vehicle">Vehículos</option>
              <option value="user">Usuarios / Acceso</option>
            </select>
          </label>
        )}
        <label>Acción
          <input name="action" type="text" placeholder="Ej. MOVEMENT_CREATED" defaultValue={filters.action ?? ''} />
        </label>
        <label>Desde<input name="from" type="date" defaultValue={filters.from ?? ''} /></label>
        <label>Hasta<input name="to" type="date" defaultValue={filters.to ?? ''} /></label>
        <button className="finance-secondary" disabled={busy}>{busy ? 'Cargando…' : 'Filtrar'}</button>
      </form>

      {error && <p className="finance-alert" role="alert">{error}</p>}
      {rows.length === 0 && !busy && <p className="finance-empty">No hay eventos de auditoría para estos filtros.</p>}

      {rows.length > 0 && (
        <div className="finance-table-scroll mt-3">
          <table className="finance-table">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Actor</th>
                <th scope="col">Acción</th>
                <th scope="col">Entidad</th>
                <th scope="col">Motivo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.createdAt).toLocaleString('es-BO')}</td>
                  <td>{entry.actor?.name ?? 'Sistema'}</td>
                  <td><code>{entry.action}</code></td>
                  <td>{entry.entityType}</td>
                  <td>{entry.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {nextCursor && (
        <button className="finance-secondary finance-more" type="button" disabled={busy} onClick={() => void load(filters, nextCursor)}>
          {busy ? 'Cargando…' : 'Ver más eventos'}
        </button>
      )}
    </section>
  );
}
