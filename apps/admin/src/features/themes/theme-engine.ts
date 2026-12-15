export type ThemeVars = Record<string, string>;

export type ThemeDefinition = {
  id: string;
  name: string;
  builtIn?: boolean;
  isDefault?: boolean;
  lightVars: ThemeVars;
  darkVars: ThemeVars;
  radius?: string | null;
  sourceCss?: string | null;
};

export const SUPPORTED_THEME_KEYS = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'sidebar',
  'sidebar-foreground',
  'sidebar-accent',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
] as const;

export const BUILTIN_THEMES: ThemeDefinition[] = [
  {
    id: 'builtin:teal-transporte',
    name: 'Teal Transporte (Base)',
    builtIn: true,
    lightVars: {
      background: '#f8fafc',
      foreground: '#09090b',
      card: '#ffffff',
      'card-foreground': '#09090b',
      sidebar: '#ffffff',
      'sidebar-foreground': '#3f3f46',
      'sidebar-accent': '#f4f4f5',
      primary: '#0f766e',
      'primary-foreground': '#ffffff',
      secondary: '#f4f4f5',
      'secondary-foreground': '#18181b',
      muted: '#f4f4f5',
      'muted-foreground': '#71717a',
      accent: '#f4f4f5',
      'accent-foreground': '#18181b',
      destructive: '#dc2626',
      'destructive-foreground': '#ffffff',
      border: '#e4e4e7',
      input: '#d4d4d8',
      ring: '#0f766e',
    },
    darkVars: {
      background: '#09090b',
      foreground: '#fafafa',
      card: '#0f1115',
      'card-foreground': '#fafafa',
      sidebar: '#0c0e12',
      'sidebar-foreground': '#d4d4d8',
      'sidebar-accent': '#181b22',
      primary: '#14b8a6',
      'primary-foreground': '#042f2e',
      secondary: '#1c1f26',
      'secondary-foreground': '#fafafa',
      muted: '#181b22',
      'muted-foreground': '#a1a1aa',
      accent: '#1c1f26',
      'accent-foreground': '#fafafa',
      destructive: '#ef4444',
      'destructive-foreground': '#ffffff',
      border: '#242731',
      input: '#2c303c',
      ring: '#2dd4bf',
    },
  },
  {
    id: 'builtin:zinc-minimal',
    name: 'Zinc Minimal',
    builtIn: true,
    lightVars: {
      background: '#ffffff',
      foreground: '#09090b',
      card: '#ffffff',
      'card-foreground': '#09090b',
      sidebar: '#fafafa',
      'sidebar-foreground': '#3f3f46',
      'sidebar-accent': '#f4f4f5',
      primary: '#18181b',
      'primary-foreground': '#fafafa',
      secondary: '#f4f4f5',
      'secondary-foreground': '#18181b',
      muted: '#f4f4f5',
      'muted-foreground': '#71717a',
      accent: '#f4f4f5',
      'accent-foreground': '#18181b',
      destructive: '#dc2626',
      'destructive-foreground': '#ffffff',
      border: '#e4e4e7',
      input: '#e4e4e7',
      ring: '#18181b',
    },
    darkVars: {
      background: '#09090b',
      foreground: '#fafafa',
      card: '#111114',
      'card-foreground': '#fafafa',
      sidebar: '#0c0c0f',
      'sidebar-foreground': '#d4d4d8',
      'sidebar-accent': '#1f1f23',
      primary: '#fafafa',
      'primary-foreground': '#18181b',
      secondary: '#27272a',
      'secondary-foreground': '#fafafa',
      muted: '#27272a',
      'muted-foreground': '#a1a1aa',
      accent: '#27272a',
      'accent-foreground': '#fafafa',
      destructive: '#ef4444',
      'destructive-foreground': '#fafafa',
      border: '#27272a',
      input: '#27272a',
      ring: '#d4d4d8',
    },
  },
  {
    id: 'builtin:blue-corporate',
    name: 'Azul Corporativo',
    builtIn: true,
    lightVars: {
      background: '#f8fafc',
      foreground: '#0f172a',
      card: '#ffffff',
      'card-foreground': '#0f172a',
      sidebar: '#ffffff',
      'sidebar-foreground': '#334155',
      'sidebar-accent': '#f1f5f9',
      primary: '#2563eb',
      'primary-foreground': '#ffffff',
      secondary: '#f1f5f9',
      'secondary-foreground': '#0f172a',
      muted: '#f1f5f9',
      'muted-foreground': '#64748b',
      accent: '#eff6ff',
      'accent-foreground': '#1d4ed8',
      destructive: '#dc2626',
      'destructive-foreground': '#ffffff',
      border: '#e2e8f0',
      input: '#cbd5e1',
      ring: '#2563eb',
    },
    darkVars: {
      background: '#020617',
      foreground: '#f8fafc',
      card: '#0f172a',
      'card-foreground': '#f8fafc',
      sidebar: '#090f1f',
      'sidebar-foreground': '#cbd5e1',
      'sidebar-accent': '#1e293b',
      primary: '#3b82f6',
      'primary-foreground': '#ffffff',
      secondary: '#1e293b',
      'secondary-foreground': '#f8fafc',
      muted: '#1e293b',
      'muted-foreground': '#94a3b8',
      accent: '#1e293b',
      'accent-foreground': '#f8fafc',
      destructive: '#ef4444',
      'destructive-foreground': '#ffffff',
      border: '#1e293b',
      input: '#334155',
      ring: '#60a5fa',
    },
  },
  {
    id: 'builtin:amber-flota',
    name: 'Ámbar Industrial',
    builtIn: true,
    lightVars: {
      background: '#fafaf9',
      foreground: '#1c1917',
      card: '#ffffff',
      'card-foreground': '#1c1917',
      sidebar: '#ffffff',
      'sidebar-foreground': '#44403c',
      'sidebar-accent': '#f5f5f4',
      primary: '#d97706',
      'primary-foreground': '#ffffff',
      secondary: '#f5f5f4',
      'secondary-foreground': '#1c1917',
      muted: '#f5f5f4',
      'muted-foreground': '#78716c',
      accent: '#fef3c7',
      'accent-foreground': '#92400e',
      destructive: '#dc2626',
      'destructive-foreground': '#ffffff',
      border: '#e7e5e4',
      input: '#d6d3d1',
      ring: '#d97706',
    },
    darkVars: {
      background: '#0c0a09',
      foreground: '#fafaf9',
      card: '#161311',
      'card-foreground': '#fafaf9',
      sidebar: '#12100e',
      'sidebar-foreground': '#d6d3d1',
      'sidebar-accent': '#26211e',
      primary: '#f59e0b',
      'primary-foreground': '#1c1917',
      secondary: '#292524',
      'secondary-foreground': '#fafaf9',
      muted: '#292524',
      'muted-foreground': '#a8a29e',
      accent: '#292524',
      'accent-foreground': '#fafaf9',
      destructive: '#ef4444',
      'destructive-foreground': '#ffffff',
      border: '#292524',
      input: '#44403c',
      ring: '#fbbf24',
    },
  },
];

