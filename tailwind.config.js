import defaultTheme from 'tailwindcss/defaultTheme';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './client/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'app-bg': 'rgb(var(--app-bg) / <alpha-value>)',
        'app-surface': 'rgb(var(--app-surface) / <alpha-value>)',
        'app-surface-muted': 'rgb(var(--app-surface-muted) / <alpha-value>)',
        'app-surface-strong': 'rgb(var(--app-surface-strong) / <alpha-value>)',
        'app-border': 'rgb(var(--app-border) / <alpha-value>)',
        'app-border-strong': 'rgb(var(--app-border-strong) / <alpha-value>)',
        'app-foreground': 'rgb(var(--app-foreground) / <alpha-value>)',
        'app-foreground-muted': 'rgb(var(--app-foreground-muted) / <alpha-value>)',
        'app-primary': 'rgb(var(--app-primary) / <alpha-value>)',
        'app-primary-foreground': 'rgb(var(--app-primary-foreground) / <alpha-value>)',
        'app-success': 'rgb(var(--app-success) / <alpha-value>)',
        'app-warning': 'rgb(var(--app-warning) / <alpha-value>)',
        'app-danger': 'rgb(var(--app-danger) / <alpha-value>)',
        'app-ring': 'rgb(var(--app-ring) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
      },
      boxShadow: {
        card: 'var(--app-shadow-card)',
        'card-hover': 'var(--app-shadow-card-hover)',
        clay: 'var(--app-shadow-clay)',
      },
      borderRadius: {
        xl: '1rem',
        '2xl': '1.5rem',
      },
    },
  },
  plugins: [],
};
