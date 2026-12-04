import { defineConfig } from "vite";

// Keep the session first-party in the local capture app and on the hosted site.
export default defineConfig({
  server: {
    proxy: {
      "/api": { target: "https://bevan-coach.vercel.app", changeOrigin: true },
    },
  },
});
