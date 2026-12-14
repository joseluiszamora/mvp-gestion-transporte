import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, Pencil, Plus, Save, Shield } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ApiError, authApi, errorMessage } from '../auth/api';
import type { PermissionItem, RoleOption } from '../auth/api';

const roleSummaries: Record<string, string> = {
  ADMIN: 'Control total del sistema, usuarios, roles, catálogos y auditoría.',
  SUPERVISOR: 'Gestión operativa de flota, mantenimientos, ingresos y egresos.',
  CONDUCTOR: 'Acceso a vehículos asignados, registro de movimientos y reporte de fallas.',
  CONSULTA: 'Acceso de solo lectura a vehículos, reportes y movimientos.',
};

function permissionGroup(code: string): string {
  if (code.startsWith('movements.')) return 'Finanzas y Movimientos';
  if (code.startsWith('vehicles.')) return 'Vehículos y Mantenimiento';
  if (code.startsWith('imports.') || code.startsWith('catalogs.')) return 'Importaciones y Catálogos';
  return 'Administración y Seguridad';
}

export function RolesPanel({
  canManage,
  onExpired,
}: {
  canManage: boolean;
  onExpired: (message: string) => void;
}) {
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [editing, setEditing] = useState<RoleOption | null>(null);
  const [creating, setCreating] = useState(false);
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
      const [rolesPage, permsPage] = await Promise.all([authApi.roles(), authApi.permissions()]);
      setRoles(rolesPage.data);
      setPermissions(permsPage.data);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      const group = permissionGroup(perm.code);
      const list = groups.get(group) ?? [];
      list.push(perm);
      groups.set(group, list);
    }
    return [...groups.entries()];
  }, [permissions]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const permissionCodes = form.getAll('permissionCodes').map(String).filter(Boolean);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (editing) {
        await authApi.updateRole(editing.id, { name, permissionCodes });
        setEditing(null);
        setMessage(`Permisos del rol "${name}" actualizados.`);
      } else {
        const code = String(form.get('code') ?? '').trim().toUpperCase();
        await authApi.createRole({ code, name, permissionCodes });
        setCreating(false);
        setMessage(`Rol "${name}" creado.`);
      }
      await load();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  const basicCodes = ['ADMIN', 'SUPERVISOR', 'CONDUCTOR', 'CONSULTA'];
  const basicRoles = basicCodes
    .map((code) => roles.find((r) => r.code === code))
    .filter((r): r is RoleOption => Boolean(r));

  return (
    <section className="space-y-5" aria-labelledby="roles-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="roles-title" className="text-2xl font-bold tracking-tight">Roles y permisos</h1>
          <p className="text-sm text-muted-foreground">
            Configura los 4 roles base (Administrador, Supervisor, Conductor y Consulta) o crea roles personalizados.
          </p>
        </div>
        {creating || editing ? (
          <Button variant="outline" size="sm" onClick={() => { setCreating(false); setEditing(null); setError(''); }}>
            <ArrowLeft className="size-4" />
            Volver a roles
          </Button>
        ) : canManage ? (
          <Button onClick={() => { setCreating(true); setError(''); setMessage(''); }}>
            <Plus className="size-4" />
            Nuevo rol
          </Button>
        ) : null}
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      {creating || editing ? (
        <Card>
          <CardHeader>
            <CardTitle>{editing ? `Editar rol · ${editing.name} (${editing.code})` : 'Nuevo rol'}</CardTitle>
            <CardDescription>
              Selecciona los permisos habilitados para este rol. Los cambios aplican de inmediato a sus usuarios.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form key={editing?.id ?? 'new-role'} className="space-y-5" onSubmit={(event) => void submit(event)} aria-busy={busy}>
              <div className="grid gap-4 sm:grid-cols-2">
                {!editing && (
                  <div className="space-y-1.5">
                    <Label htmlFor="role-code">Código (mayúsculas y guion bajo) *</Label>
                    <Input id="role-code" name="code" required maxLength={32} placeholder="Ej. MECANICO" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="role-name">Nombre del rol *</Label>
                  <Input id="role-name" name="name" required maxLength={120} defaultValue={editing?.name ?? ''} placeholder="Ej. Mecánico de planta" />
                </div>
              </div>

              <div className="space-y-4">
                {groupedPermissions.map(([groupName, items]) => (
                  <fieldset key={groupName} className="space-y-2.5 rounded-lg border border-border p-4">
                    <legend className="px-1.5 text-sm font-semibold">{groupName}</legend>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {items.map((perm) => (
                        <label
                          key={perm.code}
                          className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-muted/20 p-2.5 text-sm hover:bg-muted/50"
                        >
                          <input
                            type="checkbox"
                            name="permissionCodes"
                            value={perm.code}
                            defaultChecked={editing?.permissions?.includes(perm.code) ?? false}
                            className="mt-0.5 size-4 accent-primary"
                          />
                          <div>
                            <p className="font-mono text-xs font-semibold">{perm.code}</p>
                            <p className="text-xs text-muted-foreground">{perm.description}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setCreating(false); setEditing(null); }}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  <Save className="size-4" />
                  {busy ? 'Guardando…' : 'Guardar rol'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {basicRoles.map((role) => (
              <Card key={role.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Shield className="size-4 text-primary" />
                      {role.name}
                    </CardTitle>
                    <Badge variant="outline" className="font-mono text-[10px]">{role.code}</Badge>
                  </div>
                  <CardDescription className="text-xs">{roleSummaries[role.code]}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{role.userCount ?? 0} usuario(s)</span>
                  <span>{role.permissions?.length ?? 0} permiso(s)</span>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Matriz de roles de la empresa</CardTitle>
              <CardDescription>Haz clic en editar para ajustar los permisos de cada rol.</CardDescription>
            </CardHeader>
            <CardContent>
              {roles.length === 0 && !busy ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No hay roles registrados.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rol</TableHead>
                      <TableHead>Usuarios</TableHead>
                      <TableHead>Permisos asignados</TableHead>
                      {canManage && <TableHead className="text-right">Acción</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {roles.map((role) => (
                      <TableRow key={role.id}>
                        <TableCell>
                          <div className="font-medium">{role.name}</div>
                          <div className="font-mono text-xs text-muted-foreground">{role.code}</div>
                        </TableCell>
                        <TableCell>{role.userCount ?? 0}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {(role.permissions ?? []).map((code) => (
                              <Badge key={code} variant="secondary" className="font-mono text-[11px]">{code}</Badge>
                            ))}
                          </div>
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <Button size="sm" variant="outline" onClick={() => { setEditing(role); setError(''); setMessage(''); }}>
                              <Pencil className="size-3.5" />
                              Permisos
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
