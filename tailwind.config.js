import defaultTheme from 'tailwindcss/defaultTheme';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './client/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#090B0F',
        'surface-1': '#0F1218',
        'surface-2': '#141820',
        'surface-3': '#1A1F29',
        'surface-4': '#222834',
        accent: '#3B82F6',
        'accent-hover': '#2563EB',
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
        sans: ['"Plus Jakarta Sans"', ...defaultTheme.fontFamily.sans],
        mono: ['"JetBrains Mono"', ...defaultTheme.fontFamily.mono],
      },
      boxShadow: {
        card: 'var(--app-shadow-card)',
        'card-hover': 'var(--app-shadow-card-hover)',
        'glass-float': '0 24px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
      },
      borderRadius: {
        sm: '4px',
        md: '6px',
        lg: '8px',
        erp: '10px',
        xl: '12px',
      },
    },
  },
  plugins: [],
};
