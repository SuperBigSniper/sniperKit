# SniperKit ⚡

弹簧滚动交互套件。弹簧物理驱动的滚动容器 + 卡片交错滞后 + 边缘媒体缩放。

**框架无关**：核心引擎是纯 TypeScript 包，React 只是绑定层（当前唯一实现），未来可加 Vue / Solid 等。

## 包

| 包                                   | 说明                                                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| [`sniperkit-core`](packages/core/)   | 纯 TS 框架无关引擎：弹簧物理、rAF 调度、交错滞后、媒体缩放状态机                                               |
| [`sniperkit-react`](packages/react/) | React 绑定：`<SpringScroll>` `<SpringScrollVirtual>` `<SpringItem>` `<SpringMedia>`，peer `react ^18 \|\| ^19` |
| `@sniperkit/docs`                    | Rspress 文档站（开发调试环境，demo 页内可实时交互）                                                            |

## 工具链

单一工具链 [Vite+](https://viteplus.dev) 1.12（MIT）：`vp dev` / `vp pack`（库构建，tsdown）/ `vp check`（Oxfmt + Oxlint + 类型）/ `vp test`（Vitest 5）。

## 本地开发

Node 24（仓库 `.nvmrc` 固定 `v24.22.1`）：

```bash
export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"

pnpm install
pnpm dev        # 先构建库再启动文档站 + 可交互 demo（http://localhost:3000）
pnpm test       # Vitest 冒烟测试
pnpm check      # 格式 + lint + 类型
pnpm build      # 构建库产物（ESM + CJS + d.ts）
```

## 发布

```bash
pnpm build      # 先构建
cd packages/core && pnpm publish
cd packages/react && pnpm publish
```

## 结构

```
packages/core/src/
  options.ts               配置类型 + 默认值 + 临界阻尼解析
  create-spring-scroll.ts  引擎闭包：物理积分 / 事件 / 卡片状态机 / DOM 写回
packages/react/src/
  SpringScroll.tsx         视口组件（forwardRef，fade 遮罩，配置透传）
  SpringScrollVirtual.tsx  虚拟列表（TanStack Virtual 管窗口化 / 动态测量，自动包 SpringItem）
  SpringItem.tsx           卡片容器（data-spring-item）
  SpringMedia.tsx          媒体裁切框（data-spring-media-inner）
  SpringScroll.module.css  CSS Modules 类名 + :root design tokens
apps/docs/                 Rspress 2.2 文档站
```

## 样式

- 类名经 CSS Modules 哈希隔离，用户需引一次 `sniperkit-react/styles.css`
- 主题 token 走 CSS Variables：`--snk-viewport-bg` / `--snk-focus-ring-color` / `--snk-media-radius` / `--snk-media-bg`，覆盖即换肤

## License

MIT
