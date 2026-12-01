import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { target: "es2020", chunkSizeWarningLimit: 1500 },
  // En local, même proxy que sur Vercel : /mapi → API Montra
  server: { proxy: { "/mapi": { target: "https://api.montramarkets.xyz", changeOrigin: true, rewrite: (p) => p.replace(/^\/mapi/, "/api") } } },
});
