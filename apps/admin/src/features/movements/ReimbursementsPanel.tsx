import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle2, Download, HandCoins, Upload } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Avatar } from '../../components/ui/avatar';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { movementApi, sumMoneyValues } from './api';
import type { ReimbursementsResponse } from './api';

function todayBo() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || 'US';
}

export function ReimbursementsPanel({
  canManage,
  onExpired,
}: {
  canManage: boolean;
  onExpired: (message: string) => void;
}) {
  const [data, setData] = useState<ReimbursementsResponse>();
  const [paymentMethods, setPaymentMethods] = useState<Entry[]>([]);
  const [filterUserId, setFilterUserId] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    } else {
      setError(errorMessage(failure));
    }
  }, [onExpired]);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [res, cats] = await Promise.all([
        movementApi.reimbursements(),
        catalogApi.options(),
      ]);
      setData(res);
      setPaymentMethods(cats.catalogs['payment-methods']);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const visiblePending = useMemo(() => {
    const rows = data?.pendingMovements ?? [];
    return filterUserId ? rows.filter((m) => m.relatedUser?.id === filterUserId) : rows;
  }, [data, filterUserId]);

  const selectedMovements = useMemo(
    () => (data?.pendingMovements ?? []).filter((m) => selectedIds.includes(m.id)),
    [data, selectedIds],
  );
  const selectedUserIds = useMemo(
    () => [...new Set(selectedMovements.map((m) => m.relatedUser?.id).filter((id): id is string => Boolean(id)))],
    [selectedMovements],
  );
  const selectedTotal = useMemo(
    () => sumMoneyValues(selectedMovements.map((m) => m.amount)) ?? '0.00',
    [selectedMovements],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  async function submitReimbursement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedUserIds.length !== 1) {
      setError('Selecciona movimientos pendientes de un mismo usuario para registrar la devolución.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const file = form.get('receipt');
    const receiptFile = file instanceof File && file.size > 0 ? file : null;
    if (receiptFile && receiptFile.size > 4 * 1024 * 1024) {
      setError('El comprobante supera los 4 MiB.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await movementApi.createReimbursement({
        userId: selectedUserIds[0],
        movementIds: selectedIds,
        paymentMethodId: String(form.get('paymentMethodId') ?? ''),
        reimbursedOn: String(form.get('reimbursedOn') ?? todayBo()),
        reference: String(form.get('reference') ?? '').trim() || null,
        notes: String(form.get('notes') ?? '').trim() || null,
      });
      if (receiptFile) {
        await movementApi.uploadReimbursementReceipt(result.id, receiptFile);
      }
      setSelectedIds([]);
      setMessage(`Devolución registrada por Bs ${result.amount} (${result.movementCount} movimiento(s))${receiptFile ? ' con comprobante adjunto' : ''}.`);
      await load();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function uploadReceiptLater(reimbursementId: string, file: File) {
    if (file.size > 4 * 1024 * 1024) {
      setError('El comprobante supera los 4 MiB.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await movementApi.uploadReimbursementReceipt(reimbursementId, file);
      setMessage('Comprobante de devolución adjuntado.');
      await load();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function downloadReceipt(id: string, mime?: string | null) {
    try {
      const blob = await movementApi.downloadReimbursementReceipt(id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const ext = mime?.split('/')[1] ?? 'bin';
      link.href = url;
      link.download = `reembolso-${id.slice(0, 8)}.${ext}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      fail(failure);
    }
  }

  return (
    <section className="space-y-5" aria-labelledby="reimbursements-title">
      <div>
        <h1 id="reimbursements-title" className="text-2xl font-bold tracking-tight">Reembolsos a usuarios</h1>
        <p className="text-sm text-muted-foreground">
          Control de egresos pagados con préstamo de usuarios y registro de devoluciones sin duplicar gastos.
        </p>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(data?.summaryByUser ?? []).length === 0 ? (
          <Card className="sm:col-span-2 lg:col-span-4">
            <CardContent className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <HandCoins className="size-5 text-emerald-500" />
              <span>No hay reembolsos pendientes. Todos los préstamos de usuarios están saldados.</span>
            </CardContent>
          </Card>
        ) : (
          (data?.summaryByUser ?? []).map((item) => (
            <Card
              key={item.user.id}
              className={`cursor-pointer transition-colors ${filterUserId === item.user.id ? 'border-primary ring-1 ring-primary' : ''}`}
              onClick={() => {
                const next = filterUserId === item.user.id ? '' : item.user.id;
                setFilterUserId(next);
                setSelectedIds([]);
              }}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2.5">
                  <Avatar initials={initials(item.user.name)} />
                  <div className="min-w-0">
                    <CardTitle className="truncate text-sm">{item.user.name}</CardTitle>
                    <CardDescription className="text-xs">{item.count} egreso(s) pendiente(s)</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-xl font-bold text-amber-600 dark:text-amber-400">Bs {item.total}</p>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {canManage && selectedIds.length > 0 && (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle>Registrar devolución · Bs {selectedTotal}</CardTitle>
            <CardDescription>
              {selectedUserIds.length === 1
                ? `${selectedIds.length} egreso(s) seleccionado(s) de ${selectedMovements[0]?.relatedUser?.name}.`
                : 'Has seleccionado egresos de distintos usuarios. Filtra por un solo usuario para registrar el reembolso.'}
            </CardDescription>
          </CardHeader>
          {selectedUserIds.length === 1 && (
            <CardContent>
              <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 sm:items-end" onSubmit={(event) => void submitReimbursement(event)} aria-busy={busy}>
                <div className="space-y-1.5">
                  <Label htmlFor="rmb-date">Fecha de devolución *</Label>
                  <Input id="rmb-date" name="reimbursedOn" type="date" defaultValue={todayBo()} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rmb-pm">Método de pago *</Label>
                  <Select id="rmb-pm" name="paymentMethodId" required>
                    <option value="">Selecciona método</option>
                    {paymentMethods.map((pm) => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rmb-ref">Referencia / Comprobante</Label>
                  <Input id="rmb-ref" name="reference" maxLength={120} placeholder="Ej. TRANS-401" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rmb-notes">Notas</Label>
                  <Input id="rmb-notes" name="notes" maxLength={500} placeholder="Opcional" />
                </div>
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                  <Label htmlFor="rmb-receipt">Comprobante de devolución (PDF, JPG, PNG o WebP · máx. 4 MiB, opcional)</Label>
                  <Input id="rmb-receipt" name="receipt" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} />
                </div>
                <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-4">
                  <Button type="button" variant="outline" onClick={() => setSelectedIds([])}>Cancelar</Button>
                  <Button type="submit" disabled={busy}>
                    <CheckCircle2 className="size-4" />
                    {busy ? 'Registrando…' : `Confirmar devolución (Bs ${selectedTotal})`}
                  </Button>
                </div>
              </form>
            </CardContent>
          )}
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Egresos pendientes de reembolso</CardTitle>
            <CardDescription>Selecciona uno o varios egresos del mismo usuario para marcar la devolución.</CardDescription>
          </div>
          {filterUserId && (
            <Button size="sm" variant="outline" onClick={() => { setFilterUserId(''); setSelectedIds([]); }}>
              Ver todos los usuarios
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {visiblePending.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No hay egresos pendientes de reembolso.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {canManage && <TableHead className="w-8" />}
                  <TableHead>Fecha</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Categoría / Detalle</TableHead>
                  <TableHead>Referencia</TableHead>
                  <TableHead className="text-right">Importe (BOB)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiblePending.map((row) => (
                  <TableRow key={row.id}>
                    {canManage && (
                      <TableCell>
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={selectedIds.includes(row.id)}
                          onChange={() => toggleSelect(row.id)}
                          aria-label={`Seleccionar egreso ${row.id}`}
                        />
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap text-sm">{row.operationDate}</TableCell>
                    <TableCell className="font-medium">{row.relatedUser?.name ?? '—'}</TableCell>
                    <TableCell>
                      <div className="font-medium">{row.category.name}</div>
                      {row.description && <div className="text-xs text-muted-foreground">{row.description}</div>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.reference ?? '—'}</TableCell>
                    <TableCell className="text-right font-mono font-semibold">Bs {row.amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historial de devoluciones</CardTitle>
          <CardDescription>Reembolsos ya pagados a usuarios (auditados y sin duplicar gastos).</CardDescription>
        </CardHeader>
        <CardContent>
          {(data?.history ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Aún no se registraron devoluciones.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Método</TableHead>
                  <TableHead>Referencia</TableHead>
                  <TableHead>Egresos</TableHead>
                  <TableHead>Comprobante</TableHead>
                  <TableHead className="text-right">Devuelto (BOB)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.history ?? []).map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="whitespace-nowrap text-sm">{h.reimbursedOn}</TableCell>
                    <TableCell className="font-medium">{h.user.name}</TableCell>
                    <TableCell>{h.paymentMethod.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{h.reference ?? '—'}</TableCell>
                    <TableCell><Badge variant="secondary">{h.movementCount}</Badge></TableCell>
                    <TableCell>
                      {h.hasReceipt ? (
                        <Button size="sm" variant="outline" onClick={() => void downloadReceipt(h.id, h.receiptMime)}>
                          <Download className="size-3.5" />
                          Descargar
                        </Button>
                      ) : canManage ? (
                        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-xs font-medium hover:bg-accent">
                          <Upload className="size-3.5" />
                          Adjuntar
                          <input
                            type="file"
                            className="hidden"
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            disabled={busy}
                            onChange={(e) => {
                              const f = e.currentTarget.files?.[0];
                              e.currentTarget.value = '';
                              if (f) void uploadReceiptLater(h.id, f);
                            }}
                          />
                        </label>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">Bs {h.amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
