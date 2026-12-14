/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#fb923c",
          500: "#f97316",
          600: "#ea580c",
          700: "#c2410c",
          800: "#9a3412",
          900: "#7c2d12",
        },
        cream: {
          50: "#fffbf5",
          100: "#fef5ea",
          200: "#fbead4",
        },
        espresso: {
          800: "#292524",
          900: "#1c1917",
          950: "#120f0d",
        },
      },
    },
  },
  plugins: [],
};
