import { LOCALES, type Strings } from '@/i18n';
import type { ExtensionSettings, UiLocale, UiTheme } from '@/types';

/**
 * Settings drawer. All controls apply *immediately* via onChange — there is no
 * Save button. The parent persists each patch to chrome.storage.sync.
 */
export function Settings({
  settings,
  t,
  onChange,
  onClose,
}: {
  settings: ExtensionSettings;
  t: Strings;
  onChange: (patch: Partial<ExtensionSettings>) => Promise<unknown>;
  onClose: () => void;
}) {
  const themes: { value: UiTheme; label: string; icon: string }[] = [
    { value: 'light', label: t.themeLight, icon: '☀' },
    { value: 'dark', label: t.themeDark, icon: '☾' },
  ];

  const apply = (patch: Partial<ExtensionSettings>) => {
    void onChange(patch);
  };

  return (
    <div className="fixed inset-0 z-30 bg-gray-50 dark:bg-ink-950/95 backdrop-blur-md animate-fade-in flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-ink-700/60">
        <h2 className="text-sm font-semibold">{t.settingsTitle}</h2>
        <button onClick={onClose} className="btn-ghost px-2 py-1 text-xs">
          {t.close}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section>
          <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-ink-300 mb-2">
            {t.language}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {LOCALES.map((opt) => {
              const active = settings.locale === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => apply({ locale: opt.value as UiLocale })}
                  className={`btn h-10 ${
                    active
                      ? 'bg-accent-500 text-white shadow-md shadow-accent-500/30'
                      : 'bg-white text-gray-900 border border-gray-200 hover:bg-gray-100 dark:bg-ink-800 dark:hover:bg-ink-700 dark:text-ink-100 dark:border-ink-700/60'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-ink-300 mb-2">
            {t.theme}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {themes.map((opt) => {
              const active = settings.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => apply({ theme: opt.value })}
                  className={`btn h-10 gap-2 ${
                    active
                      ? 'bg-accent-500 text-white shadow-md shadow-accent-500/30'
                      : 'bg-white text-gray-900 border border-gray-200 hover:bg-gray-100 dark:bg-ink-800 dark:hover:bg-ink-700 dark:text-ink-100 dark:border-ink-700/60'
                  }`}
                >
                  <span className="text-base">{opt.icon}</span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card p-3 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm">{t.autoSendLabel}</span>
              <span className="chip bg-accent-500/15 text-accent-600 dark:text-accent-400 border border-accent-500/30">
                {t.recommended}
              </span>
            </div>
            <span className="text-[11px] text-gray-500 dark:text-ink-400">
              {t.defaultLabel}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSend}
            onClick={() => apply({ autoSend: !settings.autoSend })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-accent-500/40 ${
              settings.autoSend ? 'bg-accent-500' : 'bg-gray-300 dark:bg-ink-700'
            }`}
          >
            <span
              aria-hidden
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                settings.autoSend ? 'translate-x-[22px]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </section>
      </div>
    </div>
  );
}
