import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The real app on fixtures, as static files for the public site (src/showcase). */
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist-showcase",
    emptyOutDir: true,
    reportCompressedSize: false,
    rollupOptions: { input: { showcase: "showcase.html" } },
  },
});
