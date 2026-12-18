import { authenticatedRequest } from '../auth/api';

export type ReportFilters = {
  from?: string;
  to?: string;
  vehicleId?: string;
  categoryId?: string;
  paymentMethodId?: string;
  periodId?: string;
};

export type DashboardReport = {
  companyName: string;
  scope: 'COMPANY' | 'OWN';
  kpis: {
    totalIncome: string;
    totalExpense: string;
    netCashFlow: string;
    cashMarginPercent: string | null;
    generalExpense: string;
    vehicleExpense: string;
    movementsCount: number;
  };
  byIncomeMode: {
    service: { total: string; count: number };
    daily: { total: string; count: number };
  };
  fuel: {
    totalSpend: string;
    detailedCount: number;
    withoutDetailCount: number;
    totalQuantity: string;
  };
  parts: {
    totalSpend: string;
    itemsCount: number;
    withoutDetailCount: number;
  };
  credit: {
    totalSpend: string;
    count: number;
  };
  byCategory: Array<{ id: string; name: string; type: string; kind: string; total: string; count: number }>;
  byPaymentMethod: Array<{ id: string; name: string; incomeTotal: string; expenseTotal: string; count: number }>;
  byVehicle: Array<{ id: string; code: string; plate: string; incomeTotal: string; expenseTotal: string; netTotal: string; count: number }>;
};

function buildQuery(filters: ReportFilters, extra?: Record<string, string>) {
  const params = new URLSearchParams(extra);
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

export const reportApi = {
  dashboard: (filters: ReportFilters) =>
    authenticatedRequest<DashboardReport>(`/reports/dashboard${buildQuery(filters)}`),
  exportFile: (filters: ReportFilters, format: 'xlsx' | 'pdf') =>
    authenticatedRequest<Blob>(`/reports/export${buildQuery(filters, { format })}`, { download: true }),
};
