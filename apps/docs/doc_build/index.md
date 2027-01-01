> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# SniperKit

弹簧滚动交互套件

> 弹簧物理驱动的滚动容器 · 卡片交错滞后 · 边缘媒体缩放 —— 框架无关核心 + React 绑定

[快速上手](/guide/getting-started) | [组件文档](/components/spring-scroll/)

## Features

- **框架无关**: 弹簧物理、滚动调度、交错滞后算法全部在 sniperkit-core（纯 TypeScript），React 只是薄薄一层绑定，未来可加 Vue / Solid 绑定。
- **性能优先**: 所有动画直接写 DOM transform，不触发 React 重渲染；半隐式欧拉 + 固定子步长积分，高刚度下依然数值稳定。
- **可主题化**: 样式经 CSS Modules 哈希隔离，设计 token 走 CSS Variables，覆盖变量即可换肤、适配暗色模式。
