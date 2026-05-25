export type DetectedPlatform =
  | 'karel'
  | 'codelearn'
  | 'leetcode'
  | 'hackerrank'
  | 'codeforces'
  | 'codingame'
  | 'codewars'
  | 'atcoder'
  | 'stepik'
  | 'edx'
  | 'coursera'
  | 'generic-ide'
  | 'unknown';

export interface ExtractedImage {
  src: string;
  alt?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
}

export interface ExtractedScreenshot {
  dataUrl: string;
  source: 'visible-tab' | 'canvas' | 'cropped';
  width: number;
  height: number;
  capturedAt: number;
  label?: string;
}

export interface ExtractedPage {
  title: string;
  url: string;
  detectedPlatform: DetectedPlatform;
  question: string;
  instructions: string;
  code: string;
  visibleText: string;
  images: ExtractedImage[];
  screenshots: ExtractedScreenshot[];
  diagnostics: {
    questionScore: number;
    codeScore: number;
    imageCount: number;
    canvasCount: number;
  };
}

export interface OcrResult {
  text: string;
  confidence: number;
  durationMs: number;
}

export type UiLocale = 'ca' | 'es' | 'en';
export type UiTheme = 'light' | 'dark';

/** User-tunable settings — kept deliberately minimal. */
export interface ExtensionSettings {
  /** UI language for the side panel. */
  locale: UiLocale;
  /** Light or dark theme for the side panel. */
  theme: UiTheme;
  /** Whether to auto-send the prompt after injection. */
  autoSend: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  locale: 'ca',
  theme: 'light',
  autoSend: true,
};

/** Non-user-tunable constants used internally. */
export const INTERNAL = {
  /** Tesseract language code. OCR is off in the shipped build, but kept so
   * the prompt-builder type-checks. */
  ocrLang: 'eng',
  /** Max chars of extracted text included in the prompt. */
  maxPromptChars: 12000,
} as const;

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'debug';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  source: 'sidepanel' | 'background' | 'content' | 'automation' | 'ocr';
  message: string;
  data?: unknown;
}

export type AutomationStep =
  | 'idle'
  | 'analyzing'
  | 'capturing'
  | 'ocr'
  | 'opening-gem'
  | 'waiting-gem'
  | 'injecting-prompt'
  | 'uploading-images'
  | 'sending'
  | 'done'
  | 'error';

export interface AutomationStatus {
  step: AutomationStep;
  message: string;
  progress: number;
  error?: string;
}
