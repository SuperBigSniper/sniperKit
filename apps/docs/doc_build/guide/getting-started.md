> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# 快速上手

## 安装

```bash
pnpm add sniperkit-react
# sniperkit-core 会作为依赖自动装上
```

React 18 和 19 都支持。

## 引入样式

组件类名经 CSS Modules 隔离，样式需要手动引入一次（入口任意，推荐应用根组件）：

```tsx
import "sniperkit-react/styles.css";
```

## 基础用法

把列表放进 `SpringScroll`，卡片用 `SpringItem` 包裹，卡片里的媒体用 `SpringMedia` 包裹，
开箱即得：弹簧跟手滚动 + 卡片交错滞后 + 边缘媒体缩放。

```tsx preview
import { SpringScroll, SpringItem, SpringMedia } from "sniperkit-react";
import "sniperkit-react/styles.css";

const ITEMS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  title: `卡片 ${i + 1}`,
  hue: (i * 47) % 360,
}));

const cardStyle: React.CSSProperties = {
  display: "flex",
  gap: 16,
  alignItems: "center",
  padding: 16,
  marginBottom: 16,
  borderRadius: 16,
  background: "rgba(120, 120, 128, 0.12)",
};

export default function Demo() {
  return (
    <SpringScroll height={420} fadeTop={110} fadeBottom={84} zoomScale={1.4} zoomBottom={130}>
      <div style={{ padding: "0 20px 8px" }}>
        {ITEMS.map((it) => (
          <SpringItem key={it.id} as="article" style={cardStyle}>
            <SpringMedia style={{ width: 96, height: 72, borderRadius: 12, flexShrink: 0 }}>
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background: `linear-gradient(135deg, hsl(${it.hue} 70% 62%), hsl(${(it.hue + 60) % 360} 70% 45%))`,
                }}
              />
            </SpringMedia>
            <div>
              <h3 style={{ margin: 0 }}>{it.title}</h3>
              <p style={{ margin: "4px 0 0", opacity: 0.6, fontSize: 13 }}>
                用滚轮或直接拖拽试试 —— 注意卡片间的交错滞后和边缘放大
              </p>
            </div>
          </SpringItem>
        ))}
      </div>
    </SpringScroll>
  );
}
```

## 弹簧参数

滚动手感由三个物理量决定，类比真实弹簧：

| 参数 | 默认 | 说明 |
| - | - | - |
| `stiffness` | 260 | 刚度，越大越跟手 |
| `damping` | 临界阻尼 ×1.05 | 阻尼，默认值下运动只逼近目标不回弹；显式传更小的值才会出现过冲回弹 |
| `mass` | 1 | 质量，越大越沉、惯性越强 |

```tsx preview
import { SpringScroll, SpringItem } from "sniperkit-react";
import "sniperkit-react/styles.css";

export default function Demo() {
  return (
    <SpringScroll height={320} stiffness={120} mass={1.6} damping={9} bounce edgeResistance={0.4}>
      <div style={{ padding: "0 20px 8px" }}>
        {Array.from({ length: 4 }, (_, i) => (
          <SpringItem
            key={i}
            style={{
              height: 220,
              marginBottom: 16,
              borderRadius: 16,
              background: "linear-gradient(160deg, #6366f1, #a855f7)",
              color: "#fff",
              display: "flex",
              alignItems: "flex-end",
              padding: 20,
              fontWeight: 600,
            }}
          >
            低刚度 + 欠阻尼 + bounce：拖到底部松手感受回弹
          </SpringItem>
        ))}
      </div>
    </SpringScroll>
  );
}
```

## 编程式滚动

通过 ref 可以程序化控制：

```tsx
const ref = useRef<SpringScrollRef>(null);

ref.current?.scrollTo(-800); // 平滑滚到 800px 处
ref.current?.scrollTo(0, true); // 跳回顶部（无动画）
ref.current?.scrollBy(-300); // 向下滚 300px
ref.current?.getOffset(); // 当前位移（负数，0 表示顶部）
ref.current?.getMaxOffset(); // 最大可滚动距离
```
