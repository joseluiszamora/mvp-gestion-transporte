import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage } from '../auth/api';
import { reportApi } from './api';
import type { DashboardReport, ReportFilters } from './api';

export function DashboardPanel({
  canExport,
  onExpired,
}: {
  canExport: boolean;
  onExpired: (message: string) => void;
}) {
  const [filters, setFilters] = useState<ReportFilters>({});
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFailure = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      return;
    }
    setError(errorMessage(failure));
  }, [onExpired]);

  const load = useCallback(async (nextFilters: ReportFilters) => {
    setBusy(true);
    setError('');
    try {
      setReport(await reportApi.dashboard(nextFilters));
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }, [handleFailure]);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilters({
      from: String(form.get('from') ?? '') || undefined,
      to: String(form.get('to') ?? '') || undefined,
    });
  }

  async function download(format: 'xlsx' | 'pdf') {
    setExportBusy(true);
    setError('');
    try {
      const blob = await reportApi.exportFile(filters, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `reporte-financiero.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <section className="finance-panel mt-6" aria-labelledby="dashboard-title">
      <div className="finance-heading">
        <div>
          <p className="finance-eyebrow">Resumen financiero · Solo movimientos activos</p>
          <h2 id="dashboard-title">Dashboard y reportes</h2>
        </div>
        {canExport && (
          <div className="finance-actions">
            <button className="finance-secondary" type="button" disabled={exportBusy} onClick={() => void download('xlsx')}>
              Exportar XLSX
            </button>
            <button className="finance-secondary" type="button" disabled={exportBusy} onClick={() => void download('pdf')}>
              Exportar PDF
            </button>
          </div>
        )}
      </div>

      <form className="finance-filters" onSubmit={applyFilters}>
        <label>Desde<input name="from" type="date" defaultValue={filters.from ?? ''} /></label>
        <label>Hasta<input name="to" type="date" defaultValue={filters.to ?? ''} /></label>
        <button className="finance-secondary" disabled={busy}>{busy ? 'Actualizando…' : 'Actualizar'}</button>
      </form>

      {error && <p className="finance-alert" role="alert">{error}</p>}
      {!report && busy && <p role="status">Cargando indicadores…</p>}

      {report && (
        <div className="mt-4 space-y-4">
          <dl className="finance-detail-grid">
            <div><dt>Ingresos (BOB)</dt><dd>{report.kpis.totalIncome}</dd></div>
            <div><dt>Egresos (BOB)</dt><dd>{report.kpis.totalExpense}</dd></div>
            <div><dt>Flujo neto (BOB)</dt><dd>{report.kpis.netCashFlow}</dd></div>
            <div><dt>Margen de caja</dt><dd>{report.kpis.cashMarginPercent !== null ? `${report.kpis.cashMarginPercent}%` : 'N/A'}</dd></div>
            <div><dt>Gastos vehiculares (BOB)</dt><dd>{report.kpis.vehicleExpense}</dd></div>
            <div><dt>Gastos generales separados (BOB)</dt><dd>{report.kpis.generalExpense}</dd></div>
            <div><dt>Combustible (BOB)</dt><dd>{report.fuel.totalSpend} ({report.fuel.detailedCount} con detalle · {report.fuel.withoutDetailCount} sin detalle)</dd></div>
            <div><dt>Repuestos (BOB)</dt><dd>{report.parts.totalSpend} ({report.parts.itemsCount} ítems · {report.parts.withoutDetailCount} sin detalle)</dd></div>
          </dl>

          {report.byVehicle.length > 0 && (
            <div className="finance-table-scroll">
              <table className="finance-table">
                <thead>
                  <tr>
                    <th scope="col">Vehículo</th>
                    <th scope="col" className="finance-number">Ingresos</th>
                    <th scope="col" className="finance-number">Egresos</th>
                    <th scope="col" className="finance-number">Flujo neto</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byVehicle.map((v) => (
                    <tr key={v.id}>
                      <td>{v.code} · {v.plate}</td>
                      <td className="finance-number">{v.incomeTotal}</td>
                      <td className="finance-number">{v.expenseTotal}</td>
                      <td className="finance-number">{v.netTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
