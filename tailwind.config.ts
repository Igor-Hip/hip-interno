import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const hsl = (v: string) => `hsl(var(${v}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Manrope Variable"', "Inter", "system-ui", "sans-serif"],
        display: ['"Plus Jakarta Sans Variable"', '"Manrope Variable"', "system-ui", "sans-serif"],
      },
      colors: {
        background: hsl("--background"),
        foreground: hsl("--foreground"),
        surface: hsl("--surface"),
        "surface-2": hsl("--surface-2"),
        border: hsl("--border"),
        input: hsl("--border"),
        ring: hsl("--primary"),
        muted: { DEFAULT: hsl("--surface-2"), foreground: hsl("--muted-foreground") },
        primary: { DEFAULT: hsl("--primary"), hover: hsl("--primary-hover"), foreground: "#ffffff" },
        accent: { DEFAULT: hsl("--accent"), soft: hsl("--accent-soft"), foreground: hsl("--accent-foreground") },
        navy: { 950: "#06173B", 900: "#091F49", 800: "#112A5E", 700: "#183060" },
        "blue-logo": "#1F4E9C",
        danger: hsl("--danger"),
        warning: hsl("--warning"),
        attention: hsl("--attention"),
        success: hsl("--success"),
        info: hsl("--info"),
        ink: {
          danger: "#B3261E",
          warning: "#A84300",
          attention: "#7A5B00",
          success: "#1E6B34",
          info: "#0E6A80",
          blue: "#1B3B7A",
        },
      },
      borderRadius: { field: "10px", card: "14px", column: "24px" },
      boxShadow: {
        card: "0 1px 2px rgba(10,33,78,.06), 0 4px 12px rgba(10,33,78,.06)",
        modal: "0 20px 50px rgba(10,33,78,.25)",
      },
      fontSize: { "2xs": ["12px", "1.5"] },
    },
  },
  plugins: [animate],
} satisfies Config;
