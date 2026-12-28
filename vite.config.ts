import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Electron loads dist/index.html from disk, so assets need relative URLs.
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  clearScreen: false,
});
