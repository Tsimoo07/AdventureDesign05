import { defineConfig, loadEnv } from "vite";
import foodMenu from "./api/food-menu.ts";
import transit from "./api/transit.ts";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

import { everytime } from "./server/everytime.ts";

export default defineConfig({
  server: { proxy: { "/api/exhibit": "http://127.0.0.1:4180" } },
  plugins: [
    react(),
    {
      name: "everytime-import",
      configureServer(server) {
        const key = loadEnv(server.config.mode, process.cwd(), "KAKAO_REST_API_KEY").KAKAO_REST_API_KEY;
        server.middlewares.use("/api/food-menu", (req, res) => { void foodMenu(req, res); });
        server.middlewares.use("/api/transit", (req,res) => { void transit(req,res,key); });
        server.middlewares.use(everytime);
      },
      configurePreviewServer(server) {
        const key = loadEnv(server.config.mode, process.cwd(), "KAKAO_REST_API_KEY").KAKAO_REST_API_KEY;
        server.middlewares.use("/api/food-menu", (req, res) => { void foodMenu(req, res); });
        server.middlewares.use("/api/transit", (req,res) => { void transit(req,res,key); });
        server.middlewares.use(everytime);
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/*.png", "fonts/*.woff2", "images/*.png"],
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/categories(?:\/|$)/],
      },
      manifest: {
        name: "밥길 · bapgil",
        short_name: "밥길",
        description: "충남대학교 식사 공간 혼잡도와 캠퍼스 생활 안내",
        theme_color: "#131313",
        background_color: "#131313",
        display: "standalone",
        //orientation: 'portrait', // 모바일 규격으로 보기
        start_url: "/",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-512-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ],
});
