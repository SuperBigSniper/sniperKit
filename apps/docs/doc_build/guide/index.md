> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# 介绍

**SniperKit** 是一套弹簧滚动交互套件，包含三个能力：

- **弹簧滚动**：滚轮 / 拖拽 / 键盘输入都汇入一根弹簧，位移跟手、到边界停住（可选橡皮筋回弹）
- **卡片交错滞后**：沿运动方向前端的卡片先动、后方依次滞后，滚动时卡片间距被拉开，像有东西在前方拽着列表走
- **边缘媒体缩放**：卡片滑向上下边缘时内部媒体随滚动速度放大，停手后弹簧回落

## 架构

```
sniperkit-core   纯 TypeScript：弹簧物理 / rAF 调度 / 交错滞后 / 缩放状态机
                 不含任何框架代码，直接操作 DOM
sniperkit-react  React 绑定：<SpringScroll> <SpringItem> <SpringMedia>
                 React 19 编写，peerDependencies 兼容 ^18 || ^19
```

核心逻辑与框架解耦，未来可以加 Vue / Solid 等绑定层，零改动复用 core。

## 特性

- 所有动画直接写 DOM transform，**不触发 React 重渲染**
- 半隐式欧拉 + 固定子步长积分，高刚度、掉帧场景下数值稳定
- 每个设计细节都是可调参数：刚度、阻尼、质量、滞后时间、缩放锚点……
- CSS Modules 类名隔离 + CSS Variables token，覆盖变量即可换肤

## 许可

MIT
