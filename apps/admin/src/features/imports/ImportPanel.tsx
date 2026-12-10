import { useCallback, useEffect, useState } from 'react';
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
    <section className="finance-panel mt-6" aria-labelledby="import-title">
      <div className="finance-heading">
        <div>
          <p className="finance-eyebrow">Histórico · Solo administrador</p>
          <h2 id="import-title">Importación Excel (.xlsx)</h2>
          <p className="finance-hint">Descarga la plantilla, revisa errores/advertencias por fila y confirma el lote atómico (máximo 4 MiB y 5000 filas).</p>
        </div>
        <div className="finance-actions">
          <button className="finance-secondary" type="button" disabled={busy} onClick={() => void downloadTemplate()}>
            Descargar plantilla
          </button>
          <label className="finance-primary finance-file-label">
            {busy ? 'Procesando…' : 'Cargar .xlsx'}
            <input
              type="file"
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

      {error && <p className="finance-alert" role="alert">{error}</p>}
      {message && <p className="finance-success" role="status">{message}</p>}

      {preview && (
        <div className="finance-detail mt-4">
          <div className="finance-heading">
            <div>
              <p className="finance-eyebrow">Lote · {preview.batch.filename}</p>
              <h3>
                {preview.batch.rowCount} fila(s) · {preview.batch.errorCount} error(es) · {preview.batch.warningCount} advertencia(s)
              </h3>
            </div>
            {!preview.alreadyCommitted && preview.batch.errorCount === 0 && (
              <button className="finance-primary" type="button" disabled={busy} onClick={() => void confirmCommit()}>
                {busy ? 'Confirmando…' : 'Confirmar lote'}
              </button>
            )}
          </div>
          <div className="finance-table-scroll mt-3">
            <table className="finance-table">
              <thead>
                <tr>
                  <th scope="col">Fila</th>
                  <th scope="col">ID externo</th>
                  <th scope="col">Detalle</th>
                  <th scope="col" className="finance-number">Importe</th>
                  <th scope="col">Validación</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 100).map((row) => (
                  <tr key={row.rowNumber}>
                    <td>{row.rowNumber}</td>
                    <td>{row.externalId ?? '—'}</td>
                    <td>
                      {row.normalized
                        ? `${row.normalized.operationDate} · ${row.normalized.type} · ${row.normalized.categoryName}${row.normalized.importedWithoutDetail ? ' (sin detalle)' : ''}`
                        : 'Fila con errores'}
                    </td>
                    <td className="finance-number">{row.normalized?.amount ?? '—'}</td>
                    <td>
                      {row.errors.length > 0 && <span className="text-red-600 dark:text-red-400">{row.errors.join(' ')}</span>}
                      {row.errors.length === 0 && row.warnings.length > 0 && <span className="text-amber-600 dark:text-amber-400">{row.warnings.join(' ')}</span>}
                      {row.errors.length === 0 && row.warnings.length === 0 && <span>OK</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {batches.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-semibold">Lotes recientes</h3>
          <ul className="finance-attachment-list">
            {batches.slice(0, 5).map((batch) => (
              <li key={batch.id}>
                <span>
                  {batch.filename} · {batch.rowCount} fila(s) · {batch.status === 'COMMITTED' ? 'Confirmado' : 'Vista previa'}
                </span>
                <span>{new Date(batch.createdAt).toLocaleDateString('es-BO')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
