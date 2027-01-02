import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { HTMLAttributes } from "react";
import {
  createSpringScroll,
  type SpringScrollInstance,
  type SpringScrollOptions,
} from "sniperkit-core";
import styles from "./SpringScroll.module.css";

export interface SpringScrollProps
  extends
    SpringScrollOptions,
    // 引擎的 onScroll(offset, maxOffset) 与 DOM 的 onScroll(event) 签名冲突，这里只保留引擎回调
    Omit<HTMLAttributes<HTMLDivElement>, "onScroll"> {
  /** 容器高度，默认 100%；数字按 px 处理 */
  height?: number | string;
  /** 顶部渐隐遮罩高度 px，内容滑到该区域会柔和淡出；0 关闭，默认 0 */
  fadeTop?: number;
  /** 底部渐隐遮罩高度 px；0 关闭，默认 0 */
  fadeBottom?: number;
}

export interface SpringScrollRef {
  scrollTo: (offset: number, immediate?: boolean) => void;
  scrollBy: (delta: number) => void;
  getOffset: () => number;
  getMaxOffset: () => number;
}

/**
 * 带弹簧阻尼的通用滚动容器。
 *
 * 普通内容直接放进即可（照常跟手滚动，到边界停住不回弹）；
 * 想让卡片参与「交错滞后」和「媒体边缘缩放」，用 SpringItem 包卡片、用 SpringMedia 包媒体区：
 *
 * ```tsx
 * <SpringScroll height={600} zoomOffset={headerHeight} fadeTop={140} fadeBottom={84}>
 *   {list.map((it) => (
 *     <SpringItem key={it.id} as="article">
 *       <SpringMedia>
 *         <img src={it.cover} className="cover" />
 *       </SpringMedia>
 *       <h3>{it.title}</h3>
 *     </SpringItem>
 *   ))}
 * </SpringScroll>
 * ```
 *
 * 所有动画都直接写 DOM transform，不触发 React 重渲染。
 */
export const SpringScroll = forwardRef<SpringScrollRef, SpringScrollProps>(
  function SpringScroll(props, ref) {
    const {
      children,
      className,
      style,
      height = "100%",
      fadeTop = 0,
      fadeBottom = 0,
      // 以下是引擎配置
      stiffness,
      damping,
      mass,
      wheelSpeed,
      inertia,
      edgeResistance,
      drag = true,
      bounce,
      stagger = true,
      lag,
      minGap,
      itemSelector,
      zoomScale,
      zoomRange,
      zoomOffset,
      zoomBottom,
      zoomMotion,
      zoomAnchor,
      zoomStiffness,
      zoomDamping,
      mediaSelector,
      measureItem,
      onScroll,
      ...rest
    } = props;

    const viewportRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const instanceRef = useRef<SpringScrollInstance | null>(null);

    // 引擎配置只收集真正会传给 core 的字段
    const engineOptions: SpringScrollOptions = {
      stiffness,
      damping,
      mass,
      wheelSpeed,
      inertia,
      edgeResistance,
      drag,
      bounce,
      stagger,
      lag,
      minGap,
      itemSelector,
      zoomScale,
      zoomRange,
      zoomOffset,
      zoomBottom,
      zoomMotion,
      zoomAnchor,
      zoomStiffness,
      zoomDamping,
      mediaSelector,
      measureItem,
      onScroll,
    };
    const optionsRef = useRef(engineOptions);
    optionsRef.current = engineOptions;
    // 上一轮渲染的配置，供 update effect 做浅比较
    //（不能复用 optionsRef：它在本次渲染里已被覆盖成新对象，比较恒等）
    const prevOptionsRef = useRef<SpringScrollOptions | null>(null);

    useEffect(() => {
      const vp = viewportRef.current;
      const content = contentRef.current;
      if (!vp || !content) return;

      const instance = createSpringScroll(vp, content, optionsRef.current);
      instanceRef.current = instance;
      return () => {
        instance.destroy();
        instanceRef.current = null;
      };
    }, []);

    // 配置变化时原地合并进引擎（浅比较，没变就不动）
    useEffect(() => {
      const instance = instanceRef.current;
      if (!instance) return;
      const prev = prevOptionsRef.current;
      prevOptionsRef.current = engineOptions;
      if (!prev) return;
      const keys = Object.keys(engineOptions) as (keyof SpringScrollOptions)[];
      const changed = keys.some(
        (k) =>
          (prev as Record<string, unknown>)[k] !== (engineOptions as Record<string, unknown>)[k],
      );
      if (changed) instance.update(engineOptions);
    });

    useImperativeHandle(
      ref,
      () => ({
        scrollTo(offset, immediate = false) {
          instanceRef.current?.scrollTo(offset, immediate);
        },
        scrollBy(delta) {
          instanceRef.current?.scrollBy(delta);
        },
        getOffset() {
          return instanceRef.current?.getOffset() ?? 0;
        },
        getMaxOffset() {
          return instanceRef.current?.getMaxOffset() ?? 0;
        },
      }),
      [],
    );

    const resolvedHeight = typeof height === "number" ? `${height}px` : height;

    // 上下边缘渐隐：一条带多个色标的水平线性渐变遮罩即可同时处理顶部和底部。
    // 顶部前半段完全透明（藏在固定头部下面），后半段再柔和过渡到完全清晰。
    const hasFade = fadeTop > 0 || fadeBottom > 0;
    const maskImage = hasFade
      ? `linear-gradient(to bottom, ${
          fadeTop > 0
            ? `rgba(0,0,0,0) 0px, rgba(0,0,0,0) ${Math.round(fadeTop * 0.5)}px, #000 ${fadeTop}px, `
            : ""
        }#000 ${fadeBottom > 0 ? `calc(100% - ${fadeBottom}px), rgba(0,0,0,0) 100%` : "100%"})`
      : undefined;

    return (
      <div
        ref={viewportRef}
        className={[styles.viewport, className].filter(Boolean).join(" ")}
        tabIndex={0}
        {...rest}
        style={{
          height: resolvedHeight,
          touchAction: drag ? "pan-x" : undefined,
          WebkitMaskImage: maskImage,
          maskImage,
          ...style,
        }}
      >
        <div ref={contentRef} className={styles.content}>
          {children}
        </div>
      </div>
    );
  },
);
