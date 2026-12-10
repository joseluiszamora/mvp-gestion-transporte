import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Avatar } from '../../components/ui/avatar';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { ApiError, authApi, errorMessage } from './api';
import type { Account } from './api';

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
  const [cursor, setCursor] = useState<string>();
  const [target, setTarget] = useState<Account>();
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

  const load = useCallback(async (after?: string) => {
    setBusy(true);
    setError('');
    try {
      const page = await authApi.accounts(after);
      setRows((current) => (after ? [...(current ?? []), ...page.data] : page.data));
      setCursor(page.nextCursor ?? undefined);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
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
        setMessage(`Se cambió la contraseña de ${target.name} y se cerraron sus sesiones en el servidor.`);
        setTarget(undefined);
      }
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5" aria-labelledby="password-admin-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="password-admin-title" className="text-2xl font-bold tracking-tight">Usuarios y seguridad</h1>
          <p className="text-sm text-muted-foreground">
            Gestiona el restablecimiento de contraseñas y revocación de sesiones de los miembros de la empresa.
          </p>
        </div>
        {target && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setTarget(undefined); setError(''); }}>
            <ArrowLeft className="size-4" />
            Volver a usuarios
          </Button>
        )}
      </div>

      {message && <Alert variant="success">{message}</Alert>}
      {error && <Alert variant="destructive">{error}</Alert>}

      {target ? (
        <Card className="max-w-xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Avatar initials={initialsFrom(target.name)} />
              <div>
                <CardTitle>{target.name}</CardTitle>
                <CardDescription>{target.emailNormalized}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form key={target.id} className="space-y-4" onSubmit={(event) => void change(event)} aria-busy={busy}>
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
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setTarget(undefined); setError(''); }}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  <KeyRound className="size-4" />
                  {busy ? 'Guardando…' : 'Cambiar contraseña'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Usuarios activos</CardTitle>
            <CardDescription>Selecciona una cuenta para restablecer su contraseña.</CardDescription>
          </CardHeader>
          <CardContent>
            {!rows && busy && (
              <p role="status" className="py-6 text-center text-sm text-muted-foreground">Cargando usuarios…</p>
            )}
            {!rows && !busy && error && (
              <div className="py-6 text-center">
                <Button variant="outline" size="sm" onClick={() => void load()}>
                  <RefreshCw className="size-3.5" />
                  Reintentar
                </Button>
              </div>
            )}
            {rows && rows.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">No hay usuarios activos.</p>
            )}
            {rows && rows.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Correo</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((account) => (
                    <TableRow
                      key={account.id}
                      className="cursor-pointer"
                      onClick={() => { if (!busy) { setTarget(account); setError(''); setMessage(''); } }}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Avatar initials={initialsFrom(account.name)} />
                          <span className="font-medium">{account.name}</span>
                          {account.id === ownId && <Badge variant="secondary">Tú</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{account.emailNormalized}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation();
                            setTarget(account);
                            setError('');
                            setMessage('');
                          }}
                        >
                          <KeyRound className="size-3.5" />
                          Cambiar contraseña
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {cursor && (
              <div className="pt-3">
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void load(cursor)}>
                  Cargar más usuarios
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
