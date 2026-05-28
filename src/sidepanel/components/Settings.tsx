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

  const segActive =
    'text-white dark:text-ink-900 bg-ink-900 dark:bg-ink-50 border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]';
  const segIdle =
    'text-ink-700 dark:text-ink-200 bg-white/55 dark:bg-white/[0.04] border-black/10 dark:border-white/10 hover:bg-white/80 dark:hover:bg-white/[0.08]';

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-white/70 dark:bg-ink-950/80 backdrop-blur-2xl animate-fade-in">
      {/* Dot-matrix substrate so the drawer reads as part of the same hardware. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
          backgroundSize: '14px 14px',
          color: 'rgba(0,0,0,0.06)',
        }}
      />

      <div className="relative flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-signal-500" />
          <span className="font-dot uppercase tracking-dot text-[10px] text-ink-700 dark:text-ink-200">
            {t.settingsTitle}
          </span>
        </div>
        <button
          onClick={onClose}
          className="btn-ghost px-2.5 py-1 font-dot uppercase tracking-dot text-[10px]"
        >
          {t.close}
        </button>
      </div>
      <div className="relative hairline mx-4" />

      <div className="relative flex-1 overflow-y-auto p-5 space-y-6">
        <section>
          <label className="label-dot block mb-2.5">{t.language}</label>
          <div className="grid grid-cols-3 gap-1.5">
            {LOCALES.map((opt) => {
              const active = settings.locale === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => apply({ locale: opt.value as UiLocale })}
                  className={`btn h-10 border ${active ? segActive : segIdle}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <label className="label-dot block mb-2.5">{t.theme}</label>
          <div className="grid grid-cols-2 gap-1.5">
            {themes.map((opt) => {
              const active = settings.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => apply({ theme: opt.value })}
                  className={`btn h-10 gap-2 border ${active ? segActive : segIdle}`}
                >
                  <span className="text-base">{opt.icon}</span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="glass p-3.5 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13px] font-medium text-ink-900 dark:text-ink-50">
                {t.autoSendLabel}
              </span>
              <span className="chip chip-signal">{t.recommended}</span>
            </div>
            <span className="label-dot">{t.defaultLabel}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSend}
            onClick={() => apply({ autoSend: !settings.autoSend })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full
                        transition-colors duration-200 focus:outline-none
                        focus-visible:ring-2 focus-visible:ring-signal-500/40
                        border ${
                          settings.autoSend
                            ? 'bg-ink-900 dark:bg-ink-50 border-transparent shadow-[0_0_0_2px_rgba(255,59,48,0.18)]'
                            : 'bg-white/60 dark:bg-white/[0.05] border-black/10 dark:border-white/10'
                        }`}
          >
            <span
              aria-hidden
              className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                settings.autoSend
                  ? 'translate-x-[24px] bg-signal-500 shadow-[0_0_8px_rgba(255,59,48,0.6)]'
                  : 'translate-x-[3px] bg-ink-400 dark:bg-ink-400'
              }`}
            />
          </button>
        </section>

        <section className="glass p-3.5 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[13px] font-medium text-ink-900 dark:text-ink-50">
              {t.autoApplyLabel}
            </span>
            <span className="label-dot text-ink-500 dark:text-ink-400 leading-snug">
              {t.autoApplyHelp}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoApply}
            onClick={() => apply({ autoApply: !settings.autoApply })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full
                        transition-colors duration-200 focus:outline-none
                        focus-visible:ring-2 focus-visible:ring-signal-500/40
                        border ${
                          settings.autoApply
                            ? 'bg-ink-900 dark:bg-ink-50 border-transparent shadow-[0_0_0_2px_rgba(255,59,48,0.18)]'
                            : 'bg-white/60 dark:bg-white/[0.05] border-black/10 dark:border-white/10'
                        }`}
          >
            <span
              aria-hidden
              className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                settings.autoApply
                  ? 'translate-x-[24px] bg-signal-500 shadow-[0_0_8px_rgba(255,59,48,0.6)]'
                  : 'translate-x-[3px] bg-ink-400 dark:bg-ink-400'
              }`}
            />
          </button>
        </section>

        <section className="glass p-3.5 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[13px] font-medium text-ink-900 dark:text-ink-50">
              {t.hintModeLabel}
            </span>
            <span className="label-dot text-ink-500 dark:text-ink-400 leading-snug">
              {t.hintModeHelp}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.hintMode}
            onClick={() => apply({ hintMode: !settings.hintMode })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full
                        transition-colors duration-200 focus:outline-none
                        focus-visible:ring-2 focus-visible:ring-signal-500/40
                        border ${
                          settings.hintMode
                            ? 'bg-ink-900 dark:bg-ink-50 border-transparent shadow-[0_0_0_2px_rgba(255,59,48,0.18)]'
                            : 'bg-white/60 dark:bg-white/[0.05] border-black/10 dark:border-white/10'
                        }`}
          >
            <span
              aria-hidden
              className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                settings.hintMode
                  ? 'translate-x-[24px] bg-signal-500 shadow-[0_0_8px_rgba(255,59,48,0.6)]'
                  : 'translate-x-[3px] bg-ink-400 dark:bg-ink-400'
              }`}
            />
          </button>
        </section>

      </div>
    </div>
  );
}
