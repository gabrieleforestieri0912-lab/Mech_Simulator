/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        stencil: ['"Saira Stencil One"', '"IBM Plex Sans"', 'sans-serif']
      },
      fontSize: {
        meta: ['11px', '16px'],
        label: ['12px', '16px'],
        body: ['13px', '20px'],
        ui: ['14px', '20px'],
        figure: ['16px', '20px']
      },
      colors: {
        surface: {
          deep: '#0f0f10',
          page: '#141415',
          card: '#19191b',
          raised: '#232325'
        },
        fg: {
          DEFAULT: '#ededed',
          2: '#a1a1a6',
          3: '#85858b'
        },
        line: {
          DEFAULT: 'rgba(237, 237, 237, 0.08)',
          strong: 'rgba(237, 237, 237, 0.16)'
        },
        accent: '#e3a81c',
        ok: '#4cc38a',
        warn: '#d9822b',
        crit: '#e5484d'
      },
      borderRadius: {
        small: '6px',
        control: '8px',
        panel: '12px'
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)'
      }
    }
  },
  plugins: []
}
