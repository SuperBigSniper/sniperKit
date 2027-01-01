import { forwardRef, ReactNode, useEffect, useImperativeHandle, useRef } from "react";
import { useVirtualizer, type Virtualizer } from "@tanstack/react-virtual";
import {
  createSpringScroll,
  type SpringScrollInstance,
  type SpringScrollOptions,
} from "sniperkit-core";
import { SpringItem } from "./SpringItem";
import styles from "./SpringScroll.module.css";
import type { SpringScrollProps, SpringScrollRef } from "./SpringScroll";

export interface SpringScrollVirtualProps extends Omit<
  SpringScrollProps,
  "children" | "measureItem"
> {
  /** 虚拟列表总条数 */
  count: number;
  /** 每条内容的估算高度 px；动态测量场景建议给偏大估值，减少落位跳动 */
  estimateSize: (index: number) => number;
  /** 视口外额外渲染的条数，默认 3 */
  overscan?: number;
  /** 列表项稳定 key（默认用 index） */
  getItemKey?: (index: number) => string | number;
  /** 相邻虚拟行之间的间距 px，默认 0；行间距请用它而不是 margin，
   * 动态测量按 border box 计，margin 不参与行定位 */
  gap?: number;
  /** 渲染第 index 条的内容；卡片请用 SpringItem 包裹以参与交错 */
  children: (index: number) => ReactNode;
}

export interface SpringScrollVirtualRef extends SpringScrollRef {
  /** 滚动到指定条目（默认走弹簧动画） */
  scrollToIndex: (index: number, align?: "start" | "center" | "end" | "auto") => void;
  /** 底层 virtualizer 实例（进阶用法） */
  getVirtualizer: () => Virtualizer<HTMLDivElement, HTMLElement> | null;
}

/**
 * 带弹簧阻尼的虚拟滚动容器：TanStack Virtual 管窗口化和动态测量，
 * sniperkit 引擎管弹簧手感、交错滞后与媒体缩放。
 *
 * 与 SpringScroll 的区别：
 * - 只渲染视口内（含 overscan）的卡片，超长列表也不会把 DOM 堆满
 * - 卡片位置由 virtualizer 的 translateY 提供，引擎通过内部测量源读取，
 *   `offsetTop` 链在虚拟化下失效，所以这里不暴露 measureItem
 * - 滚动帧由 virtualizer 直接改写行 transform（directDomUpdates），
 *   只有可见范围变化才会触发 React 重渲染
 *
 * ```tsx
 * <SpringScrollVirtual count={list.length} estimateSize={() => 220} height={600}>
 *   {(index) => (
 *     <article className="card">
 *       <SpringMedia><img src={list[index].cover} className="cover" /></SpringMedia>
 *       <h3>{list[index].title}</h3>
 *     </article>
 *   )}
 * </SpringScrollVirtual>
 * ```
 *
 * 注意：行包装层（absolute + translateY）由组件内部渲染，
 * 交错位移写在 SpringItem 上，两者是独立的 transform 层，不要合并。
 */
