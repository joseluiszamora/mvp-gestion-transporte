import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { Search } from 'lucide-react';
import { Dialog } from './dialog';
import { Input } from './input';

export type CommandItem = {
  id: string;
  label: string;
  group: string;
  icon: ComponentType<{ className?: string }>;
};

export function CommandMenu({
  open,
  onClose,
  items,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? items.filter((item) => item.label.toLowerCase().includes(normalized) || item.group.toLowerCase().includes(normalized))
    : items;

  return (
    <Dialog open={open} onClose={onClose} title="Ir a módulo" description="Navegación rápida por teclado (Esc para cerrar)">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar módulo (ej. Movimientos, Vehículos, Auditoría)…"
            className="pl-9"
          />
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No se encontraron módulos.</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item.id);
                    onClose();
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <Icon className="size-4 text-muted-foreground" />
                    {item.label}
                  </span>
                  <span className="text-xs text-muted-foreground">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
}
