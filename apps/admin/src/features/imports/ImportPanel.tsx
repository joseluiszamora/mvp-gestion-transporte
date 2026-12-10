import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Upload } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ApiError, errorMessage } from '../auth/api';
import { importApi } from './api';
import type { ImportBatchSummary, ImportPreviewResponse } from './api';

export function ImportPanel({ onExpired }: { onExpired: (message: string) => void }) {
  const [batches, setBatches] = useState<ImportBatchSummary[]>([]);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleFailure = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      return;
    }
    setError(errorMessage(failure));
  }, [onExpired]);

  const loadBatches = useCallback(async () => {
    try {
      const response = await importApi.list();
      setBatches(response.data);
    } catch (failure) {
      handleFailure(failure);
    }
  }, [handleFailure]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  async function downloadTemplate() {
    setBusy(true);
    setError('');
    try {
      const blob = await importApi.template();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'plantilla-importacion-movimientos.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function uploadPreview(file: File) {
    if (file.size > 4 * 1024 * 1024) {
      setError('El archivo Excel supera los 4 MiB.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await importApi.preview(file);
      setPreview(result);
      if (result.alreadyCommitted) {
        setMessage('Este archivo ya fue confirmado anteriormente; no se duplicarán movimientos.');
      } else if (result.batch.errorCount > 0) {
        setMessage(`Vista previa lista: ${result.batch.rowCount} fila(s), ${result.batch.errorCount} con errores.`);
      } else {
        setMessage(`Vista previa válida: ${result.batch.rowCount} fila(s) listas para confirmar.`);
      }
      await loadBatches();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function confirmCommit() {
    if (!preview) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await importApi.commit(preview.batch.id);
      setPreview((current) => (current ? { ...current, batch: result.batch, alreadyCommitted: true } : null));
      setMessage(
        result.alreadyCommitted
          ? 'El lote ya estaba confirmado; no se crearon duplicados.'
          : `Importación confirmada atómicamente: ${result.committedCount} movimiento(s) registrados.`,
      );
      await loadBatches();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5" aria-labelledby="import-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="import-title" className="text-2xl font-bold tracking-tight">Importación Excel (.xlsx)</h1>
          <p className="text-sm text-muted-foreground">
            Descarga la plantilla, valida fila por fila y confirma atómicamente (máximo 4 MiB y 5000 filas).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void downloadTemplate()}>
            <Download className="size-4" />
            Plantilla .xlsx
          </Button>
          <label className="inline-flex h-8 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90">
            <Upload className="size-4" />
            {busy ? 'Procesando…' : 'Cargar .xlsx'}
            <input
              type="file"
              className="hidden"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void uploadPreview(file);
              }}
            />
          </label>
        </div>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      {preview && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Vista previa · {preview.batch.filename}</CardTitle>
              <CardDescription className="mt-1">
                {preview.batch.rowCount} fila(s) · {preview.batch.errorCount} error(es) · {preview.batch.warningCount} advertencia(s)
              </CardDescription>
            </div>
            {!preview.alreadyCommitted && preview.batch.errorCount === 0 && (
              <Button disabled={busy} onClick={() => void confirmCommit()}>
                <CheckCircle2 className="size-4" />
                {busy ? 'Confirmando…' : 'Confirmar lote'}
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fila</TableHead>
                  <TableHead>ID externo</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead className="text-right">Importe</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.slice(0, 100).map((row) => (
                  <TableRow key={row.rowNumber}>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell className="font-mono text-xs">{row.externalId ?? '—'}</TableCell>
                    <TableCell>
                      {row.normalized
                        ? `${row.normalized.operationDate} · ${row.normalized.type} · ${row.normalized.categoryName}${row.normalized.importedWithoutDetail ? ' (sin detalle)' : ''}`
                        : 'Fila con errores'}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{row.normalized?.amount ?? '—'}</TableCell>
                    <TableCell>
                      {row.errors.length > 0 && <Badge variant="destructive">{row.errors.join(' ')}</Badge>}
                      {row.errors.length === 0 && row.warnings.length > 0 && <Badge variant="warning">{row.warnings.join(' ')}</Badge>}
                      {row.errors.length === 0 && row.warnings.length === 0 && <Badge variant="success">OK</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {batches.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Lotes recientes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {batches.slice(0, 5).map((batch) => (
              <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{batch.filename}</span>
                  <span className="text-xs text-muted-foreground">{batch.rowCount} fila(s)</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={batch.status === 'COMMITTED' ? 'success' : 'secondary'}>
                    {batch.status === 'COMMITTED' ? 'Confirmado' : 'Vista previa'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{new Date(batch.createdAt).toLocaleDateString('es-BO')}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
