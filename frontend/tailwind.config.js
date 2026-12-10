/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#06101E',
          900: '#0A192F',
          800: '#102542',
          700: '#1B365D',
          600: '#274978',
        },
        teal: {
          500: '#0D9488',
          400: '#14B8A6',
          300: '#2DD4BF',
        },
        cyan: {
          500: '#06B6D4',
          400: '#22D3EE',
          100: '#CFFAFE',
        },
        surface: {
          base: '#F1F5F9',
          subtle: '#E2E8F0',
          card: '#FFFFFF',
          tint: '#F8FAFC',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans Devanagari',
          'Noto Sans Gujarati',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(10, 25, 47, 0.06), 0 1px 2px -1px rgba(10, 25, 47, 0.04)',
        elevated: '0 10px 25px -5px rgba(10, 25, 47, 0.08), 0 4px 10px -6px rgba(10, 25, 47, 0.04)',
      },
    },
  },
  plugins: [],
};
