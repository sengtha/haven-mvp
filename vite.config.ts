import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";

const abs = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Haven — zero-knowledge health records PWA
export default defineConfig({
  // libsodium-wrappers' ESM build has a broken relative import; point the
  // bundler at its CommonJS build instead (works in both dev and prod).
  resolve: {
    alias: {
      "libsodium-wrappers": abs(
        "./node_modules/libsodium-wrappers/dist/modules/libsodium-wrappers.js"
      ),
      libsodium: abs("./node_modules/libsodium/dist/modules/libsodium.js"),
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "pwa-192x192.png", "pwa-512x512.png"],
      manifest: {
        name: "Haven — Health Records",
        short_name: "Haven",
        description: "Private, encrypted health records you control.",
        theme_color: "#0f6e56",
        background_color: "#f7f5ef",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // App shell is cached for offline; encrypted data still syncs online.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallbackDenylist: [/^\/auth/],
      },
    }),
  ],
});
