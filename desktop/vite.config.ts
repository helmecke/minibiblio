import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  server: { watch: { ignored: ["**/release/**", "**/dist-electron/**"] } }
});
