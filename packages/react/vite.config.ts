import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts"],
    format: ["esm", "cjs"],
    dts: true,
    fixedExtension: false,
    sourcemap: true,
    unbundle: true,
    // react / react-dom 是 peerDependencies，默认外置；sniperkit-core 是
    // dependencies 也保持外置，让用户侧去重
    deps: {
      neverBundle: true,
    },
  },
});
