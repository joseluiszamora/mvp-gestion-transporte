import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, KeyRound, Pencil, Plus, RefreshCw, Save, ShieldAlert, UserPlus } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Avatar } from '../../components/ui/avatar';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ApiError, authApi, errorMessage } from './api';
import type { Account, RoleOption } from './api';

type ViewMode =
  | { kind: 'list' }
  | { kind: 'create' }
  | { kind: 'edit'; account: Account }
  | { kind: 'password'; account: Account };

const roleHint: Record<string, string> = {
  ADMIN: 'Acceso total al panel web y administración',
  SUPERVISOR: 'Gestión de vehículos y movimientos en web',
  CONDUCTOR: 'Acceso a la app móvil y vehículos asignados',
  CONSULTA: 'Solo lectura de vehículos y movimientos',
};

function initialsFrom(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'US';
}

export function PasswordAdmin({ ownId, onSessionEnded }: { ownId: string; onSessionEnded: (message: string) => void }) {
  const [rows, setRows] = useState<Account[]>();
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [mode, setMode] = useState<ViewMode>({ kind: 'list' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const showError = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) {
      onSessionEnded('Tu sesión venció. Vuelve a iniciar sesión.');
    } else {
      setError(errorMessage(failure));
    }
  }, [onSessionEnded]);

  const load = useCallback(async (withInactive: boolean, after?: string) => {
    setBusy(true);
    setError('');
    try {
      const page = await authApi.accounts(after, withInactive);
      setRows((current) => (after ? [...(current ?? []), ...page.data] : page.data));
      setCursor(page.nextCursor ?? undefined);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }, [showError]);

  useEffect(() => {
    void load(false);
    void authApi.roles().then((page) => setRoles(page.data)).catch(showError);
  }, [load, showError]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim().toLowerCase();
    const password = String(data.get('password') ?? '');
    const confirmation = String(data.get('confirmation') ?? '');
    const roleIds = data.getAll('roleIds').map(String).filter(Boolean);

    setError('');
    setMessage('');
    if (password !== confirmation) {
      setError('Las contraseñas deben coincidir.');
      return;
    }
    if (roleIds.length === 0) {
      setError('Selecciona al menos un rol para el usuario.');
      return;
    }

    setBusy(true);
    try {
      const created = await authApi.createUser({ name, email, password, roleIds });
      form.reset();
      setMode({ kind: 'list' });
      setMessage(`Usuario ${created.name} creado correctamente.`);
      await load(includeInactive);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function handleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode.kind !== 'edit') return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const active = data.get('active') === 'on';
    const roleIds = data.getAll('roleIds').map(String).filter(Boolean);

    setError('');
    setMessage('');
    if (roleIds.length === 0) {
      setError('El usuario debe tener al menos un rol asignado.');
      return;
    }

    setBusy(true);
    try {
      const updated = await authApi.updateUser(mode.account.id, {
        name,
        ...(mode.account.id === ownId ? {} : { active }),
        roleIds,
      });
      setMode({ kind: 'list' });
      setMessage(`Usuario ${updated.name} actualizado.`);
      await load(includeInactive);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode.kind !== 'password') return;
    const target = mode.account;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    setError('');
    setMessage('');
    if (password !== data.get('confirmation')) {
      setError('Las contraseñas deben coincidir.');
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword(target.id, password);
      form.reset();
      if (target.id === ownId) {
        onSessionEnded('Cambiaste tu contraseña. Inicia sesión con la nueva.');
      } else {
        setMessage(`Se cambió la contraseña de ${target.name} y se cerraron sus sesiones activas.`);
        setMode({ kind: 'list' });
      }
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  const totalCount = rows?.length ?? 0;
  const activeCount = rows?.filter((u) => u.active !== false).length ?? 0;
  const adminCount = rows?.filter((u) => u.roles?.some((r) => r.code === 'ADMIN')).length ?? 0;
  const driverCount = rows?.filter((u) => u.roles?.some((r) => r.code === 'CONDUCTOR')).length ?? 0;

  return (
    <section className="space-y-5" aria-labelledby="password-admin-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="password-admin-title" className="text-2xl font-bold tracking-tight">Usuarios y accesos</h1>
          <p className="text-sm text-muted-foreground">
            Administra usuarios del sistema web y conductores de la aplicación móvil, sus roles y contraseñas.
          </p>
        </div>
        {mode.kind === 'list' ? (
          <Button onClick={() => { setError(''); setMessage(''); setMode({ kind: 'create' }); }}>
            <UserPlus className="size-4" />
            Nuevo usuario
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setMode({ kind: 'list' }); setError(''); }}>
            <ArrowLeft className="size-4" />
            Volver a usuarios
          </Button>
        )}
      </div>

      {message && <Alert variant="success">{message}</Alert>}
      {error && <Alert variant="destructive">{error}</Alert>}

      {mode.kind === 'create' && (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Nuevo usuario</CardTitle>
            <CardDescription>Crea una cuenta para acceso web (Administrador, Supervisor, Consulta) o app móvil (Conductor).</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={(event) => void handleCreate(event)} aria-busy={busy}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="usr-name">Nombre completo *</Label>
                  <Input id="usr-name" name="name" required maxLength={150} placeholder="Ej. Juan Pérez" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="usr-email">Correo electrónico *</Label>
                  <Input id="usr-email" name="email" type="email" required maxLength={254} placeholder="usuario@empresa.com" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="usr-pass">Contraseña inicial (mín. 12 caracteres) *</Label>
                  <Input id="usr-pass" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="usr-confirm">Confirmar contraseña *</Label>
                  <Input id="usr-confirm" name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
                </div>
              </div>

              <fieldset className="space-y-2.5 rounded-lg border border-border p-4">
                <legend className="px-1.5 text-sm font-semibold">Roles asignados *</legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {roles.map((role) => (
                    <label
                      key={role.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/50"
                    >
                      <input type="checkbox" name="roleIds" value={role.id} className="mt-0.5 size-4 accent-primary" />
                      <div>
                        <p className="font-medium">{role.name}</p>
                        {roleHint[role.code] && <p className="text-xs text-muted-foreground">{roleHint[role.code]}</p>}
                      </div>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setMode({ kind: 'list' })}>Cancelar</Button>
                <Button type="submit" disabled={busy}>
                  <Plus className="size-4" />
                  {busy ? 'Creando…' : 'Crear usuario'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {mode.kind === 'edit' && (
        <Card className="max-w-2xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Avatar initials={initialsFrom(mode.account.name)} />
              <div>
                <CardTitle>Editar usuario · {mode.account.name}</CardTitle>
                <CardDescription>{mode.account.emailNormalized}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form key={mode.account.id} className="space-y-5" onSubmit={(event) => void handleEdit(event)} aria-busy={busy}>
              <div className="space-y-1.5">
                <Label htmlFor="edit-name">Nombre completo *</Label>
                <Input id="edit-name" name="name" required maxLength={150} defaultValue={mode.account.name} />
              </div>

              <fieldset className="space-y-2.5 rounded-lg border border-border p-4">
                <legend className="px-1.5 text-sm font-semibold">Roles asignados *</legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {roles.map((role) => (
                    <label
                      key={role.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/50"
                    >
                      <input
                        type="checkbox"
                        name="roleIds"
                        value={role.id}
                        defaultChecked={mode.account.roles?.some((r) => r.id === role.id) ?? false}
                        className="mt-0.5 size-4 accent-primary"
                      />
                      <div>
                        <p className="font-medium">{role.name}</p>
                        {roleHint[role.code] && <p className="text-xs text-muted-foreground">{roleHint[role.code]}</p>}
                      </div>
                    </label>
                  ))}
                </div>
              </fieldset>

              {mode.account.id !== ownId && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-sm">
                  <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={mode.account.active !== false} />
                  <span>Usuario activo (desactivar cierra sus sesiones activas)</span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setMode({ kind: 'list' })}>Cancelar</Button>
                <Button type="submit" disabled={busy}>
                  <Save className="size-4" />
                  {busy ? 'Guardando…' : 'Guardar cambios'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {mode.kind === 'password' && (
        <Card className="max-w-xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Avatar initials={initialsFrom(mode.account.name)} />
              <div>
                <CardTitle>Cambiar contraseña · {mode.account.name}</CardTitle>
                <CardDescription>{mode.account.emailNormalized}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form key={mode.account.id} className="space-y-4" onSubmit={(event) => void handleChangePassword(event)} aria-busy={busy}>
              <div className="space-y-1.5">
                <Label htmlFor="pwd-new">Nueva contraseña (mínimo 12 caracteres) *</Label>
                <Input id="pwd-new" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pwd-confirm">Confirmar contraseña *</Label>
                <Input id="pwd-confirm" name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <span>El cambio revoca inmediatamente todas las sesiones activas de esta cuenta.</span>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setMode({ kind: 'list' })}>Cancelar</Button>
                <Button type="submit" disabled={busy}>
                  <KeyRound className="size-4" />
                  {busy ? 'Guardando…' : 'Cambiar contraseña'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {mode.kind === 'list' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Usuarios cargados</CardDescription>
                <CardTitle className="text-2xl">{totalCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Activos</CardDescription>
                <CardTitle className="text-2xl text-emerald-600 dark:text-emerald-400">{activeCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Administradores</CardDescription>
                <CardTitle className="text-2xl">{adminCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Conductores (App)</CardDescription>
                <CardTitle className="text-2xl">{driverCount}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Directorio de usuarios</CardTitle>
                <CardDescription>Miembros con acceso al sistema web y a la aplicación móvil.</CardDescription>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={includeInactive}
                  disabled={busy}
                  onChange={(event) => {
                    setIncludeInactive(event.target.checked);
                    void load(event.target.checked);
                  }}
                />
                <span>Incluir inactivos</span>
              </label>
            </CardHeader>
            <CardContent>
              {!rows && busy && (
                <p role="status" className="py-6 text-center text-sm text-muted-foreground">Cargando usuarios…</p>
              )}
              {!rows && !busy && error && (
                <div className="py-6 text-center">
                  <Button variant="outline" size="sm" onClick={() => void load(includeInactive)}>
                    <RefreshCw className="size-3.5" />
                    Reintentar
                  </Button>
                </div>
              )}
              {rows && rows.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">No hay usuarios registrados.</p>
              )}
              {rows && rows.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Usuario</TableHead>
                      <TableHead>Correo</TableHead>
                      <TableHead>Roles</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((account) => (
                      <TableRow key={account.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <Avatar initials={initialsFrom(account.name)} />
                            <span className="font-medium">{account.name}</span>
                            {account.id === ownId && <Badge variant="secondary">Tú</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{account.emailNormalized}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {(account.roles ?? []).map((role) => (
                              <Badge key={role.id} variant={role.code === 'ADMIN' ? 'default' : 'outline'}>
                                {role.name}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={account.active === false ? 'secondary' : 'success'}>
                            {account.active === false ? 'Inactivo' : 'Activo'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => { setMode({ kind: 'edit', account }); setError(''); setMessage(''); }}
                            >
                              <Pencil className="size-3.5" />
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => { setMode({ kind: 'password', account }); setError(''); setMessage(''); }}
                            >
                              <KeyRound className="size-3.5" />
                              Contraseña
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {cursor && (
                <div className="pt-3">
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => void load(includeInactive, cursor)}>
                    Cargar más usuarios
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
