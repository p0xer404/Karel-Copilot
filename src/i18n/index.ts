import type { UiLocale } from '@/types';

/** Translation keys used across the side panel. */
export interface Strings {
  // Header
  appSubtitle: string;
  settings: string;
  details: string;
  // Buttons
  autoSolve: string;
  analyze: string;
  capture: string;
  send: string;
  // Status messages
  ready: string;
  analyzing: string;
  capturing: string;
  ocrRunning: string;
  waitingGem: string;
  injecting: string;
  done: string;
  pageAnalyzed: string;
  screenshotCaptured: string;
  sent: string;
  staged: string;
  // Logs
  autoSolveStarted: string;
  autoSolveComplete: string;
  // Details / sections
  noAnalysisYet: string;
  noAnalysisCta: string;
  imagesCount: string;
  canvasCount: string;
  codeChars: string;
  questionChars: string;
  screenshotsTitle: string;
  promptPreviewTitle: string;
  logsTitle: string;
  clear: string;
  noActivity: string;
  // Iframe
  iframeReload: string;
  iframeOpenInTab: string;
  // Settings drawer
  settingsTitle: string;
  close: string;
  cancel: string;
  save: string;
  saved: string;
  language: string;
  autoSendLabel: string;
  recommended: string;
  defaultLabel: string;
  theme: string;
  themeLight: string;
  themeDark: string;
  autoApplyLabel: string;
  autoApplyHelp: string;
  // Hint / training mode
  hintModeLabel: string;
  hintModeHelp: string;
  hintSectionTitle: string;
  supabaseUrlLabel: string;
  supabaseKeyLabel: string;
  supabaseBucketLabel: string;
  supabaseTableLabel: string;
  // Overlay status
  awaitingHint: string;
  uploadingHint: string;
  hintUploaded: string;
  hintSkipped: string;
  hintNotConfigured: string;
  // Overlay UI (English only — overlay is page-injected, kept simple)
  overlayTitle: string;
  overlayModeGrid: string;
  overlayModeFree: string;
  overlayToolPath: string;
  overlayToolBeeper: string;
  overlayToolWall: string;
  overlayToolErase: string;
  overlayCols: string;
  overlayRows: string;
  overlayNote: string;
  overlayConfirm: string;
  overlaySkip: string;
  overlayClear: string;
}

const CA: Strings = {
  appSubtitle: 'Assistent per a Karel',
  settings: 'Preferències',
  details: 'Detalls',
  autoSolve: 'Resol automàticament',
  analyze: 'Analitza',
  capture: 'Captura',
  send: 'Envia',
  ready: 'Llest.',
  analyzing: 'Analitzant la pàgina…',
  capturing: 'Capturant el món de Karel…',
  ocrRunning: 'Executant OCR…',
  waitingGem: 'Esperant l\'assistent…',
  injecting: 'Enviant a l\'assistent…',
  done: 'Fet.',
  pageAnalyzed: 'Pàgina analitzada.',
  screenshotCaptured: 'Captura feta.',
  sent: 'Enviat.',
  staged: 'Prompt preparat (no enviat).',
  autoSolveStarted: 'Resolució automàtica iniciada',
  autoSolveComplete: 'Fet.',
  noAnalysisYet: 'Encara no hi ha cap anàlisi.',
  noAnalysisCta: 'Fes clic a Analitza.',
  imagesCount: 'imatges',
  canvasCount: 'canvas',
  codeChars: 'car. codi',
  questionChars: 'car. enunciat',
  screenshotsTitle: 'Captures',
  promptPreviewTitle: 'Vista prèvia del prompt',
  logsTitle: 'Registre',
  clear: 'Neteja',
  noActivity: 'Cap activitat encara.',
  iframeReload: 'Recarrega',
  iframeOpenInTab: 'Obre en una pestanya',
  settingsTitle: 'Preferències',
  close: 'Tanca',
  cancel: 'Cancel·la',
  save: 'Desa',
  saved: 'Desat.',
  language: 'Idioma',
  autoSendLabel: 'Envia automàticament',
  recommended: 'Recomanat',
  defaultLabel: 'predeterminat',
  theme: 'Aparença',
  themeLight: 'Clar',
  themeDark: 'Fosc',
  autoApplyLabel: 'Aplica el codi automàticament',
  autoApplyHelp: 'Quan Gemini acabi, el codi s\'enganxa a l\'editor de la pàgina del problema.',
  hintModeLabel: 'Mode entrenament (dibuixa el camí)',
  hintModeHelp: 'Abans de resoldre, et permet marcar el camí, beepers i parets per a entrenar la IA.',
  hintSectionTitle: 'Backend d\'entrenament (Supabase)',
  supabaseUrlLabel: 'URL de Supabase',
  supabaseKeyLabel: 'Clau anon',
  supabaseBucketLabel: 'Bucket d\'emmagatzematge',
  supabaseTableLabel: 'Taula',
  awaitingHint: 'Esperant el camí dibuixat…',
  uploadingHint: 'Pujant dades d\'entrenament…',
  hintUploaded: 'Dades d\'entrenament desades.',
  hintSkipped: 'Mode entrenament cancel·lat.',
  hintNotConfigured: 'Falta configurar Supabase: omet la pujada.',
  overlayTitle: 'Marca el camí · beepers · parets',
  overlayModeGrid: 'Quadrícula',
  overlayModeFree: 'Lliure',
  overlayToolPath: 'Camí',
  overlayToolBeeper: 'Beeper',
  overlayToolWall: 'Paret',
  overlayToolErase: 'Esborra',
  overlayCols: 'Columnes',
  overlayRows: 'Files',
  overlayNote: 'Nota (opcional)',
  overlayConfirm: 'Confirma',
  overlaySkip: 'Omet',
  overlayClear: 'Buida',
};

