> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# SpringMedia

卡片里的媒体裁切框（图片 / 插画 / 视频都行）。

- **外层**：保持尺寸和圆角不动，负责裁切（`overflow: hidden`，圆角走 `--snk-media-radius` token）
- **内层**：真正被缩放的内容层，由 SpringScroll 在卡片滑向顶部 / 底部边缘时随滚动速度放大、停手回落

一张卡片里可以放多个 SpringMedia，它们会一起缩放。

## 示例

媒体层默认居中锚定（`zoomAnchor={0.5}`），放大时内容从中心向四周扩、被卡片四边裁掉：

```tsx preview
import { SpringScroll, SpringItem, SpringMedia } from "sniperkit-react";
import "sniperkit-react/styles.css";

const ITEMS = Array.from({ length: 6 }, (_, i) => ({
  id: i,
  hue: 100 + i * 40,
}));

export default function Demo() {
  return (
    <SpringScroll height={380} zoomScale={1.6} zoomBottom={150} zoomRange={220}>
      <div style={{ padding: "0 20px 8px" }}>
        {ITEMS.map((it) => (
          <SpringItem
            key={it.id}
            style={{
              marginBottom: 16,
              borderRadius: 20,
              overflow: "hidden",
              background: "rgba(120,120,128,0.12)",
            }}
          >
            {/* 一张卡片放两个媒体层，滚动时一起缩放 */}
            <SpringMedia style={{ height: 140 }}>
              <div
                style={{
                  height: "100%",
                  background: `linear-gradient(135deg, hsl(${it.hue} 75% 60%), hsl(${it.hue + 50} 75% 42%))`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fff",
                  fontSize: 28,
                  fontWeight: 800,
                }}
              >
                媒体 A
              </div>
            </SpringMedia>
            <div style={{ padding: "12px 16px", fontWeight: 600 }}>文字层不缩放</div>
            <SpringMedia style={{ height: 100 }}>
              <div
                style={{
                  height: "100%",
                  background: `linear-gradient(315deg, hsl(${it.hue + 80} 70% 55%), hsl(${it.hue + 120} 70% 38%))`,
                }}
              />
            </SpringMedia>
          </SpringItem>
        ))}
      </div>
    </SpringScroll>
  );
}
```

## Props

```ts
export interface SpringMediaProps extends HTMLAttributes<HTMLDivElement> {
  /** 缩放内容层（内层）的类名 */
  innerClassName?: string;
  /** 缩放内容层（内层）的样式 */
  innerStyle?: CSSProperties;
  children?: ReactNode;
}
```

## 不用包装组件

直接给缩放层加 `data-spring-media-inner` 属性即可：

```tsx
<div data-spring-media-inner className="my-cover">
  ...
</div>
```
