import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Moon,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Truck,
} from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { cn } from '../../lib/utils';
import { AuditPanel } from '../audit/AuditPanel';
import { CatalogAdmin } from '../catalogs/CatalogAdmin';
import { ImportPanel } from '../imports/ImportPanel';
import { MovementPanel } from '../movements/MovementPanel';
import { DashboardPanel } from '../reports/DashboardPanel';
import { VehiclePanel } from '../vehicles/VehiclePanel';
import { PasswordAdmin } from './PasswordAdmin';
import { authApi, errorMessage } from './api';
import type { Profile } from './api';

type SectionId = 'dashboard' | 'movements' | 'vehicles' | 'imports' | 'catalogs' | 'audit' | 'users';

export function AuthApp() {
  const [profile, setProfile] = useState<Profile>();
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [activeSection, setActiveSection] = useState<SectionId>('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
  }, [theme]);

  useEffect(() => {
    authApi.restore().then(setProfile).catch(() => undefined).finally(() => setRestoring(false));
  }, []);

  const sections = useMemo(() => {
    if (!profile) return [];
    const list: Array<{ id: SectionId; label: string; icon: typeof LayoutDashboard }> = [];
    if (profile.permissions.includes('movements.read_all') || profile.permissions.includes('movements.read_own')) {
      list.push({ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard });
    }
    if (profile.permissions.some((p) => p.startsWith('movements.'))) {
      list.push({ id: 'movements', label: 'Movimientos', icon: Receipt });
    }
    if (profile.permissions.includes('vehicles.read_all') || profile.permissions.includes('vehicles.read_assigned')) {
      list.push({ id: 'vehicles', label: 'Vehículos', icon: Truck });
    }
    if (profile.permissions.includes('imports.manage')) {
      list.push({ id: 'imports', label: 'Importar Excel', icon: FileSpreadsheet });
    }
    if (profile.permissions.includes('catalogs.manage')) {
      list.push({ id: 'catalogs', label: 'Catálogos', icon: SlidersHorizontal });
    }
    if (profile.permissions.includes('roles.read') || profile.permissions.includes('movements.manage')) {
      list.push({ id: 'audit', label: 'Auditoría', icon: ShieldCheck });
    }
    if (profile.permissions.includes('users.password.reset')) {
      list.push({ id: 'users', label: 'Usuarios', icon: KeyRound });
    }
    return list;
  }, [profile]);

  const currentSection = sections.some((s) => s.id === activeSection)
    ? activeSection
    : (sections[0]?.id ?? 'dashboard');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setProfile(await authApi.login(String(form.get('email') ?? ''), String(form.get('password') ?? '')));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await authApi.logout();
      setProfile(undefined);
      setMessage('Sesión cerrada.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function endSession(reason: string) {
    setProfile(undefined);
    setError('');
    setMessage(reason);
  }

  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));

  if (restoring || !profile) {
    return (
      <main className="relative grid min-h-dvh place-items-center bg-gradient-to-br from-background via-background to-accent/40 px-4 py-10">
        <div className="fixed right-4 top-4">
          <Button variant="outline" size="icon" onClick={toggleTheme} aria-label="Cambiar tema">
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>

        <Card className="w-full max-w-md shadow-md">
          <CardHeader className="space-y-3 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Truck className="size-6" />
            </div>
            <div>
              <CardTitle className="text-2xl">Gestión de Transporte</CardTitle>
              <CardDescription className="mt-1">
                {restoring ? 'Comprobando tu sesión…' : 'Ingresa con tu cuenta corporativa para continuar'}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && <Alert variant="destructive">{error}</Alert>}
            {message && <Alert variant="success">{message}</Alert>}
            {!restoring && (
              <form onSubmit={(event) => void submit(event)} className="space-y-4" aria-busy={busy}>
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">Correo electrónico</Label>
                  <Input id="login-email" name="email" type="email" autoComplete="username" placeholder="usuario@empresa.com" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Contraseña</Label>
                  <Input id="login-password" name="password" type="password" autoComplete="current-password" required />
                </div>
                <Button className="w-full" disabled={busy}>
                  {busy ? 'Ingresando…' : 'Iniciar sesión'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Truck className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">{profile.company.name}</p>
              <p className="truncate text-xs text-muted-foreground">{profile.user.name} · {profile.user.emailNormalized}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {profile.roles.map((role) => (
              <Badge key={role} variant="secondary" className="hidden sm:inline-flex">{role}</Badge>
            ))}
            <Button variant="outline" size="icon" onClick={toggleTheme} aria-label="Cambiar tema">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void logout()}>
              <LogOut className="size-4" />
              <span className="hidden sm:inline">{busy ? 'Saliendo…' : 'Salir'}</span>
            </Button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6 lg:hidden" aria-label="Módulos">
          {sections.map((section) => {
            const Icon = section.icon;
            const active = currentSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                className={cn(
                  'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon className="size-3.5" />
                {section.label}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav className="sticky top-20 space-y-1" aria-label="Navegación principal">
            {sections.map((section) => {
              const Icon = section.icon;
              const active = currentSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <Icon className="size-4" />
                  {section.label}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 space-y-4">
          {error && <Alert variant="destructive">{error}</Alert>}
          {message && <Alert variant="success">{message}</Alert>}

          {currentSection === 'dashboard' && (
            <DashboardPanel canExport={profile.permissions.includes('movements.read_all')} onExpired={endSession} />
          )}
          {currentSection === 'movements' && (
            <MovementPanel profile={profile} onExpired={endSession} />
          )}
          {currentSection === 'vehicles' && (
            <div className="auth-card">
              <VehiclePanel
                manage={profile.permissions.includes('vehicles.manage')}
                staff={profile.permissions.includes('vehicles.read_all')}
                onExpired={endSession}
              />
            </div>
          )}
          {currentSection === 'imports' && (
            <ImportPanel onExpired={endSession} />
          )}
          {currentSection === 'catalogs' && (
            <div className="auth-card">
              <CatalogAdmin
                onExpired={endSession}
                onCompanyName={(name) => {
                  setProfile((current) => current && { ...current, company: { ...current.company, name } });
                }}
              />
            </div>
          )}
          {currentSection === 'audit' && (
            <AuditPanel isAdmin={profile.permissions.includes('roles.read')} onExpired={endSession} />
          )}
          {currentSection === 'users' && (
            <div className="auth-card">
              <PasswordAdmin ownId={profile.user.id} onSessionEnded={endSession} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