const ES: Strings = {
  appSubtitle: 'Asistente de Karel',
  settings: 'Ajustes',
  details: 'Detalles',
  autoSolve: 'Resolver automáticamente',
  analyze: 'Analizar',
  capture: 'Captura',
  send: 'Enviar',
  ready: 'Listo.',
  analyzing: 'Analizando la página…',
  capturing: 'Capturando el mundo de Karel…',
  ocrRunning: 'Ejecutando OCR…',
  waitingGem: 'Esperando al asistente…',
  injecting: 'Enviando al asistente…',
  done: 'Hecho.',
  pageAnalyzed: 'Página analizada.',
  screenshotCaptured: 'Captura realizada.',
  sent: 'Enviado.',
  staged: 'Prompt preparado (no enviado).',
  autoSolveStarted: 'Resolución automática iniciada',
  autoSolveComplete: 'Hecho.',
  noAnalysisYet: 'Aún no hay análisis.',
  noAnalysisCta: 'Pulsa Analizar.',
  imagesCount: 'imágenes',
  canvasCount: 'canvas',
  codeChars: 'car. código',
  questionChars: 'car. enunciado',
  screenshotsTitle: 'Capturas',
  promptPreviewTitle: 'Previsualización del prompt',
  logsTitle: 'Registro',
  clear: 'Limpiar',
  noActivity: 'Sin actividad todavía.',
  iframeReload: 'Recargar',
  iframeOpenInTab: 'Abrir en una pestaña',
  settingsTitle: 'Ajustes',
  close: 'Cerrar',
  cancel: 'Cancelar',
  save: 'Guardar',
  saved: 'Guardado.',
  language: 'Idioma',
  autoSendLabel: 'Enviar automáticamente',
  recommended: 'Recomendado',
  defaultLabel: 'predeterminado',
  theme: 'Apariencia',
  themeLight: 'Claro',
  themeDark: 'Oscuro',
  autoApplyLabel: 'Aplicar el código automáticamente',
  autoApplyHelp: 'Cuando Gemini termine, el código se pega en el editor de la página del problema.',
  hintModeLabel: 'Modo entrenamiento (dibuja el camino)',
  hintModeHelp: 'Antes de resolver, te permite marcar el camino, beepers y paredes para entrenar la IA.',
  hintSectionTitle: 'Backend de entrenamiento (Supabase)',
  supabaseUrlLabel: 'URL de Supabase',
  supabaseKeyLabel: 'Clave anon',
  supabaseBucketLabel: 'Bucket de almacenamiento',
  supabaseTableLabel: 'Tabla',
  awaitingHint: 'Esperando el camino dibujado…',
  uploadingHint: 'Subiendo datos de entrenamiento…',
  hintUploaded: 'Datos de entrenamiento guardados.',
  hintSkipped: 'Modo entrenamiento cancelado.',
  hintNotConfigured: 'Falta configurar Supabase: se omite la subida.',
  overlayTitle: 'Marca el camino · beepers · paredes',
  overlayModeGrid: 'Cuadrícula',
  overlayModeFree: 'Libre',
  overlayToolPath: 'Camino',
  overlayToolBeeper: 'Beeper',
  overlayToolWall: 'Pared',
  overlayToolErase: 'Borrar',
  overlayCols: 'Columnas',
  overlayRows: 'Filas',
  overlayNote: 'Nota (opcional)',
  overlayConfirm: 'Confirmar',
  overlaySkip: 'Omitir',
  overlayClear: 'Vaciar',
};

