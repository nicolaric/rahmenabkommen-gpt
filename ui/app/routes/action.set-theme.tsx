import { themeSessionResolver } from '@yeos/shared/theme/server';
import { createThemeAction } from 'remix-themes';

export const action = createThemeAction(themeSessionResolver);
