import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--bg-canvas)",
        foreground: "var(--text-primary)",
        surface: {
          canvas: "var(--bg-canvas)",
          DEFAULT: "var(--bg-surface)",
          subtle: "var(--bg-subtle)",
          elevated: "var(--bg-elevated)",
          hover: "var(--bg-hover)",
        },
        border: {
          DEFAULT: "var(--border-default)",
          strong: "var(--border-strong)",
        },
        ink: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        accent: {
          DEFAULT: "var(--accent-primary)",
          secondary: "var(--accent-secondary)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
        },
        catalyst: {
          blue: "#2563EB",
          blueHover: "#1D4ED8",
          blueLight: "#EFF6FF",
          navy: "#142B50",
          navyDark: "#0B1930",
          navyLight: "#1D3B68",
          text: "var(--text-primary)",
          textLight: "var(--text-secondary)",
          muted: "var(--text-muted)",
          bg: "var(--bg-canvas)",
          surface: "var(--bg-surface)",
          border: "var(--border-default)",
          borderHover: "var(--border-strong)",
          success: "#16A36A",
          successLight: "#ECFDF5",
          warning: "#D99A21",
          warningLight: "#FFFBEB",
          danger: "#DC4545",
          dangerLight: "#FEF2F2",
          info: "#3985D8",
          infoLight: "#F0F9FF",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "var(--shadow-card)",
        cardHover: "var(--shadow-card-hover)",
        dropdown: "var(--shadow-dropdown)",
      },
      borderRadius: {
        sm: "6px",
        md: "8px",
        lg: "10px",
        xl: "12px",
      },
    },
  },
  plugins: [],
};
export default config;
