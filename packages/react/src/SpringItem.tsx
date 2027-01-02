import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";

export type SpringItemProps<T extends ElementType = "div"> = {
  /** 渲染成任意元素/组件，默认 div；例如 as="button"、as="li"、as="article" */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

/**
 * 列表里参与「交错滞后」的卡片容器。
 *
 * 它本身不包任何样式，只负责把任意卡片元素接入 SpringScroll：
 * 渲染成任意标签（默认 div）并带上 `data-spring-item`，
 * 滚动时 SpringScroll 会直接驱动它的 `transform`（不触发 React 重渲染）。
 *
 * 内部需要局部放大的图片 / 插画再套一层 `SpringMedia` 即可，
 * 卡片框架保持不动，只有媒体层会被缩放。
 */
export function SpringItem<T extends ElementType = "div">({
  as,
  children,
  ...rest
}: SpringItemProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag data-spring-item="" {...rest}>
      {children}
    </Tag>
  );
}
