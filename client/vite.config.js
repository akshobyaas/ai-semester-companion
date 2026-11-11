import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    // Proxies relative /api/... calls to the backend. Inside Docker the
    // backend's hostname is "server"; for bare local dev set
    // VITE_API_PROXY_TARGET=http://localhost:8000.
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET || "http://server:8000",
        changeOrigin: true,
      },
    },
  },
});
