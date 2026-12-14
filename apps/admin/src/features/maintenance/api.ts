import { authenticatedRequest } from '../auth/api';
import type { FundingSource } from '../movements/api';

export type WorkshopKind = 'WORKSHOP' | 'MECHANIC' | 'DEALERSHIP';
export type MaintenanceType = 'PREVENTIVE' | 'CORRECTIVE';
export type MaintenanceStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'WAITING_PARTS'
  | 'COMPLETED'
  | 'VERIFICATION'
  | 'CLOSED'
  | 'CANCELLED';

export type Workshop = {
  id: string;
  name: string;
  kind: WorkshopKind;
  specialty: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  active: boolean;
};

export type MaintenancePlan = {
  id: string;
  name: string;
  intervalKm: number | null;
  intervalDays: number | null;
  intervalHours: number | null;
  lastDoneKm: number | null;
  lastDoneDate: string | null;
  lastDoneHours: number | null;
  currentHours: number | null;
  nextDueKm: number | null;
  nextDueDate: string | null;
  nextDueHours: number | null;
  specificDueDate: string | null;
  alertBeforeKm: number;
  alertBeforeDays: number;
  alertBeforeHours: number;
  notes: string | null;
  active: boolean;
  vehicle: { id: string; code: string; plate: string; brand: string; model: string };
};

export type MaintenanceTemplate = {
  id: string;
  name: string;
  description: string | null;
  intervalKm: number | null;
  intervalDays: number | null;
  intervalHours: number | null;
  alertBeforeKm: number;
  alertBeforeDays: number;
  alertBeforeHours: number;
  active: boolean;
};

export type MaintenancePart = {
  id: string;
  name: string;
  brand: string | null;
  quantity: string;
  unitPrice: string;
  subtotal: string;
  warrantyUntil: string | null;
};

export type MaintenanceOrderService = {
  id: string;
  description: string;
  maintenanceType: { id: string; name: string } | null;
  diagnosis: string | null;
  failureCause: string | null;
  workDone: string | null;
  technician: string | null;
  startedOn: string | null;
  finishedOn: string | null;
  odometerKm: number | null;
  cost: string;
  result: string | null;
  recommendations: string | null;
  warrantyUntil: string | null;
};

export type MaintenanceOrder = {
  id: string;
  orderNumber: string;
  type: MaintenanceType;
  priority: FaultSeverity;
  status: MaintenanceStatus;
  title: string;
  diagnosis: string | null;
  workDone: string | null;
  requestedOn: string | null;
  serviceDate: string;
  workshopEntryAt: string | null;
  workshopExitAt: string | null;
  completedOn: string | null;
  odometerKm: number | null;
  estimatedCost: string | null;
  budgetApproved: boolean;
  laborCost: string;
  servicesTotal: string;
  partsTotal: string;
  totalCost: string;
  conformityNotes: string | null;
  cancelReason: string | null;
  notes: string | null;
  movementId: string | null;
  vehicle: { id: string; code: string; plate: string; brand: string; model: string };
  workshop: { id: string; name: string; kind: WorkshopKind } | null;
  category: { id: string; name: string } | null;
  maintenanceType: { id: string; name: string } | null;
  plan: { id: string; name: string; intervalKm: number | null; intervalDays: number | null } | null;
  services: MaintenanceOrderService[];
  parts: MaintenancePart[];
};

export type AlertSeverity = 'OVERDUE' | 'DUE_SOON' | 'IN_PROGRESS' | 'SCHEDULED' | 'OK' | 'SUSPENDED';

export type MaintenanceAlert = {
  planId: string;
  planName: string;
  vehicle: { id: string; code: string; plate: string; brand: string; model: string };
  currentKm: number | null;
  nextDueKm: number | null;
  remainingKm: number | null;
  currentHours: number | null;
  nextDueHours: number | null;
  remainingHours: number | null;
  nextDueDate: string | null;
  estimatedDueDate: string | null;
  remainingDays: number | null;
  avgKmPerDay: number | null;
  severity: AlertSeverity;
};

export const alertSeverityLabels: Record<AlertSeverity, string> = {
  OK: 'Vigente',
  DUE_SOON: 'Próximo',
  OVERDUE: 'Vencido',
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En ejecución',
  SUSPENDED: 'Suspendido',
};

export const workshopKindLabels: Record<WorkshopKind, string> = {
  WORKSHOP: 'Taller',
  MECHANIC: 'Mecánico',
  DEALERSHIP: 'Concesionario',
};

export const maintenanceTypeLabels: Record<MaintenanceType, string> = {
  PREVENTIVE: 'Preventivo',
  CORRECTIVE: 'Correctivo',
};

export const maintenanceStatusLabels: Record<MaintenanceStatus, string> = {
  DRAFT: 'Borrador',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
  SCHEDULED: 'Programada',
  IN_PROGRESS: 'En ejecución',
  WAITING_PARTS: 'En espera de repuestos',
  COMPLETED: 'Finalizada',
  VERIFICATION: 'Verificación',
  CLOSED: 'Cerrada',
  CANCELLED: 'Cancelada',
};

export type FaultSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type OperationalAvailability = 'OPERATIONAL' | 'LIMITED' | 'OUT_OF_SERVICE';
export type FaultReportStatus =
  | 'REPORTED'
  | 'EVALUATING'
  | 'APPROVED'
  | 'REJECTED'
  | 'LINKED_TO_ORDER'
  | 'RESOLVED'
  | 'CLOSED';