function normalizeCssColor(raw: string): string {
  const value = raw.trim();
  // Support shadcn/ui v3 bare HSL triples like "222.2 84% 4.9%"
  if (/^\d+(\.\d+)?\s+\d+(\.\d+)?%\s+\d+(\.\d+)?%(\s*\/\s*[\d.%]+)?$/.test(value)) {
    return `hsl(${value})`;
  }
  return value;
}

function extractVarsFromBlock(blockContent: string): { vars: ThemeVars; radius?: string } {
  const vars: ThemeVars = {};
  let radius: string | undefined;
  const regex = /--([a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(blockContent)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    if (!val || val.startsWith('var(')) continue;
    if (key === 'radius') {
      radius = val;
      continue;
    }
    if ((SUPPORTED_THEME_KEYS as readonly string[]).includes(key)) {
      vars[key] = normalizeCssColor(val);
    }
  }
  return { vars, radius };
}

/**
 * Parses CSS exported from tweakcn.com, ui.shadcn.com/themes, or custom Tailwind v4 `:root` / `.dark` blocks.
 */
export function parseTweakcnCss(css: string): {
  lightVars: ThemeVars;
  darkVars: ThemeVars;
  radius?: string;
  count: number;
} {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const lightVars: ThemeVars = {};
  const darkVars: ThemeVars = {};
  let radius: string | undefined;

  const rootMatches = cleaned.matchAll(/:root\s*\{([\s\S]*?)\}/gi);
  for (const m of rootMatches) {
    const parsed = extractVarsFromBlock(m[1]);
    Object.assign(lightVars, parsed.vars);
    if (parsed.radius) radius = parsed.radius;
  }

  const darkMatches = cleaned.matchAll(/\.dark\s*\{([\s\S]*?)\}/gi);
  for (const m of darkMatches) {
    const parsed = extractVarsFromBlock(m[1]);
    Object.assign(darkVars, parsed.vars);
    if (parsed.radius && !radius) radius = parsed.radius;
  }

  // Fallback: if user pasted raw CSS variables without :root/.dark wrapper
  if (Object.keys(lightVars).length === 0 && Object.keys(darkVars).length === 0) {
    const parsed = extractVarsFromBlock(cleaned);
    Object.assign(lightVars, parsed.vars);
    if (parsed.radius) radius = parsed.radius;
  }

  // Fill sidebar defaults from card/muted if tweakcn theme omitted sidebar tokens
  for (const bucket of [lightVars, darkVars]) {
    if (!bucket.sidebar && bucket.card) bucket.sidebar = bucket.card;
    if (!bucket['sidebar-foreground'] && bucket.foreground) bucket['sidebar-foreground'] = bucket.foreground;
    if (!bucket['sidebar-accent'] && bucket.accent) bucket['sidebar-accent'] = bucket.accent;
  }

  const count = Object.keys(lightVars).length + Object.keys(darkVars).length;
  return { lightVars, darkVars, radius, count };
}

export function exportThemeToCss(theme: ThemeDefinition): string {
  const formatBlock = (selector: string, vars: ThemeVars, radius?: string | null) => {
    const lines = Object.entries(vars).map(([k, v]) => `  --${k}: ${v};`);
    if (radius) lines.push(`  --radius: ${radius};`);
    return `${selector} {\n${lines.join('\n')}\n}`;
  };
  return `${formatBlock(':root', theme.lightVars, theme.radius)}\n\n${formatBlock('.dark', theme.darkVars)}\n`;
}

export function applyThemeToDocument(theme: ThemeDefinition | undefined, mode: 'light' | 'dark') {
  const root = document.documentElement;
  const active = theme ?? BUILTIN_THEMES[0];
  const vars = mode === 'dark'
    ? { ...BUILTIN_THEMES[0].darkVars, ...active.darkVars }
    : { ...BUILTIN_THEMES[0].lightVars, ...active.lightVars };

  for (const key of SUPPORTED_THEME_KEYS) {
    const val = vars[key];
    if (val) {
      root.style.setProperty(`--${key}`, val);
    } else {
      root.style.removeProperty(`--${key}`);
    }
  }
  if (active.radius) {
    root.style.setProperty('--radius', active.radius);
  } else {
    root.style.removeProperty('--radius');
  }
}
