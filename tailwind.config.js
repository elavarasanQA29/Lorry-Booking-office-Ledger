/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  // Hover styles only where a real pointer can hover, so a tap on the office phone
  // never leaves a button stuck in its hover colour.
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        tamil: ['"Anek Tamil Variable"', '"Noto Sans Tamil"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Ledger paper: the warm neutrals everything sits on
        paper: {
          50: 'rgb(var(--paper-50) / <alpha-value>)',
          100: 'rgb(var(--paper-100) / <alpha-value>)',
          200: 'rgb(var(--paper-200) / <alpha-value>)',
          300: 'rgb(var(--paper-300) / <alpha-value>)',
          400: 'rgb(var(--paper-400) / <alpha-value>)',
          500: 'rgb(var(--paper-500) / <alpha-value>)',
          DEFAULT: 'rgb(var(--paper-default) / <alpha-value>)',
        },
        // Text
        ink: {
          300: 'rgb(var(--ink-300) / <alpha-value>)',
          400: 'rgb(var(--ink-400) / <alpha-value>)',
          500: 'rgb(var(--ink-500) / <alpha-value>)',
          600: 'rgb(var(--ink-600) / <alpha-value>)',
          700: 'rgb(var(--ink-700) / <alpha-value>)',
          800: 'rgb(var(--ink-800) / <alpha-value>)',
          900: 'rgb(var(--ink-900) / <alpha-value>)',
          DEFAULT: 'rgb(var(--ink-default) / <alpha-value>)',
        },
        // Pen: blue on paper, peacock teal in the dark; actions and selection
        pen: {
          50: 'rgb(var(--pen-50) / <alpha-value>)',
          100: 'rgb(var(--pen-100) / <alpha-value>)',
          200: 'rgb(var(--pen-200) / <alpha-value>)',
          300: 'rgb(var(--pen-300) / <alpha-value>)',
          500: 'rgb(var(--pen-500) / <alpha-value>)',
          600: 'rgb(var(--pen-600) / <alpha-value>)',
          700: 'rgb(var(--pen-700) / <alpha-value>)',
          800: 'rgb(var(--pen-800) / <alpha-value>)',
          900: 'rgb(var(--pen-900) / <alpha-value>)',
        },
        // To-Pay: money still to be collected
        marigold: {
          50: 'rgb(var(--marigold-50) / <alpha-value>)',
          100: 'rgb(var(--marigold-100) / <alpha-value>)',
          200: 'rgb(var(--marigold-200) / <alpha-value>)',
          300: 'rgb(var(--marigold-300) / <alpha-value>)',
          400: 'rgb(var(--marigold-400) / <alpha-value>)',
          500: 'rgb(var(--marigold-500) / <alpha-value>)',
          600: 'rgb(var(--marigold-600) / <alpha-value>)',
          700: 'rgb(var(--marigold-700) / <alpha-value>)',
          800: 'rgb(var(--marigold-800) / <alpha-value>)',
          900: 'rgb(var(--marigold-900) / <alpha-value>)',
        },
        // Paid: money in the drawer
        leaf: {
          50: 'rgb(var(--leaf-50) / <alpha-value>)',
          100: 'rgb(var(--leaf-100) / <alpha-value>)',
          200: 'rgb(var(--leaf-200) / <alpha-value>)',
          500: 'rgb(var(--leaf-500) / <alpha-value>)',
          600: 'rgb(var(--leaf-600) / <alpha-value>)',
          700: 'rgb(var(--leaf-700) / <alpha-value>)',
          800: 'rgb(var(--leaf-800) / <alpha-value>)',
        },
        // Expenses, deleting, and the ledger's red margin line
        kumkum: {
          50: 'rgb(var(--kumkum-50) / <alpha-value>)',
          100: 'rgb(var(--kumkum-100) / <alpha-value>)',
          200: 'rgb(var(--kumkum-200) / <alpha-value>)',
          500: 'rgb(var(--kumkum-500) / <alpha-value>)',
          600: 'rgb(var(--kumkum-600) / <alpha-value>)',
          700: 'rgb(var(--kumkum-700) / <alpha-value>)',
          800: 'rgb(var(--kumkum-800) / <alpha-value>)',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgb(var(--shadow-tint) / 0.06), 0 10px 24px -14px rgb(var(--shadow-tint) / 0.22)',
        lift: '0 2px 6px rgb(var(--shadow-tint) / 0.08), 0 20px 40px -16px rgb(var(--shadow-tint) / 0.3)',
        bar: '0 -1px 0 rgb(var(--shadow-tint) / 0.08), 0 -14px 28px -18px rgb(var(--shadow-tint) / 0.28)',
        action: '0 1px 0 rgba(255, 255, 255, 0.18) inset, 0 8px 18px -8px rgb(var(--action-glow) / 0.55)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    },
  },
  plugins: [],
}
