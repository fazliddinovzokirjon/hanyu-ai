/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        'surface-2': token('surface-2'),
        border: token('border'),
        fg: token('fg'),
        muted: token('muted'),
        brand: token('brand'),
        'brand-fg': token('brand-fg'),
        jade: token('jade'),
        warn: token('warn'),
        tone1: token('tone1'),
        tone2: token('tone2'),
        tone3: token('tone3'),
        tone4: token('tone4'),
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        han: ['"PingFang SC"', '"Hiragino Sans GB"', '"Noto Sans SC"', '"Source Han Sans SC"', '"Microsoft YaHei"', '"WenQuanYi Zen Hei"', 'sans-serif'],
      },
      borderRadius: { xl2: '1.25rem' },
      boxShadow: { card: '0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.04)' },
    },
  },
  plugins: [],
};
