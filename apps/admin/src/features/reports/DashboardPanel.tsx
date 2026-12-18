import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { BarChart3, FileSpreadsheet, FileText, Percent, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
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
  const [periods, setPeriods] = useState<Entry[]>([]);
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
    let cancelled = false;
    catalogApi.options().then((res) => {
      if (!cancelled) {
        const list = [...(res.catalogs['financial-periods'] ?? [])].sort((a, b) => (b.code ?? '').localeCompare(a.code ?? ''));
        setPeriods(list);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilters({
      periodId: String(form.get('periodId') ?? '') || undefined,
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

  const maxVehicleValue = report
    ? Math.max(
      1,
      ...report.byVehicle.flatMap((v) => [Number(v.incomeTotal), Number(v.expenseTotal)]),
    )
    : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Indicadores financieros conciliados en BOB (solo movimientos activos).</p>
        </div>
        {canExport && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={exportBusy} onClick={() => void download('xlsx')}>
              <FileSpreadsheet className="size-4" />
              Exportar XLSX
            </Button>
            <Button size="sm" disabled={exportBusy} onClick={() => void download('pdf')}>
              <FileText className="size-4" />
              Exportar PDF
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardContent className="pt-5">
          <form className="grid grid-cols-1 items-end gap-3 sm:grid-cols-4" onSubmit={applyFilters}>
            <div className="space-y-1.5">
              <Label htmlFor="dash-period">Periodo</Label>
              <Select id="dash-period" name="periodId" defaultValue={filters.periodId ?? ''}>
                <option value="">Todos los periodos</option>
                {periods.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dash-from">Desde</Label>
              <Input id="dash-from" name="from" type="date" defaultValue={filters.from ?? ''} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dash-to">Hasta</Label>
              <Input id="dash-to" name="to" type="date" defaultValue={filters.to ?? ''} />
            </div>
            <Button variant="secondary" disabled={busy}>
              {busy ? 'Actualizando…' : 'Aplicar periodo'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && <Alert variant="destructive">{error}</Alert>}
      {!report && busy && <p className="text-sm text-muted-foreground" role="status">Cargando indicadores…</p>}

      {report && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="font-medium">Ingresos totales</CardDescription>
                <TrendingUp className="size-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-bold tabular-nums">Bs {report.kpis.totalIncome}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Servicio: {report.byIncomeMode.service.total} · Jornada: {report.byIncomeMode.daily.total}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="font-medium">Egresos totales</CardDescription>
                <TrendingDown className="size-4 text-destructive" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-bold tabular-nums">Bs {report.kpis.totalExpense}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Vehicular: {report.kpis.vehicleExpense} · General: {report.kpis.generalExpense}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="font-medium">Flujo neto</CardDescription>
                <Wallet className="size-4 text-primary" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-bold tabular-nums">Bs {report.kpis.netCashFlow}</p>
                <p className="mt-1 text-xs text-muted-foreground">{report.kpis.movementsCount} movimientos activos</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="font-medium">Margen de caja</CardDescription>
                <Percent className="size-4 text-primary" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-bold tabular-nums">
                  {report.kpis.cashMarginPercent !== null ? `${report.kpis.cashMarginPercent}%` : 'N/A'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Combustible: {report.fuel.totalSpend} · Repuestos: {report.parts.totalSpend}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-7">
            <Card className="lg:col-span-4">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Ingresos vs Egresos por vehículo</CardTitle>
                  <CardDescription className="mt-1">Comparativa visual vehicular (gastos generales de Bs {report.kpis.generalExpense} aparte).</CardDescription>
                </div>
                <BarChart3 className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {report.byVehicle.length === 0 ? (
                  <p className="finance-empty">No hay movimientos vehiculares en el periodo seleccionado.</p>
                ) : (
                  <div className="space-y-4">
                    {report.byVehicle.slice(0, 8).map((v) => {
                      const incPct = Math.max(2, Math.round((Number(v.incomeTotal) / maxVehicleValue) * 100));
                      const expPct = Math.max(2, Math.round((Number(v.expenseTotal) / maxVehicleValue) * 100));
                      return (
                        <div key={v.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">{v.code} · {v.plate}</span>
                            <span className="font-mono text-muted-foreground">Neto: Bs {v.netTotal}</span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <div className="h-2.5 rounded-full bg-emerald-500/85" style={{ width: `${incPct}%` }} />
                              <span className="font-mono text-[11px] text-muted-foreground">{v.incomeTotal}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="h-2.5 rounded-full bg-rose-500/80" style={{ width: `${expPct}%` }} />
                              <span className="font-mono text-[11px] text-muted-foreground">{v.expenseTotal}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-4 pt-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-emerald-500/85" />Ingresos</span>
                      <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-rose-500/80" />Egresos</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Top categorías</CardTitle>
                <CardDescription>Distribución por volumen en BOB</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {report.byCategory.length === 0 ? (
                  <p className="finance-empty">Sin movimientos en este periodo.</p>
                ) : (
                  report.byCategory.slice(0, 7).map((cat) => (
                    <div key={cat.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{cat.name}</p>
                        <p className="text-xs text-muted-foreground">{cat.count} mov.</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={cat.type === 'INCOME' ? 'success' : 'outline'}>
                          {cat.type === 'INCOME' ? 'Ingreso' : 'Egreso'}
                        </Badge>
                        <span className="font-mono text-sm font-semibold tabular-nums">Bs {cat.total}</span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {report.byVehicle.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Detalle por vehículo</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vehículo</TableHead>
                      <TableHead className="text-right">Ingresos</TableHead>
                      <TableHead className="text-right">Egresos</TableHead>
                      <TableHead className="text-right">Flujo neto</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.byVehicle.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell className="font-medium">{v.code} · {v.plate}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{v.incomeTotal}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{v.expenseTotal}</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{v.netTotal}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