const EN: Strings = {
  appSubtitle: 'Karel assistant',
  settings: 'Settings',
  details: 'Details',
  autoSolve: 'Auto Solve',
  analyze: 'Analyze',
  capture: 'Capture',
  send: 'Send',
  ready: 'Ready.',
  analyzing: 'Analyzing page…',
  capturing: 'Capturing Karel world…',
  ocrRunning: 'Running OCR…',
  waitingGem: 'Waiting for the assistant…',
  injecting: 'Sending to the assistant…',
  done: 'Done.',
  pageAnalyzed: 'Page analyzed.',
  screenshotCaptured: 'Screenshot captured.',
  sent: 'Sent.',
  staged: 'Prompt staged (not sent).',
  autoSolveStarted: 'Auto-solve started',
  autoSolveComplete: 'Done.',
  noAnalysisYet: 'No analysis yet.',
  noAnalysisCta: 'Click Analyze.',
  imagesCount: 'images',
  canvasCount: 'canvas',
  codeChars: 'code chars',
  questionChars: 'question chars',
  screenshotsTitle: 'Screenshots',
  promptPreviewTitle: 'Prompt preview',
  logsTitle: 'Logs',
  clear: 'Clear',
  noActivity: 'No activity yet.',
  iframeReload: 'Reload',
  iframeOpenInTab: 'Open in a tab',
  settingsTitle: 'Settings',
  close: 'Close',
  cancel: 'Cancel',
  save: 'Save',
  saved: 'Saved.',
  language: 'Language',
  autoSendLabel: 'Auto-send',
  recommended: 'Recommended',
  defaultLabel: 'default',
  theme: 'Appearance',
  themeLight: 'Light',
  themeDark: 'Dark',
  autoApplyLabel: 'Auto-apply code',
  autoApplyHelp: 'When Gemini finishes, paste the generated code into the problem page\'s editor.',
  hintModeLabel: 'Training mode (draw the path)',
  hintModeHelp: 'Before solving, let you mark the path, beepers and walls to train the AI.',
  hintSectionTitle: 'Training backend (Supabase)',
  supabaseUrlLabel: 'Supabase URL',
  supabaseKeyLabel: 'Anon key',
  supabaseBucketLabel: 'Storage bucket',
  supabaseTableLabel: 'Table',
  awaitingHint: 'Waiting for drawn path…',
  uploadingHint: 'Uploading training data…',
  hintUploaded: 'Training data saved.',
  hintSkipped: 'Training mode skipped.',
  hintNotConfigured: 'Supabase not configured: skipping upload.',
  overlayTitle: 'Mark path · beepers · walls',
  overlayModeGrid: 'Grid',
  overlayModeFree: 'Free',
  overlayToolPath: 'Path',
  overlayToolBeeper: 'Beeper',
  overlayToolWall: 'Wall',
  overlayToolErase: 'Erase',
  overlayCols: 'Cols',
  overlayRows: 'Rows',
  overlayNote: 'Note (optional)',
  overlayConfirm: 'Confirm',
  overlaySkip: 'Skip',
  overlayClear: 'Clear',
};

const DICT: Record<UiLocale, Strings> = { ca: CA, es: ES, en: EN };

export const LOCALES: { value: UiLocale; label: string }[] = [
  { value: 'ca', label: 'Català' },
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
];

export function getStrings(locale: UiLocale): Strings {
  return DICT[locale] ?? CA;
}
