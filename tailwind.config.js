/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Rajdhani', 'system-ui', 'sans-serif'],
        tech: ['"Share Tech Mono"', 'ui-monospace', 'monospace']
      },
      colors: {
        void: '#05080a',
        panel: '#081015',
        holo: '#5eead4',
        ice: '#7dd3fc',
        warning: '#fbbf24',
        danger: '#f87171'
      },
      boxShadow: {
        holo: '0 0 24px rgba(34, 211, 238, 0.12), inset 0 0 40px rgba(34, 211, 238, 0.04)',
        amber: '0 0 24px rgba(251, 191, 36, 0.12)'
      },
      animation: {
        scan: 'scan 8s linear infinite',
        flicker: 'flicker 4s linear infinite',
        'pulse-slow': 'pulse 3.2s ease-in-out infinite',
        boot: 'boot 2.2s ease-out forwards'
      },
      keyframes: {
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100vh)' }
        },
        flicker: {
          '0%, 100%': { opacity: '0.9' },
          '48%': { opacity: '0.82' },
          '50%': { opacity: '1' },
          '52%': { opacity: '0.78' }
        },
        boot: {
          '0%': { width: '0%' },
          '100%': { width: '100%' }
        }
      }
    }
  },
  plugins: []
}
