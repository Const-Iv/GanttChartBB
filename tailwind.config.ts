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
        // Semantic tokens (из globals.css)
        accent: "var(--color-accent)",
        "accent-strong": "var(--color-accent-strong)",
        "accent-soft": "var(--color-accent-soft)",
        surface: "var(--color-surface)",
        "surface-muted": "var(--color-surface-muted)",
        "surface-soft": "var(--color-surface-soft)",
        border: "var(--color-border)",
        "text-muted": "var(--color-text-muted)",
        danger: "var(--color-danger)",
        "danger-soft": "var(--color-danger-soft)",
        success: "var(--color-success)",
        "success-soft": "var(--color-success-soft)",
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