export const SpringScrollVirtual = forwardRef<SpringScrollVirtualRef, SpringScrollVirtualProps>(
  function SpringScrollVirtual(props, ref) {
    const {
      children: renderRow,
      className,
      style,
      height = "100%",
      fadeTop = 0,
      fadeBottom = 0,
      count,
      estimateSize,
      overscan = 3,
      getItemKey,
      gap = 0,
      onScroll: onScrollProp,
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
      ...rest
    } = props;

    const viewportRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<SpringScrollInstance | null>(null);
    const virtualizerRef = useRef<Virtualizer<HTMLDivElement, HTMLElement> | null>(null);
    /** virtualizer 的偏移监听器，由引擎 onScroll 每帧喂数据 */
    const notifyVirtualizerRef = useRef<((offset: number) => void) | null>(null);
    const onScrollRef = useRef(onScrollProp);
    onScrollRef.current = onScrollProp;

    const virtualizer = useVirtualizer<HTMLDivElement, HTMLElement>({
      count,
      estimateSize,
      overscan,
      getItemKey,
      gap,
      getScrollElement: () => viewportRef.current,
      // 非原生滚动：偏移由弹簧引擎驱动，引擎位移为负（0 在顶部），这里取反
      observeElementOffset: (_instance, cb) => {
        notifyVirtualizerRef.current = cb;
        const engine = engineRef.current;
        if (engine) cb(-engine.getOffset());
        return () => {
          notifyVirtualizerRef.current = null;
        };
      },
      // virtualizer 需要滚动时（scrollToIndex / 尺寸修正）转调弹簧引擎；
      // 尺寸修正要立即落位，避免内容和弹簧互相追赶
      scrollToFn: (offset, { behavior, adjustments }) => {
        const engine = engineRef.current;
        if (!engine) return;
        engine.scrollTo(-offset, behavior === "auto" && adjustments != null);
      },
      // 滚动帧直接写 DOM、跳过 React 重渲染；React 19 下同时关闭 flushSync
      directDomUpdates: true,
      useFlushSync: false,
    });
    virtualizerRef.current = virtualizer;

    // 引擎回调通过 ref 间接读取最新 props，闭包保持稳定：
    // inline 回调如果直接进 options，身份每帧都变，配置更新判断会永远命中
    const stableOnScroll = useRef((offset: number, maxOffset: number) => {
      onScrollRef.current?.(offset, maxOffset);
      notifyVirtualizerRef.current?.(-offset);
    }).current;

    // 引擎的外部测量源：行包装层带 data-index，从 virtualizer 取真实位置。
    // 虚拟化下卡片由 transform 定位，offsetTop 链测出的不是视觉位置
    const stableMeasureItem = useRef((el: HTMLElement) => {
      const row = el.closest("[data-index]");
      if (!(row instanceof HTMLElement)) return null;
      const index = Number(row.dataset.index);
      if (!Number.isInteger(index)) return null;
      const item = virtualizerRef.current?.getVirtualItems().find((v) => v.index === index);
      return item ? { top: item.start, height: item.size } : null;
    }).current;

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
      onScroll: stableOnScroll,
      measureItem: stableMeasureItem,
    };
    const optionsRef = useRef(engineOptions);
    optionsRef.current = engineOptions;
    const prevOptionsRef = useRef<SpringScrollOptions | null>(null);

    useEffect(() => {
      const vp = viewportRef.current;
      const content = contentRef.current;
      if (!vp || !content) return;
      const instance = createSpringScroll(vp, content, optionsRef.current);
      engineRef.current = instance;
      // 引擎创建晚于 virtualizer 挂载，补发一次初始偏移
      notifyVirtualizerRef.current?.(-instance.getOffset());
      return () => {
        instance.destroy();
        engineRef.current = null;
      };
    }, []);

    // 配置变化时原地合并进引擎（浅比较，没变就不动；回调闭包稳定所以不会误判）
    useEffect(() => {
      const instance = engineRef.current;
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

    // 虚拟行增删 / 测量变化后，让引擎重新收集卡片。
    // 只在可见范围或总高度变化时执行，滚动帧（directDomUpdates 直写 DOM）不会走到这里
    const lastRangeRef = useRef("");
    useEffect(() => {
      const items = virtualizer.getVirtualItems();
      const sig = `${items.length}:${items[0]?.index ?? ""}:${
        items[items.length - 1]?.index ?? ""
      }:${virtualizer.getTotalSize()}`;
      if (sig === lastRangeRef.current) return;
      lastRangeRef.current = sig;
      engineRef.current?.refreshItems();
    });

    useImperativeHandle(
      ref,
      () => ({
        scrollTo(offset, immediate = false) {
          engineRef.current?.scrollTo(offset, immediate);
        },
        scrollBy(delta) {
          engineRef.current?.scrollBy(delta);
        },
        getOffset() {
          return engineRef.current?.getOffset() ?? 0;
        },
        getMaxOffset() {
          return engineRef.current?.getMaxOffset() ?? 0;
        },
        scrollToIndex(index, align) {
          virtualizerRef.current?.scrollToIndex(index, { align });
        },
        getVirtualizer() {
          return virtualizerRef.current;
        },
      }),
      [],
    );

    const resolvedHeight = typeof height === "number" ? `${height}px` : height;

    // 上下边缘渐隐：与 SpringScroll 相同的一条双色标线性渐变遮罩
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
          {/* 占位层撑起总高度，virtualizer 在此直写 height；行绝对定位 */}
          <div ref={virtualizer.containerRef} className={styles.sizer}>
            {virtualizer.getVirtualItems().map((vi) => (
              <div
                key={vi.key}
                data-index={vi.index}
                ref={(el) => {
                  virtualizer.measureElement(el);
                }}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  // directDomUpdates 模式下滚动帧由 virtualizer 改写这层 transform
                  transform: `translate3d(0, ${vi.start}px, 0)`,
                }}
              >
                <SpringItem>{renderRow(vi.index)}</SpringItem>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  },
);
