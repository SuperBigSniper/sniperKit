import { defineConfig } from "vite-plus";

export default defineConfig({
  // monorepo 库构建：vp pack 会遍历 packages/*，各包自己的 vite.config.ts
  // 里的 pack 块会合并覆盖这里的配置
  pack: {
    workspace: ["packages/*"],
  },
  fmt: {
    ignorePatterns: ["**/doc_build/**", "**/.rspress/**"],
  },
  lint: {
    ignorePatterns: ["**/doc_build/**", "**/.rspress/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  test: {
    environment: "jsdom",
    include: ["packages/*/src/**/*.test.{ts,tsx}"],
  },
});
