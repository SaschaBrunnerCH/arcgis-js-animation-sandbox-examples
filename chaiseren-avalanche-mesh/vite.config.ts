import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: "node_modules/@arcgis/core/assets",
  build: {
    outDir: "dist",
    reportCompressedSize: false,
  },
});
