import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  FileSpreadsheet,
  HandCoins,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  PanelLeft,
  Route,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TrendingDown,
  TrendingUp,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Avatar } from '../../components/ui/avatar';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { CommandMenu } from '../../components/ui/command-menu';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Separator } from '../../components/ui/separator';
import { cn } from '../../lib/utils';
import { AuditPanel } from '../audit/AuditPanel';
import { CatalogAdmin } from '../catalogs/CatalogAdmin';
import { ImportPanel } from '../imports/ImportPanel';
import { MovementPanel } from '../movements/MovementPanel';
import { ReimbursementsPanel } from '../movements/ReimbursementsPanel';
import { DashboardPanel } from '../reports/DashboardPanel';
import { RolesPanel } from '../roles/RolesPanel';
import { themesApi } from '../themes/api';
import { applyThemeToDocument, BUILTIN_THEMES } from '../themes/theme-engine';
import type { ThemeDefinition } from '../themes/theme-engine';
import { ThemeStudioDialog } from '../themes/ThemeStudioDialog';
import { MaintenancePanel } from '../maintenance/MaintenancePanel';
import { TripsPanel } from '../trips/TripsPanel';
import { VehiclePanel } from '../vehicles/VehiclePanel';
import { LoginForm } from './LoginForm';
import { PasswordAdmin } from './PasswordAdmin';
import { authApi, errorMessage } from './api';
import type { Profile } from './api';

type SectionId = 'dashboard' | 'incomes' | 'expenses' | 'reimbursements' | 'trips' | 'vehicles' | 'maintenance' | 'imports' | 'catalogs' | 'audit' | 'roles' | 'users';
type NavGroup = 'Principal' | 'Operación' | 'Administración';

type NavItem = {
  id: SectionId;
  label: string;
  group: NavGroup;
  icon: typeof LayoutDashboard;
};

function initialsFrom(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'US';
}

