import type { FormEvent } from 'react';
import { Moon, ShieldCheck, Sun, TrendingUp, Wrench } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardContent } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { cn } from '../../lib/utils';

type LoginFormProps = {
  restoring: boolean;
  busy: boolean;
  error: string;
  message: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  className?: string;
};

export function LoginForm({
  restoring,
  busy,
  error,
  message,
  theme,
  onToggleTheme,
  onSubmit,
  className,
}: LoginFormProps) {
  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="fixed right-4 top-4 z-10">
        <Button variant="outline" size="icon" onClick={onToggleTheme} aria-label="Cambiar tema">
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </div>

      <div className={cn('flex w-full max-w-sm flex-col gap-6 md:max-w-3xl', className)}>
        <Card className="animate-dialog-in overflow-hidden p-0 shadow-sm">
          <CardContent className="grid p-0 md:grid-cols-2">
            <form onSubmit={onSubmit} className="p-6 md:p-8" aria-busy={busy}>
              <div className="flex flex-col gap-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <img
                    src={theme === 'dark' ? '/brand/goliat-dark.jpg' : '/brand/goliat-light.jpg'}
                    alt="GOLIAT"
                    className={cn(
                      'h-12 w-auto object-contain',
                      theme === 'dark' ? 'rounded-lg' : 'mix-blend-multiply',
                    )}
                  />
                  <h1 className="text-2xl font-bold tracking-tight">Bienvenido a GOLIAT</h1>
                  <p className="text-balance text-sm text-muted-foreground">
                    {restoring
                      ? 'Comprobando tu sesión…'
                      : 'Ingresa tus credenciales para acceder al panel'}
                  </p>
                </div>

                {error && <Alert variant="destructive">{error}</Alert>}
                {message && <Alert variant="success">{message}</Alert>}

                {!restoring && (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="login-email">Correo electrónico</Label>
                      <Input
                        id="login-email"
                        name="email"
                        type="email"
                        autoComplete="username"
                        placeholder="usuario@empresa.com"
                        required
                      />
                    </div>

                    <div className="grid gap-2">
                      <div className="flex items-center">
                        <Label htmlFor="login-password">Contraseña</Label>
                      </div>
                      <Input
                        id="login-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                      />
                    </div>

                    <Button type="submit" className="w-full" disabled={busy}>
                      {busy ? 'Ingresando…' : 'Iniciar sesión'}
                    </Button>

                    <div className="relative text-center text-xs after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
                      <span className="relative z-10 bg-card px-2 text-muted-foreground">
                        Acceso corporativo
                      </span>
                    </div>

                    <p className="text-center text-xs text-muted-foreground">
                      ¿Olvidaste tu contraseña? Solicita un restablecimiento al administrador de tu empresa.
                    </p>
                  </>
                )}
              </div>
            </form>

            <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0b192c] p-8 text-zinc-50 md:flex">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(20,184,166,0.16),transparent_48%),radial-gradient(circle_at_88%_85%,rgba(15,118,110,0.12),transparent_52%)]"
              />

              <div className="relative z-10 flex items-center">
                <img
                  src="/brand/goliat-dark.jpg"
                  alt="GOLIAT"
                  className="h-10 w-auto object-contain"
                />
              </div>

              <div className="relative z-10 space-y-4">
                <h2 className="text-xl font-semibold leading-snug tracking-tight">
                  Control integral de flota, finanzas y mantenimiento en un solo lugar.
                </h2>
                <ul className="space-y-2.5 text-xs text-zinc-300">
                  <li className="flex items-center gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/10">
                      <TrendingUp className="size-3.5" />
                    </span>
                    Ingresos, egresos y reembolsos con respaldo fotográfico
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/10">
                      <Wrench className="size-3.5" />
                    </span>
                    Planes preventivos, órdenes de trabajo y control de odómetro
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/10">
                      <ShieldCheck className="size-3.5" />
                    </span>
                    Roles, permisos y auditoría completa por empresa
                  </li>
                </ul>
              </div>

              <p className="relative z-10 text-[11px] text-zinc-400">
                Operaciones en moneda local (BOB) · Zona horaria America/La_Paz
              </p>
            </div>
          </CardContent>
        </Card>

        <p className="text-balance text-center text-xs text-muted-foreground">
          Acceso restringido a personal autorizado. Todas las sesiones y movimientos quedan registrados en auditoría.
        </p>
      </div>
    </main>
  );
}
