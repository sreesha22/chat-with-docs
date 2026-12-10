import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17202a",
        paper: "#f7f3ec",
        coral: "#e86a55",
        moss: "#617a62",
      },
      boxShadow: {
        soft: "0 18px 50px rgba(23, 32, 42, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
