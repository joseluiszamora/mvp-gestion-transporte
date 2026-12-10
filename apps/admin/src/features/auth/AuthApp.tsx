import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, authApi, errorMessage } from './api';
import type { Profile } from './api';
import { VehiclePanel } from '../vehicles/VehiclePanel';
import { CatalogAdmin } from '../catalogs/CatalogAdmin';
import { PasswordAdmin } from './PasswordAdmin';
import { MovementPanel } from '../movements/MovementPanel';
import { ImportPanel } from '../imports/ImportPanel';
import { DashboardPanel } from '../reports/DashboardPanel';
import { AuditPanel } from '../audit/AuditPanel';

export function AuthApp() {
  const [profile, setProfile] = useState<Profile>();
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    authApi.restore()
      .then((user) => { if (!cancelled) setProfile(user); })
      .catch((failure: unknown) => {
        if (!cancelled && (!(failure instanceof ApiError) || failure.status !== 401)) setError(errorMessage(failure));
      })
      .finally(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setProfile(await authApi.login(String(fields.get('email') ?? '').trim(), String(fields.get('password') ?? '')));
      form.reset();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const endSession = useCallback((status: string) => {
    authApi.clearAccess();
    setProfile(undefined);
    setError('');
    setMessage(status);
  }, []);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await authApi.logout();
      endSession('');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <section className={`auth-card w-full ${profile?.permissions.some((permission) => permission.startsWith('movements.')) ? 'max-w-6xl' : profile?.permissions.includes('catalogs.manage') ? 'max-w-2xl' : 'max-w-md'}`} aria-label="Gestión de Transporte">
        <p className="text-sm font-semibold text-muted-foreground">Gestión de Transporte</p>
        {restoring ? <p className="mt-5" role="status">Comprobando sesión…</p> : (
          <>
            <h1 className="mb-6 mt-2 text-3xl font-semibold tracking-tight">{profile ? 'Mi perfil' : 'Iniciar sesión'}</h1>
            {error && <p role="alert" className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm">{error}</p>}
            {message && <p role="status" className="mb-4 rounded-lg bg-emerald-500/10 p-3 text-sm">{message}</p>}
            {profile ? (
              <>
                <dl className="space-y-4 break-words">
                  <div><dt>Nombre</dt><dd>{profile.user.name}</dd></div>
                  <div><dt>Correo</dt><dd>{profile.user.emailNormalized}</dd></div>
                  <div><dt>Empresa</dt><dd>{profile.company.name}</dd></div>
                  {profile.roles.length > 0 && <div><dt>Roles</dt><dd>{profile.roles.join(', ')}</dd></div>}
                </dl>
                {(profile.permissions.includes('movements.read_all') || profile.permissions.includes('movements.read_own')) && (
                  <DashboardPanel canExport={profile.permissions.includes('movements.read_all')} onExpired={endSession} />
                )}
                <MovementPanel profile={profile} onExpired={endSession} />
                {profile.permissions.includes('imports.manage') && (
                  <ImportPanel onExpired={endSession} />
                )}
                <button className="auth-link mt-5" disabled={busy} onClick={() => void logout()}>
                  {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
                </button>
                {(profile.permissions.includes('vehicles.read_all') || profile.permissions.includes('vehicles.read_assigned')) && (
                  <VehiclePanel manage={profile.permissions.includes('vehicles.manage')} staff={profile.permissions.includes('vehicles.read_all')} onExpired={endSession} />
                )}
                {profile.permissions.includes('catalogs.manage') && (
                  <CatalogAdmin onExpired={endSession} onCompanyName={(name) => {
                    setProfile((current) => current && { ...current, company: { ...current.company, name } });
                  }} />
                )}
                {profile.permissions.includes('users.password.reset') && (
                  <PasswordAdmin ownId={profile.user.id} onSessionEnded={endSession} />
                )}
                {(profile.permissions.includes('roles.read') || profile.permissions.includes('movements.manage')) && (
                  <AuditPanel isAdmin={profile.permissions.includes('roles.read')} onExpired={endSession} />
                )}
              </>
            ) : (
              <>
                <form onSubmit={(event) => void submit(event)} className="space-y-4" aria-busy={busy}>
                  <label>Correo electrónico
                    <input name="email" type="email" autoComplete="username" required maxLength={254} />
                  </label>
                  <label>Contraseña
                    <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
                  </label>
                  <button className="auth-submit" disabled={busy}>{busy ? 'Procesando…' : 'Entrar'}</button>
                </form>
                <p className="mt-5 text-sm text-muted-foreground">Si olvidaste tu contraseña, contacta al administrador de tu empresa.</p>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
