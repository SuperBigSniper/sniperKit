import { CSSProperties, HTMLAttributes, ReactNode } from "react";
import styles from "./SpringScroll.module.css";

export interface SpringMediaProps extends HTMLAttributes<HTMLDivElement> {
  /** 缩放内容层（内层）的类名 */
  innerClassName?: string;
  /** 缩放内容层（内层）的样式 */
  innerStyle?: CSSProperties;
  children?: ReactNode;
}

/**
 * 卡片里的媒体裁切框（图片 / 插画 / 视频都行）。
 *
 * - 外层：保持尺寸和圆角不动，负责裁切（overflow: hidden，圆角走 --snk-media-radius token）
 * - 内层：真正被缩放的内容层，由 SpringScroll 在卡片滑向顶部 / 底部边缘时随滚动速度放大、停手回落
 *
 * 用法：
 * ```tsx
 * <SpringMedia className="h-48 rounded-2xl bg-slate-100">
 *   <img src={cover} className="h-full w-full object-cover" />
 * </SpringMedia>
 * ```
 */
export function SpringMedia({
  children,
  className,
  style,
  innerClassName,
  innerStyle,
  ...rest
}: SpringMediaProps) {
  return (
    <div
      data-spring-media=""
      className={[styles.media, className].filter(Boolean).join(" ")}
      style={style}
      {...rest}
    >
      <div
        data-spring-media-inner=""
        className={[styles.mediaInner, innerClassName].filter(Boolean).join(" ")}
        style={innerStyle}
      >
        {children}
      </div>
    </div>
  );
}
