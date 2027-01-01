import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts"],
    format: ["esm", "cjs"],
    dts: true,
    // "type": "module" 包：输出 .js/.d.ts + .cjs/.d.cts
    fixedExtension: false,
    sourcemap: true,
    unbundle: true,
  },
});
