import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// BASE_PATH is "/english-coach/" on GitHub Pages, "/" locally.
export default defineConfig({
  base: process.env.BASE_PATH || "/",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { fs: { allow: [".."] } },
});
