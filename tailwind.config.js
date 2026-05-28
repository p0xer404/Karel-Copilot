/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx,html}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Pure monochrome stack — Apple system gray + Nothing's industrial black.
        ink: {
          50: '#fafafa',
          100: '#f4f4f5',
          200: '#e4e4e7',
          300: '#a1a1aa',
          400: '#71717a',
          500: '#52525b',
          600: '#3f3f46',
          700: '#27272a',
          800: '#18181b',
          900: '#0a0a0b',
          950: '#050506',
        },
        // Single signature accent — Nothing red / Apple system red.
        signal: {
          400: '#ff5757',
          500: '#ff3b30',
          600: '#e02418',
        },
      },
      fontFamily: {
        sans: [
          'SF Pro Text',
          '-apple-system',
          'BlinkMacSystemFont',
          'Inter',
          'Segoe UI',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        mono: [
          'SF Mono',
          'JetBrains Mono',
          'Menlo',
          'Consolas',
          'Liberation Mono',
          'monospace',
        ],
        // "Dot" voice for labels, status, chips — the Nothing NDot register.
        dot: [
          'SF Mono',
          'JetBrains Mono',
          'Menlo',
          'monospace',
        ],
      },
      letterSpacing: {
        dot: '0.18em',
      },
      borderRadius: {
        glass: '14px',
      },
      boxShadow: {
        glass:
          '0 1px 0 0 rgba(255,255,255,0.06) inset, 0 0 0 1px rgba(255,255,255,0.04) inset, 0 8px 24px -12px rgba(0,0,0,0.4)',
        'glass-light':
          '0 1px 0 0 rgba(255,255,255,0.6) inset, 0 0 0 1px rgba(0,0,0,0.04) inset, 0 6px 20px -12px rgba(0,0,0,0.18)',
        signal: '0 0 0 1px rgba(255,59,48,0.4), 0 8px 24px -8px rgba(255,59,48,0.45)',
      },
      animation: {
        'fade-in': 'fadeIn 220ms cubic-bezier(0.32, 0.72, 0, 1)',
        'slide-up': 'slideUp 280ms cubic-bezier(0.32, 0.72, 0, 1)',
        pulse: 'pulse 1.4s ease-in-out infinite',
        'pulse-dot': 'pulseDot 1.6s ease-in-out infinite',
        scan: 'scan 2.2s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.4', transform: 'scale(0.85)' },
        },
        scan: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
    },
  },
  plugins: [],
};
