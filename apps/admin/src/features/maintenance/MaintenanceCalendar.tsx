import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import type { MaintenanceAlert, MaintenanceOrder } from './api';

type CalEvent = {
  id: string;
  date: string;
  label: string;
  plate: string;
  tone: 'overdue' | 'soon' | 'scheduled' | 'progress' | 'ok';
};

const monthNames = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function MaintenanceCalendar({
  alerts,
  orders,
}: {
  alerts: MaintenanceAlert[];
  orders: MaintenanceOrder[];
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    const push = (ev: CalEvent) => {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    };
    for (const order of orders) {
      if (order.status === 'CANCELLED') continue;
      push({
        id: `ord-${order.id}`,
        date: order.serviceDate,
        label: order.title,
        plate: order.vehicle.plate,
        tone: order.status === 'IN_PROGRESS' ? 'progress' : order.status === 'COMPLETED' ? 'ok' : 'scheduled',
      });
    }
    for (const alert of alerts) {
      if (alert.severity === 'SUSPENDED' || !alert.estimatedDueDate) continue;
      push({
        id: `plan-${alert.planId}`,
        date: alert.estimatedDueDate,
        label: alert.planName,
        plate: alert.vehicle.plate,
        tone: alert.severity === 'OVERDUE' ? 'overdue' : alert.severity === 'DUE_SOON' ? 'soon' : 'ok',
      });
    }
    return map;
  }, [alerts, orders]);

  const firstDay = new Date(Date.UTC(year, month, 1));
  const startOffset = (firstDay.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const prevMonth = () => {
    if (month === 0) { setYear((y) => y - 1); setMonth(11); }
    else setMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (month === 11) { setYear((y) => y + 1); setMonth(0); }
    else setMonth((m) => m + 1);
  };

  const toneClasses: Record<CalEvent['tone'], string> = {
    overdue: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    soon: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    scheduled: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    progress: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
    ok: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>{monthNames[month]} {year}</CardTitle>
          <CardDescription>Órdenes programadas y fechas estimadas de planes preventivos.</CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" onClick={prevMonth} aria-label="Mes anterior">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setYear(now.getFullYear()); setMonth(now.getMonth()); }}>
            Hoy
          </Button>
          <Button variant="outline" size="icon" onClick={nextMonth} aria-label="Mes siguiente">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="destructive">Vencido</Badge>
          <Badge variant="warning">Próximo</Badge>
          <Badge variant="secondary">Programado / En ejecución</Badge>
          <Badge variant="success">Vigente / Completado</Badge>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground">
          {dayNames.map((d) => <div key={d} className="py-1">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((day, idx) => {
            if (day == null) return <div key={`empty-${idx}`} className="min-h-20 rounded-md bg-muted/20" />;
            const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const dayEvents = eventsByDate.get(iso) ?? [];
            return (
              <div key={iso} className="min-h-20 rounded-md border border-border bg-card p-1.5 text-left">
                <div className="mb-1 text-xs font-semibold text-muted-foreground">{day}</div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map((ev) => (
                    <div
                      key={ev.id}
                      title={`${ev.plate} · ${ev.label}`}
                      className={`truncate rounded border px-1 py-0.5 text-[10px] font-medium ${toneClasses[ev.tone]}`}
                    >
                      {ev.plate} · {ev.label}
                    </div>
                  ))}
                  {dayEvents.length > 3 && (
                    <div className="text-[10px] text-muted-foreground">+{dayEvents.length - 3} más</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
