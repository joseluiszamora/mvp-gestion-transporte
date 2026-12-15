import { authenticatedRequest } from '../auth/api';
import type { ThemeDefinition, ThemeVars } from './theme-engine';

export type ThemesResponse = {
  themes: ThemeDefinition[];
  defaultThemeId: string | null;
  userPreferredThemeId: string | null;
};

export const themesApi = {
  list: () => authenticatedRequest<ThemesResponse>('/themes'),

  savePreference: (preferredThemeId: string | null) =>
    authenticatedRequest<{ preferredThemeId: string | null }>('/themes/preference', {
      method: 'PATCH',
      body: JSON.stringify({ preferredThemeId }),
    }),

  create: (input: {
    name: string;
    isDefault?: boolean;
    lightVars: ThemeVars;
    darkVars: ThemeVars;
    radius?: string;
    sourceCss?: string;
  }) =>
    authenticatedRequest<ThemeDefinition>('/themes', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  update: (
    id: string,
    input: Partial<{
      name: string;
      isDefault: boolean;
      lightVars: ThemeVars;
      darkVars: ThemeVars;
      radius: string;
      sourceCss: string;
    }>,
  ) =>
    authenticatedRequest<ThemeDefinition>(`/themes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  remove: (id: string) =>
    authenticatedRequest<void>(`/themes/${id}`, {
      method: 'DELETE',
    }),
};
