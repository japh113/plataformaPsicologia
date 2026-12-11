const colorsFrom = family => Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(step =>
    [step, `rgb(var(--${family}-${step}) / <alpha-value>)`])
);
const plum = colorsFrom('plum');
const neutral = colorsFrom('warm');
const sage = colorsFrom('sage');

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        white: 'rgb(var(--paper) / <alpha-value>)',
        gray: neutral,
        slate: neutral,
        indigo: plum,
        violet: plum,
        teal: sage,
      },
    },
  },
  plugins: [],
};
