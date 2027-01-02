import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import type { ReactNode } from "react";
import { useVirtualizer, type Virtualizer } from "@tanstack/react-virtual";
import {
  createSpringScroll,
  type SpringScrollInstance,
  type SpringScrollOptions,
} from "sniperkit-core";
import { SpringItem } from "./SpringItem";
import styles from "./SpringScroll.module.css";
import type { SpringScrollProps, SpringScrollRef } from "./SpringScroll";

/** SSR 下退回 useEffect，避免服务端渲染阶段触发 useLayoutEffect 警告 */
const useIsomorphicLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

/** 一次 onScroll 回调内合并重入通知的最大轮数，避免用户回调里反复改偏移时死循环 */
const MAX_SCROLL_PASSES = 4;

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
  /** 渲染第 index 条的内容；行包装层内部已自动包裹 SpringItem，无需（也不要）再包一层 */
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
    const notifyVirtualizerRef = useRef<((offset: number, isScrolling: boolean) => void) | null>(
      null,
    );
    const onScrollRef = useRef(onScrollProp);
    onScrollRef.current = onScrollProp;

    const virtualizer = useVirtualizer<HTMLDivElement, HTMLElement>({
      count,
      estimateSize,
      overscan,
      getItemKey,
      gap,
      getScrollElement: () => viewportRef.current,
      // 非原生滚动：偏移由弹簧引擎驱动，引擎位移为负（0 在顶部），这里取反。
      // isScrolling 必须传 false：virtualizer 在 isScrolling=true 时会用
      // scrollElement.scrollHeight/clientHeight 计算 max，而我们的 viewport 无原生滚动，
      // 该值恒为 0，会把所有正向偏移误判成越界（overscroll）。
      observeElementOffset: (_instance, cb) => {
        notifyVirtualizerRef.current = cb;
        const engine = engineRef.current;
        if (engine) cb(-engine.getOffset(), false);
        return () => {
          notifyVirtualizerRef.current = null;
        };
      },
      // virtualizer 需要滚动时（scrollToIndex / 尺寸修正）转调弹簧引擎。
      // 尺寸修正带 adjustments：必须用 shiftOffset 平移当前位移与目标而保留速度，
      // 若走 scrollTo(..., true) 会把惯性与卡片交错状态清零，表现为滚动中突然顿一下。
      // 同时把 virtualizer 的最新总高度交给引擎，避免 s.max 滞后于 DOM 一帧，
      // 导致向下滚动时滚轮目标被旧上限截断（向上滚动朝 0 走则不受影响）。
      scrollToFn: (offset, { behavior, adjustments }) => {
        const engine = engineRef.current;
        if (!engine) return;
        if (adjustments != null) {
          const vp = viewportRef.current;
          const total = virtualizerRef.current?.getTotalSize() ?? vp?.clientHeight ?? 0;
          // virtualizer 的权威目标是 offset + adjustments（引擎取反），
          // 用与当前位移的差值平移，既能校准失步又不打断速度
          const delta = offset + adjustments + engine.getOffset();
          engine.shiftOffset(delta, Math.max(0, total - (vp?.clientHeight ?? 0)));
        } else {
          engine.scrollTo(-offset, behavior === "instant");
        }
      },
      // 行高动态测量与估算不符时，virtualizer 会平移后续所有行的 start；
      // 这里沿用 virtualizer 默认补偿策略：首次测量时补偿视口上方的行，
      // 重测时只补偿整行都在视口上方且非向上滚动的行。
      // 不覆盖该策略，避免视口内跨边界行（如流式增长的卡片）变高时平移可见内容。
      // 滚动帧直接写 DOM、跳过 React 重渲染；React 19 下同时关闭 flushSync
      directDomUpdates: true,
      useFlushSync: false,
    });
    virtualizerRef.current = virtualizer;

    // 虚拟列表总高度由 virtualizer 缓存，零布局读取；
    // 一旦变化就同步给引擎的 s.max，避免向下滚动的弹簧目标被旧上限截断
    // （向上滚动朝 0 走不受 s.max 影响，这正是只有向下会顿一下的原因）
    const lastMaxRef = useRef(-1);
    const syncMax = useCallback(() => {
      const vp = viewportRef.current;
      const v = virtualizerRef.current;
      const engine = engineRef.current;
      if (!vp || !v || !engine) return;
      // 缓存的是最终的上限而非 total：视口高度变化而 total 不变时同样需要同步
      const max = Math.max(0, v.getTotalSize() - vp.clientHeight);
      if (max === lastMaxRef.current) return;
      lastMaxRef.current = max;
      engine.shiftOffset(0, max);
    }, []);

    // 引擎回调通过 ref 间接读取最新 props，闭包保持稳定：
    // inline 回调如果直接进 options，身份每帧都变，配置更新判断会永远命中
    //
    // 重入保护：syncMax() 的 shiftOffset、以及用户 onScroll 里同步调用的 scrollTo /
    // scrollBy 都会在回调执行期间再次触发引擎 report 回到这里。不能直接丢弃——
    // 尤其 scrollTo(..., true) 这类同步调用不会启动 rAF，丢掉通知后 virtualizer
    // 会停在旧 offset、可见范围不更新。改为打 pending 标记，等当前回调返回后合并补一轮。
    const inOnScrollRef = useRef(false);
    const pendingNotifyRef = useRef(false);
    const stableOnScroll = useRef((offset: number, maxOffset: number) => {
      if (inOnScrollRef.current) {
        pendingNotifyRef.current = true;
        return;
      }
      inOnScrollRef.current = true;
      let drained = false;
      try {
        let nextOffset = offset;
        let nextMaxOffset = maxOffset;
        let notifiedOffset = Number.NaN;
        let notifiedMaxOffset = Number.NaN;
        // 合并重入产生的通知；pass 上限防止用户在回调里每次改偏移时死循环
        for (let pass = 0; pass < MAX_SCROLL_PASSES; pass++) {
          pendingNotifyRef.current = false;
          syncMax();
          // syncMax 可能平移 / 钳制位移并更新上限，回调里一律给最新值
          const engine = engineRef.current;
          const current = engine?.getOffset() ?? nextOffset;
          const max = engine?.getMaxOffset() ?? nextMaxOffset;
          nextOffset = current;
          nextMaxOffset = max;
          // 补轮只在确实出现新的偏移 / 上限时再通知用户回调；
          // 首轮保持原样，任何来自引擎的 report 都会上报一次
          if (pass === 0 || current !== notifiedOffset || max !== notifiedMaxOffset) {
            notifiedOffset = current;
            notifiedMaxOffset = max;
            onScrollRef.current?.(current, max);
          }
          // viewport 无原生滚动：isScrolling 必须显式传 false（不能省略成 undefined）
          notifyVirtualizerRef.current?.(-current, false);
          if (!pendingNotifyRef.current) {
            drained = true;
            break;
          }
        }
      } finally {
        inOnScrollRef.current = false;
        pendingNotifyRef.current = false;
      }
      // 轮数耗尽时可能还有最后一次重入没被合并：至少把引擎最终偏移同步给 virtualizer，
      // 避免可见范围与内容位移失步（只在回调自身不停改偏移的极端写法下才会走到）
      if (!drained) {
        const engine = engineRef.current;
        if (engine) notifyVirtualizerRef.current?.(-engine.getOffset(), false);
      }
    }).current;

    // 引擎的外部测量源：行包装层带 data-index，从 virtualizer 的 measurementsCache
    // 按下标 O(1) 读真实位置（getVirtualItems().find 是线性扫描，每次刷新都会重复）。
    // 虚拟化下卡片由 transform 定位，offsetTop 链测出的不是视觉位置
    const stableMeasureItem = useRef((el: HTMLElement) => {
      const row = el.closest("[data-index]");
      if (!(row instanceof HTMLElement)) return null;
      const index = Number(row.dataset.index);
      if (!Number.isInteger(index)) return null;
      const item = virtualizerRef.current?.measurementsCache[index];
      return item ? { top: item.start, height: item.size } : null;
    }).current;

    // 行元素测量回调身份保持稳定：避免每次范围变化重渲染时 React 先 ref(null)
    // 再 ref(el)，反复触发 dropDisconnected / ResizeObserver 解绑与重绑。
    // 这里只做测量：总高度同步统一交给下方 layout effect 批量执行一次，
    // 避免同一次提交里逐行 syncMax 经历高度中间态（bounce=false 时会提前钳位移、清零速度）
    const measureRow = useCallback((el: HTMLDivElement | null) => {
      virtualizerRef.current?.measureElement(el);
    }, []);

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
      // 引擎创建晚于 virtualizer 挂载，补齐初始偏移与最大滚动距离
      notifyVirtualizerRef.current?.(-instance.getOffset(), false);
      syncMax();
      return () => {
        instance.destroy();
        engineRef.current = null;
        // 引擎销毁后上限缓存失效：StrictMode 等场景会重建引擎，重建后需重新同步一次
        lastMaxRef.current = -1;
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
    // 只在可见范围或总高度变化时执行，滚动帧（directDomUpdates 直写 DOM）不会走到这里。
    // 用 layout effect 在浏览器绘制前补齐新行的交错/缩放样式，避免新行先闪一下再落位
    const lastRangeRef = useRef("");
    useIsomorphicLayoutEffect(() => {
      syncMax();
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
                ref={measureRow}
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
