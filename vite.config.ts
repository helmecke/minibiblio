import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  // The CSP has no font-src for data: URLs, so fonts stay files.
  build: { assetsInlineLimit: file => /\.woff2?$/.test(file) ? false : undefined },
  server: { watch: { ignored: ["**/release/**", "**/dist-electron/**"] } }
});
