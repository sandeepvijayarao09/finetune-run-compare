import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// VITE_STATIC=1 builds the GitHub Pages version: comparisons run in the browser (same core code as the API),
// and feedback goes to a prefilled GitHub issue instead of the API's SQLite table.
export default defineConfig({
  root: import.meta.dirname,
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { "/api": "http://127.0.0.1:8793" },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
