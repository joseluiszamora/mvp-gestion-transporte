import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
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
    <section className="space-y-5" aria-labelledby="audit-title">
      <div>
        <h1 id="audit-title" className="text-2xl font-bold tracking-tight">Bitácora de auditoría</h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? 'Registro inmutable de acceso, finanzas, vehículos, catálogos e importaciones de la empresa.'
            : 'Registro inmutable de cambios financieros auditados de la empresa.'}
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <form className="grid grid-cols-1 items-end gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={applyFilters}>
          {isAdmin && (
            <div className="space-y-1.5">
              <Label htmlFor="audit-entity">Entidad</Label>
              <Select id="audit-entity" name="entityType" defaultValue={filters.entityType ?? ''}>
                <option value="">Todas</option>
                <option value="financial-movement">Movimientos</option>
                <option value="import-batch">Importaciones</option>
                <option value="vehicle">Vehículos</option>
                <option value="user">Usuarios / Acceso</option>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="audit-action">Acción</Label>
            <Input id="audit-action" name="action" type="text" placeholder="Ej. MOVEMENT_CREATED" defaultValue={filters.action ?? ''} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-from">Desde</Label>
            <Input id="audit-from" name="from" type="date" defaultValue={filters.from ?? ''} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-to">Hasta</Label>
            <Input id="audit-to" name="to" type="date" defaultValue={filters.to ?? ''} />
          </div>
          <Button variant="secondary" disabled={busy}>{busy ? 'Cargando…' : 'Filtrar'}</Button>
        </form>

        {error && <Alert variant="destructive">{error}</Alert>}
        {rows.length === 0 && !busy && (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay eventos de auditoría para estos filtros.</p>
        )}

        {rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Acción</TableHead>
                <TableHead>Entidad</TableHead>
                <TableHead>Motivo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-xs">{new Date(entry.createdAt).toLocaleString('es-BO')}</TableCell>
                  <TableCell className="font-medium">{entry.actor?.name ?? 'Sistema'}</TableCell>
                  <TableCell><Badge variant="outline" className="font-mono">{entry.action}</Badge></TableCell>
                  <TableCell className="text-muted-foreground">{entry.entityType}</TableCell>
                  <TableCell>{entry.reason ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {nextCursor && (
          <Button variant="outline" disabled={busy} onClick={() => void load(filters, nextCursor)}>
            {busy ? 'Cargando…' : 'Ver más eventos'}
          </Button>
        )}
        </CardContent>
      </Card>
    </section>
  );
}
