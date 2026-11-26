/** @type {import('tailwindcss').Config} */
// Wolf palette copied exactly from ProwlPay (prowlpay.co.ke) so the agent
// console looks like part of the same product.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        wolf: {
          50:  "#EAF3DE",
          100: "#C0DD97",
          200: "#97C459",
          300: "#7AB83A",
          400: "#639922",
          500: "#3B6D11",
          600: "#27500A",
          700: "#173404",
          800: "#0E2202",
          900: "#091501",
          950: "#050D00",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
