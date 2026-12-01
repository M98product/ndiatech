import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import montra from "./api/montra.js";

export default defineConfig({
  plugins: [
    react(),
    // En local, même relais que sur Vercel : /api/montra
    {
      name: "montra-relay",
      configureServer(server) {
        server.middlewares.use((req, res, next) => (req.url.startsWith("/api/montra") ? montra(req, res) : next()));
      },
    },
  ],
  build: { target: "es2020", chunkSizeWarningLimit: 1500 },
});
