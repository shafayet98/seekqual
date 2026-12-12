import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        // The API compares Origin with Host for browser mutations.
        // Vite's string shorthand rewrites Host to the API address.
        changeOrigin: false,
      },
    },
  },
});
