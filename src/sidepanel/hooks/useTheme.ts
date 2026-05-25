import { useEffect } from 'react';
import type { UiTheme } from '@/types';

/** Apply / remove the `dark` class on <html> based on the selected theme. */
export function useTheme(theme: UiTheme): void {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);
}
