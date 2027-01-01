> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# SpringItem

列表里参与「交错滞后」的卡片容器。本身不包任何样式，只负责把任意卡片元素接入
SpringScroll：渲染成任意标签（默认 `div`）并带上 `data-spring-item`，
滚动时 SpringScroll 直接驱动它的 `transform`，不触发 React 重渲染。

内部需要局部放大的图片 / 插画再套一层 `SpringMedia` 即可，
卡片框架保持不动，只有媒体层会被缩放。

## 示例

`as` 渲染成任意标签，其余 props 透传给该元素：

```tsx preview
import { SpringScroll, SpringItem } from "sniperkit-react";
import "sniperkit-react/styles.css";

export default function Demo() {
  return (
    <SpringScroll height={300} stagger lag={180}>
      <div style={{ padding: "0 20px 8px" }}>
        <SpringItem
          as="article"
          style={{
            padding: 16,
            marginBottom: 12,
            borderRadius: 12,
            background: "rgba(120,120,128,0.12)",
          }}
        >
          <h3 style={{ margin: 0 }}>as="article" 的卡片</h3>
          <p style={{ margin: "4px 0 0", opacity: 0.6 }}>滚动时参与交错滞后</p>
        </SpringItem>
        <SpringItem
          as="li"
          style={{
            padding: 16,
            marginBottom: 12,
            borderRadius: 12,
            background: "rgba(120,120,128,0.12)",
            listStyle: "none",
          }}
        >
          <h3 style={{ margin: 0 }}>as="li" 的卡片</h3>
          <p style={{ margin: "4px 0 0", opacity: 0.6 }}>滞后时间更长（lag=180）</p>
        </SpringItem>
        <p style={{ margin: "16px 8px", opacity: 0.6, fontSize: 13 }}>
          夹在卡片之间的普通内容块（比如这段文字）也会一起参与交错， 否则整条交错会在中间断掉。
        </p>
        <SpringItem
          as="section"
          style={{ padding: 16, borderRadius: 12, background: "rgba(120,120,128,0.12)" }}
        >
          <h3 style={{ margin: 0 }}>as="section" 的卡片</h3>
        </SpringItem>
      </div>
    </SpringScroll>
  );
}
```

## 不用包装组件

直接给任意元素加 `data-spring-item` 属性效果完全一致：

```tsx
<div data-spring-item className="my-card">
  ...
</div>
```

## Props

```ts
export type SpringItemProps<T extends ElementType = "div"> = {
  /** 渲染成任意元素/组件，默认 div */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, "as">;
```