export function AuthApp() {
  const [profile, setProfile] = useState<Profile>();
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [activeSection, setActiveSection] = useState<SectionId>('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [themeDialogOpen, setThemeDialogOpen] = useState(false);
  const [companyThemes, setCompanyThemes] = useState<ThemeDefinition[]>([]);
  const [defaultThemeId, setDefaultThemeId] = useState<string | null>(null);
  const [userPreferredThemeId, setUserPreferredThemeId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('transporte-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const activeTheme = useMemo(() => {
    const pool = [...companyThemes, ...BUILTIN_THEMES];
    const targetId = userPreferredThemeId ?? defaultThemeId ?? BUILTIN_THEMES[0].id;
    return pool.find((item) => item.id === targetId) ?? BUILTIN_THEMES[0];
  }, [companyThemes, defaultThemeId, userPreferredThemeId]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    window.localStorage.setItem('transporte-theme', theme);
    applyThemeToDocument(activeTheme, theme);
  }, [theme, activeTheme]);

  async function refreshThemes() {
    const data = await themesApi.list();
    setCompanyThemes(data.themes);
    setDefaultThemeId(data.defaultThemeId);
    setUserPreferredThemeId(data.userPreferredThemeId);
  }

  useEffect(() => {
    if (!profile) return;
    void refreshThemes().catch(() => undefined);
  }, [profile]);

  useEffect(() => {
    authApi.restore().then(setProfile).catch(() => undefined).finally(() => setRestoring(false));
  }, []);

  useEffect(() => {
    if (!profile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profile]);

  const sections = useMemo<NavItem[]>(() => {
    if (!profile) return [];
    const list: NavItem[] = [];
    if (profile.permissions.includes('movements.read_all') || profile.permissions.includes('movements.read_own')) {
      list.push({ id: 'dashboard', label: 'Dashboard', group: 'Principal', icon: LayoutDashboard });
    }
    if (profile.permissions.some((p) => p.startsWith('movements.'))) {
      list.push({ id: 'incomes', label: 'Ingresos', group: 'Operación', icon: TrendingUp });
      list.push({ id: 'expenses', label: 'Egresos', group: 'Operación', icon: TrendingDown });
      list.push({ id: 'reimbursements', label: 'Reembolsos', group: 'Operación', icon: HandCoins });
    }
    if (profile.permissions.includes('trips.read') || profile.permissions.includes('trips.manage')) {
      list.push({ id: 'trips', label: 'Salidas y viajes', group: 'Operación', icon: Route });
    }
    if (profile.permissions.includes('vehicles.read_all') || profile.permissions.includes('vehicles.read_assigned')) {
      list.push({ id: 'vehicles', label: 'Vehículos', group: 'Operación', icon: Truck });
    }
    if (profile.permissions.includes('maintenance.read') || profile.permissions.includes('maintenance.manage')) {
      list.push({ id: 'maintenance', label: 'Mantenimientos', group: 'Operación', icon: Wrench });
    }
    if (profile.permissions.includes('imports.manage')) {
      list.push({ id: 'imports', label: 'Importar Excel', group: 'Operación', icon: FileSpreadsheet });
    }
    if (profile.permissions.includes('catalogs.manage')) {
      list.push({ id: 'catalogs', label: 'Catálogos', group: 'Administración', icon: SlidersHorizontal });
    }
    if (profile.permissions.includes('audit.read')) {
      list.push({ id: 'audit', label: 'Auditoría', group: 'Administración', icon: ShieldCheck });
    }
    if (profile.permissions.includes('roles.read') || profile.permissions.includes('roles.manage')) {
      list.push({ id: 'roles', label: 'Roles y permisos', group: 'Administración', icon: Shield });
    }
    if (profile.permissions.includes('users.password.reset')) {
      list.push({ id: 'users', label: 'Usuarios', group: 'Administración', icon: KeyRound });
    }
    return list;
  }, [profile]);

  const groups = useMemo(() => {
    const order: NavGroup[] = ['Principal', 'Operación', 'Administración'];
    return order
      .map((name) => ({ name, items: sections.filter((item) => item.group === name) }))
      .filter((group) => group.items.length > 0);
  }, [sections]);

  const currentSection = sections.some((s) => s.id === activeSection)
    ? activeSection
    : (sections[0]?.id ?? 'dashboard');
  const currentMeta = sections.find((s) => s.id === currentSection);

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
      <LoginForm
        restoring={restoring}
        busy={busy}
        error={error}
        message={message}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSubmit={(event) => void submit(event)}
      />
    );
  }

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className={cn('flex h-14 items-center border-b border-border px-3', collapsed && !isMobile ? 'justify-center' : 'justify-between')}>
        <div className="flex min-w-0 items-center gap-2.5">
          {collapsed && !isMobile ? (
            <img
              src={theme === 'dark' ? '/brand/goliat-icon-dark.jpg' : '/brand/goliat-icon-light.jpg'}
              alt="GOLIAT"
              className={cn(
                'size-8 shrink-0 rounded-md object-contain',
                theme === 'dark' ? '' : 'mix-blend-multiply',
              )}
            />
          ) : (
            <div className="min-w-0">
              <img
                src={theme === 'dark' ? '/brand/goliat-dark.jpg' : '/brand/goliat-light.jpg'}
                alt="GOLIAT"
                className={cn(
                  'h-7 w-auto object-contain',
                  theme === 'dark' ? 'rounded' : 'mix-blend-multiply',
                )}
              />
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{profile.company.name}</p>
            </div>
          )}
        </div>
        {isMobile && (
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Cerrar menú">
            <X className="size-4" />
          </Button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Navegación principal">
        {groups.map((group) => (
          <div key={group.name} className="space-y-1">
            {(!collapsed || isMobile) && (
              <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.name}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = currentSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed && !isMobile ? item.label : undefined}
                  onClick={() => {
                    setActiveSection(item.id);
                    if (isMobile) setMobileOpen(false);
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                    collapsed && !isMobile && 'justify-center px-0',
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground',
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <div className={cn('flex items-center gap-2.5', collapsed && !isMobile && 'justify-center')}>
          <Avatar initials={initialsFrom(profile.user.name)} />
          {(!collapsed || isMobile) && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground">{profile.user.name}</p>
              <p className="truncate text-[11px] text-muted-foreground">{profile.user.emailNormalized}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      <aside
        className={cn(
          'hidden shrink-0 border-r border-border transition-[width] duration-200 [transition-timing-function:var(--ease-in-out)] lg:block',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className="sticky top-0 h-dvh">{sidebarContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="animate-backdrop-in fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="animate-drawer-in relative z-10 h-full w-64 border-r border-border shadow-xl">
            {sidebarContent(true)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-card/85 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              onClick={() => setCollapsed((c) => !c)}
              aria-label="Alternar barra lateral"
            >
              <PanelLeft className="size-4" />
            </Button>
            <Separator orientation="vertical" />
            <span className="truncate text-sm font-semibold">{currentMeta?.label ?? 'Panel'}</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="hidden h-8 gap-2 text-muted-foreground sm:inline-flex"
              onClick={() => setCommandOpen(true)}
            >
              <Search className="size-3.5" />
              <span className="text-xs">Buscar…</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">Ctrl K</kbd>
            </Button>
            {profile.roles.map((role) => (
              <Badge key={role} variant="secondary" className="hidden md:inline-flex">{role}</Badge>
            ))}
            <Button
              variant="outline"
              size="icon"
              className="size-8"
              onClick={() => setThemeDialogOpen(true)}
              aria-label="Apariencia y temas"
              title="Apariencia y temas"
            >
              <Palette className="size-4" />
            </Button>
            <Button variant="outline" size="icon" className="size-8" onClick={toggleTheme} aria-label="Cambiar tema">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button variant="outline" size="sm" className="h-8" disabled={busy} onClick={() => void logout()}>
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">{busy ? 'Saliendo…' : 'Salir'}</span>
            </Button>
          </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 p-4 sm:p-6">
          {error && <Alert variant="destructive">{error}</Alert>}
          {message && <Alert variant="success">{message}</Alert>}

          <div key={currentSection} className="animate-section-in space-y-5">
            {currentSection === 'dashboard' && (
            <DashboardPanel canExport={profile.permissions.includes('movements.read_all')} onExpired={endSession} />
          )}
          {(currentSection === 'incomes' || currentSection === 'expenses') && (
            <MovementPanel
              key={currentSection}
              fixedType={currentSection === 'incomes' ? 'INCOME' : 'EXPENSE'}
              profile={profile}
              onExpired={endSession}
            />
          )}
          {currentSection === 'reimbursements' && (
            <ReimbursementsPanel canManage={profile.permissions.includes('movements.manage')} onExpired={endSession} />
          )}
          {currentSection === 'trips' && (
            <TripsPanel manage={profile.permissions.includes('trips.manage')} onExpired={endSession} />
          )}
          {currentSection === 'vehicles' && (
            <VehiclePanel
              manage={profile.permissions.includes('vehicles.manage')}
              staff={profile.permissions.includes('vehicles.read_all')}
              onExpired={endSession}
            />
          )}
          {currentSection === 'maintenance' && (
            <MaintenancePanel
              manage={profile.permissions.includes('maintenance.manage')}
              onExpired={endSession}
            />
          )}
          {currentSection === 'imports' && (
            <ImportPanel onExpired={endSession} />
          )}
          {currentSection === 'catalogs' && (
            <CatalogAdmin
              onExpired={endSession}
              onCompanyName={(name) => {
                setProfile((current) => current && { ...current, company: { ...current.company, name } });
              }}
            />
          )}
          {currentSection === 'audit' && (
            <AuditPanel isAdmin={profile.permissions.includes('roles.read')} onExpired={endSession} />
          )}
          {currentSection === 'roles' && (
            <RolesPanel canManage={profile.permissions.includes('roles.manage')} onExpired={endSession} />
          )}
            {currentSection === 'users' && (
              <PasswordAdmin ownId={profile.user.id} onSessionEnded={endSession} />
            )}
          </div>
        </main>
      </div>

      <CommandMenu
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={sections}
        onSelect={(id) => setActiveSection(id as SectionId)}
      />

      <ThemeStudioDialog
        open={themeDialogOpen}
        onClose={() => setThemeDialogOpen(false)}
        canManage={profile.permissions.includes('themes.manage')}
        mode={theme}
        onToggleMode={toggleTheme}
        companyThemes={companyThemes}
        defaultThemeId={defaultThemeId}
        userPreferredThemeId={userPreferredThemeId}
        activeThemeId={activeTheme.id}
        onSelectPreference={async (preferredThemeId) => {
          await themesApi.savePreference(preferredThemeId);
          setUserPreferredThemeId(preferredThemeId);
        }}
        onRefresh={refreshThemes}
      />
    </div>
  );
}
