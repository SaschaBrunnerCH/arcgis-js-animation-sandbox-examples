import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// Map components load their translations at runtime. Serve the few widgets this example
// uses from the build instead of the CDN, next to the @arcgis/core assets.
const widgets = ["zoom", "home", "compass"];
const source = resolve("node_modules/@arcgis/map-components/dist/cdn/assets");
const prefix = "/map-components/assets/";

function mapComponentAssets(): Plugin {
  return {
    name: "map-component-assets",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0] ?? "";
        if (!path.startsWith(prefix)) return next();
        const relative = normalize(decodeURIComponent(path.slice(prefix.length)));
        const file = join(source, relative);
        if (!widgets.includes(relative.split(/[\\/]/u)[0]) || !file.startsWith(source) || !existsSync(file) || !statSync(file).isFile()) return next();
        response.setHeader("Content-Type", "application/json");
        createReadStream(file).pipe(response);
      });
    },
    writeBundle(options) {
      for (const widget of widgets) {
        cpSync(join(source, widget), join(options.dir ?? "dist", prefix, widget), { recursive: true });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  base: "./",
  publicDir: "node_modules/@arcgis/core/assets",
  plugins: [mapComponentAssets()],
  build: {
    outDir: "dist",
    reportCompressedSize: false,
  },
});