export type FaultReport = {
  id: string;
  reportedAt: string;
  odometerKm: number | null;
  gpsLat: string | null;
  gpsLng: string | null;
  gpsLabel: string | null;
  description: string;
  severity: FaultSeverity;
  availability: OperationalAvailability;
  tripReference: string | null;
  observations: string | null;
  status: FaultReportStatus;
  vehicle: { id: string; code: string; plate: string; brand: string; model: string };
  category: { id: string; name: string } | null;
  order: { id: string; title: string; status: MaintenanceStatus } | null;
  reporter: { id: string; name: string; emailNormalized: string };
};

export const faultSeverityLabels: Record<FaultSeverity, string> = {
  LOW: 'Bajo',
  MEDIUM: 'Medio',
  HIGH: 'Alto',
  CRITICAL: 'Crítico',
};

export const availabilityLabels: Record<OperationalAvailability, string> = {
  OPERATIONAL: 'Operativo',
  LIMITED: 'Con restricción',
  OUT_OF_SERVICE: 'Fuera de servicio',
};

export const faultStatusLabels: Record<FaultReportStatus, string> = {
  REPORTED: 'Reportado',
  EVALUATING: 'En evaluación',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
  LINKED_TO_ORDER: 'Vinculado a orden',
  RESOLVED: 'Resuelto',
  CLOSED: 'Cerrado',
};

export const maintenanceApi = {
  alerts: (includeSuspended = false) =>
    authenticatedRequest<{ data: MaintenanceAlert[] }>(`/maintenance/alerts?includeSuspended=${includeSuspended}`),
  templates: (includeInactive = false) =>
    authenticatedRequest<{ data: MaintenanceTemplate[] }>(`/maintenance/templates?includeInactive=${includeInactive}`),
  createTemplate: (body: Record<string, unknown>) =>
    authenticatedRequest<MaintenanceTemplate>('/maintenance/templates', { method: 'POST', body }),
  assignTemplate: (id: string, vehicleIds: string[]) =>
    authenticatedRequest<{ assigned: number; skipped: number }>(`/maintenance/templates/${encodeURIComponent(id)}/assign`, {
      method: 'POST',
      body: { vehicleIds },
    }),
  workshops: (includeInactive = false) =>
    authenticatedRequest<{ data: Workshop[] }>(`/maintenance/workshops?includeInactive=${includeInactive}`),
  createWorkshop: (body: Record<string, unknown>) =>
    authenticatedRequest<Workshop>('/maintenance/workshops', { method: 'POST', body }),
  updateWorkshop: (id: string, body: Record<string, unknown>) =>
    authenticatedRequest<Workshop>(`/maintenance/workshops/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  plans: (includeInactive = false) =>
    authenticatedRequest<{ data: MaintenancePlan[] }>(`/maintenance/plans?includeInactive=${includeInactive}`),
  createPlan: (body: Record<string, unknown>) =>
    authenticatedRequest<MaintenancePlan>('/maintenance/plans', { method: 'POST', body }),
  updatePlan: (id: string, body: Record<string, unknown>) =>
    authenticatedRequest<MaintenancePlan>(`/maintenance/plans/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  orders: () => authenticatedRequest<{ data: MaintenanceOrder[] }>('/maintenance/orders'),
  createOrder: (body: Record<string, unknown>) =>
    authenticatedRequest<MaintenanceOrder>('/maintenance/orders', { method: 'POST', body }),
  completeOrder: (
    id: string,
    body: {
      completedOn: string;
      odometerKm?: number | null;
      workDone?: string | null;
      laborCost?: string;
      paid: boolean;
      paymentMethodId?: string | null;
      fundingSource: FundingSource;
      relatedUserId?: string | null;
      reference?: string | null;
    },
  ) => authenticatedRequest<MaintenanceOrder>(`/maintenance/orders/${encodeURIComponent(id)}/complete`, { method: 'POST', body }),
  transitionOrder: (
    id: string,
    body: { status: MaintenanceStatus; cancelReason?: string | null; conformityNotes?: string | null; budgetApproved?: boolean },
  ) => authenticatedRequest<MaintenanceOrder>(`/maintenance/orders/${encodeURIComponent(id)}/transition`, { method: 'POST', body }),
  downloadOrderPdf: (id: string) =>
    authenticatedRequest<Blob>(`/maintenance/orders/${encodeURIComponent(id)}/pdf`, { download: true }),
  addIntervention: (orderId: string, body: Record<string, unknown>) =>
    authenticatedRequest<MaintenanceOrder>(`/maintenance/orders/${encodeURIComponent(orderId)}/interventions`, { method: 'POST', body }),
  deleteIntervention: (orderId: string, interventionId: string) =>
    authenticatedRequest<MaintenanceOrder>(`/maintenance/orders/${encodeURIComponent(orderId)}/interventions/${encodeURIComponent(interventionId)}`, { method: 'DELETE' }),
  faultReports: () => authenticatedRequest<{ data: FaultReport[] }>('/maintenance/fault-reports'),
  createFaultReport: (body: Record<string, unknown>) =>
    authenticatedRequest<FaultReport>('/maintenance/fault-reports', { method: 'POST', body }),
  updateFaultReport: (id: string, body: Record<string, unknown>) =>
    authenticatedRequest<FaultReport>(`/maintenance/fault-reports/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  createOrderFromFaults: (body: {
    faultIds: string[];
    title?: string;
    workshopId?: string | null;
    maintenanceTypeId?: string | null;
    serviceDate: string;
    notes?: string | null;
  }) => authenticatedRequest<MaintenanceOrder>('/maintenance/fault-reports/create-order', { method: 'POST', body }),
};
