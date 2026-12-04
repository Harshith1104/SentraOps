import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwind()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": process.env.VITE_API_TARGET ?? "http://127.0.0.1:4000",
      "/socket.io": { target: process.env.VITE_API_TARGET ?? "http://127.0.0.1:4000", ws: true },
    },
  },
});
