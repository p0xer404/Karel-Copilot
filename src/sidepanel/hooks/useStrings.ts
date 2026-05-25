import { useMemo } from 'react';
import { getStrings, type Strings } from '@/i18n';
import type { UiLocale } from '@/types';

export function useStrings(locale: UiLocale): Strings {
  return useMemo(() => getStrings(locale), [locale]);
}
