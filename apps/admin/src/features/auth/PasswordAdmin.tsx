import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, authApi, errorMessage } from './api';
import type { Account } from './api';

export function PasswordAdmin({ ownId, onSessionEnded }: { ownId: string; onSessionEnded: (message: string) => void }) {
  const [rows, setRows] = useState<Account[]>();
  const [cursor, setCursor] = useState<string>();
  const [target, setTarget] = useState<Account>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function showError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      onSessionEnded('Tu sesión venció. Vuelve a iniciar sesión.');
    } else {
      setError(errorMessage(failure));
    }
  }

  async function load(more = false) {
    setBusy(true);
    setError('');
    try {
      const page = await authApi.accounts(more ? cursor : undefined);
      setRows((current) => more ? [...(current ?? []), ...page.data] : page.data);
      setCursor(page.nextCursor ?? undefined);
    } catch (failure) {
      showError(failure);
    } finally {
      setBusy(false);
    }
  }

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
    <section className="mt-7 border-t border-current/15 pt-5" aria-labelledby="password-admin-title">
      <h2 id="password-admin-title" className="mb-4 text-lg font-semibold">Contraseñas de usuarios</h2>
      {message && <p className="mb-3 rounded-lg bg-emerald-500/10 p-3 text-sm" role="status">{message}</p>}
      {error && <p className="mb-3 rounded-lg bg-red-500/10 p-3 text-sm" role="alert">{error}</p>}
      {!rows ? (
        <button className="auth-link" disabled={busy} onClick={() => void load()}>
          {busy ? 'Cargando…' : 'Ver usuarios de la empresa'}
        </button>
      ) : target ? (
        <form key={target.id} className="space-y-4" onSubmit={(event) => void change(event)} aria-busy={busy}>
          <p className="break-words text-sm"><strong>{target.name}</strong> · {target.emailNormalized}</p>
          <label>Nueva contraseña
            <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
          </label>
          <label>Confirmar contraseña
            <input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
          </label>
          <p className="text-sm text-muted-foreground">El cambio revoca las sesiones activas de esta cuenta.</p>
          <button className="auth-submit" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button>
          <button type="button" className="auth-link" disabled={busy} onClick={() => { setTarget(undefined); setError(''); }}>
            Volver a usuarios
          </button>
        </form>
      ) : (
        <>
          {rows.length === 0 && <p className="text-sm">No hay usuarios activos.</p>}
          <ul className="space-y-2">
            {rows.map((account) => (
              <li key={account.id}>
                <button className="w-full break-words rounded-lg border border-current/20 p-3 text-left" disabled={busy}
                  onClick={() => { setTarget(account); setError(''); setMessage(''); }}>
                  <span className="block font-medium">{account.name}</span>
                  <span className="text-sm text-muted-foreground">{account.emailNormalized}</span>
                </button>
              </li>
            ))}
          </ul>
          {cursor && <button className="auth-link mt-4" disabled={busy} onClick={() => void load(true)}>Ver más usuarios</button>}
        </>
      )}
    </section>
  );
}
