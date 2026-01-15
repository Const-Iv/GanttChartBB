import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Business Booster Brand Colors
        "brand-yellow": "#FFD200", // Primary/Accent - солнечный желтый для действий и акцентов
        "brand-black": "#000000", // Secondary/Text - глубокий черный для заголовков
        "brand-gray": "#E5E7EB", // Neutral/Borders - светло-серый для границ и сетки
        "brand-white": "#FFFFFF", // Background - чистый белый для воздушности
      },
      fontFamily: {
        // Современный шрифт sans-serif как в брендбуке Business Booster
        sans: [
          "Inter",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
