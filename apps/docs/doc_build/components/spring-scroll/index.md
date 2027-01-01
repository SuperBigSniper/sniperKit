> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# SpringScroll

带弹簧阻尼的通用滚动容器。滚轮、拖拽、键盘输入全部汇入一根弹簧；
配合 `SpringItem` / `SpringMedia` 获得卡片交错滞后与边缘媒体缩放。

## 基础示例

滚轮 / 拖拽滚动，卡片交错滞后，媒体滑向底部边缘时放大（`zoomBottom`），
顶部与底部有渐隐遮罩（`fadeTop` / `fadeBottom`）。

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
                注意卡片间交错滞后与底部媒体放大
              </p>
            </div>
          </SpringItem>
        ))}
      </div>
    </SpringScroll>
  );
}
```

## 顶部边缘缩放（固定头部场景）

`zoomOffset` 设为头部高度时，卡片从头部下方滑出开始放大：

```tsx preview
import { SpringScroll, SpringItem, SpringMedia } from "sniperkit-react";
import "sniperkit-react/styles.css";

const ITEMS = Array.from({ length: 8 }, (_, i) => ({
  id: i,
  hue: 190 + i * 14,
}));

export default function Demo() {
  return (
    <div style={{ position: "relative", height: 420 }}>
      <SpringScroll height="100%" zoomOffset={72} zoomScale={1.5} zoomRange={200}>
        <div style={{ padding: "88px 20px 8px" }}>
          {ITEMS.map((it) => (
            <SpringItem
              key={it.id}
              style={{ height: 150, marginBottom: 16, borderRadius: 16, overflow: "hidden" }}
            >
              <SpringMedia style={{ height: "100%" }}>
                <div
                  style={{
                    height: "100%",
                    background: `linear-gradient(120deg, hsl(${it.hue} 65% 55%), hsl(${it.hue + 40} 65% 38%))`,
                  }}
                />
              </SpringMedia>
            </SpringItem>
          ))}
        </div>
      </SpringScroll>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 72,
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
          background: "rgba(255,255,255,0.85)",
          backdropFilter: "blur(8px)",
          fontWeight: 700,
        }}
      >
        固定头部（zoomOffset = 72）
      </div>
    </div>
  );
}
```

## Props

除下列专有项外，其余全部是引擎物理 / 行为配置，见下方配置表。

| Prop | 类型 | 默认 | 说明 |
| - | - | - | - |
| `height` | `number \| string` | `'100%'` | 容器高度，数字按 px |
| `fadeTop` | `number` | `0` | 顶部渐隐遮罩高度 px，0 关闭 |
| `fadeBottom` | `number` | `0` | 底部渐隐遮罩高度 px，0 关闭 |
| `className` / `style` | — | — | 附加到视口元素 |

### 物理 / 行为

| Prop | 默认 | 说明 |
| - | - | - |
| `stiffness` | `260` | 弹簧刚度，越大越跟手 |
| `damping` | 临界阻尼 ×1.05 | 阻尼；显式传小于临界值才会过冲回弹 |
| `mass` | `1` | 质量，越大越沉 |
| `wheelSpeed` | `1` | 滚轮速度倍率 |
| `inertia` | `0.16` | 松手后惯性滑行时长（秒） |
| `drag` | `true` | 允许触摸 / 鼠标拖拽 |
| `bounce` | `false` | 边界越界回弹；关闭时到边缘直接停住 |
| `edgeResistance` | `0.35` | 越界阻力 0\~1，仅 bounce 开启时生效 |

### 交错滞后

| Prop | 默认 | 说明 |
| - | - | - |
| `stagger` | `true` | 开启卡片交错拖拽感 |
| `lag` | `140` | 尾端卡片相对前端的最大延迟（毫秒） |
| `minGap` | `3` | 相邻卡片至少保留的间距 px |
| `itemSelector` | `'[data-spring-item]'` | 卡片匹配选择器 |

### 媒体缩放

| Prop | 默认 | 说明 |
| - | - | - |
| `zoomScale` | `1.32` | 边缘缩放倍数上限，传 1 关闭 |
| `zoomRange` | `170` | 满 0 到满额缩放所需位移 px |
| `zoomOffset` | `0` | 顶部缩放起始线距容器顶部距离（固定头部场景设为头部高度） |
| `zoomBottom` | `0` | 底部缩放区高度 px，0 关闭 |
| `zoomMotion` | `0` | 整体滚动缩放强度，0 关闭 |
| `zoomAnchor` | `0.5` | 缩放锚点（0\~1，按媒体高度） |
| `zoomStiffness` | `170` | 缩放弹簧刚度 |
| `zoomDamping` | 临界阻尼 ×1.02 | 缩放弹簧阻尼 |
| `mediaSelector` | `'[data-spring-media-inner]'` | 媒体层匹配选择器 |

### 回调

| Prop | 说明 |
| - | - |
| `onScroll(offset, maxOffset)` | 位移变化回调，offset 为负数，0 表示顶部 |

## Ref

```ts
interface SpringScrollRef {
  scrollTo: (offset: number, immediate?: boolean) => void;
  scrollBy: (delta: number) => void;
  getOffset: () => number;
  getMaxOffset: () => number;
}
```
