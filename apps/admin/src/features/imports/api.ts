import { authenticatedRequest } from '../auth/api';

export type ImportBatchSummary = {
  id: string;
  filename: string;
  fileHash: string;
  status: 'PREVIEW' | 'COMMITTED';
  rowCount: number;
  errorCount: number;
  warningCount: number;
  committedAt: string | null;
  createdAt: string;
};

export type ImportPreviewRow = {
  rowNumber: number;
  externalId: string | null;
  normalized: {
    type: 'INCOME' | 'EXPENSE';
    incomeMode: 'SERVICE' | 'DAILY' | null;
    operationDate: string;
    vehicleLabel: string | null;
    categoryName: string;
    paymentMethodName: string;
    amount: string;
    importedWithoutDetail: boolean;
  } | null;
  errors: string[];
  warnings: string[];
  movementId: string | null;
};

export type ImportPreviewResponse = {
  batch: ImportBatchSummary;
  alreadyCommitted: boolean;
  rows: ImportPreviewRow[];
};

export type ImportCommitResponse = {
  batch: ImportBatchSummary;
  committedCount: number;
  alreadyCommitted: boolean;
};

export const importApi = {
  list: () => authenticatedRequest<{ data: ImportBatchSummary[] }>('/imports'),
  template: () => authenticatedRequest<Blob>('/imports/template', { download: true }),
  preview: (file: File) => authenticatedRequest<ImportPreviewResponse>('/imports/preview', {
    body: file,
    headers: { 'X-Import-Filename': file.name },
  }),
  commit: (batchId: string) => authenticatedRequest<ImportCommitResponse>(`/imports/${encodeURIComponent(batchId)}/commit`, {
    method: 'POST',
    body: {},
  }),
};
