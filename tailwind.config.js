const defaultTheme = require('tailwindcss/defaultTheme')

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ["./src/**/*.{razor,html,cshtml}"],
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
        'app-ring': 'rgb(var(--app-ring) / <alpha-value>)'
      },
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
      },
      boxShadow: {
        card: '0 4px 6px -1px rgb(0 0 0 / 0.08), 0 2px 4px -2px rgb(0 0 0 / 0.08)',
        'card-hover': '0 10px 15px -3px rgb(0 0 0 / 0.12), 0 4px 6px -4px rgb(0 0 0 / 0.12)',
      },
      borderRadius: {
        xl: '1rem',
        '2xl': '1.5rem',
      },
    },
  },
  plugins: [],
}
