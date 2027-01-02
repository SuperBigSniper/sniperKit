/** SpringScroll 引擎的配置项（框架无关） */
export interface SpringScrollOptions {
  /** 弹簧刚度，越大越跟手，默认 260 */
  stiffness?: number;
  /**
   * 阻尼系数。默认取临界阻尼的 1.05 倍（2√(k·m)×1.05），
   * 运动只逼近目标不回弹；显式传入小于临界值的阻尼才会出现过冲回弹
   */
  damping?: number;
  /** 质量，越大越沉、惯性越强，默认 1 */
  mass?: number;
  /** 滚轮速度倍率，默认 1 */
  wheelSpeed?: number;
  /** 拖拽/松手后的惯性滑行时长（秒），默认 0.16 */
  inertia?: number;
  /** 边界越界阻力 0~1（仅 bounce 开启时生效），越小越难拉出去，默认 0.35 */
  edgeResistance?: number;
  /** 是否允许触摸 / 鼠标拖拽，默认 true */
  drag?: boolean;
  /** 是否允许边界越界回弹，默认关闭：到边缘就停住，不拉出也不弹回 */
  bounce?: boolean;
  /**
   * 是否开启卡片交错拖拽感：沿运动方向的**前端**卡片先动，后方卡片依次滞后，
   * 像前面有东西在拽，滚动时卡片间距会被拉开（向上、向下滚动都是同一规律）。
   * 需要给卡片加 data-spring-item（或用 React 层的 SpringItem 包裹）
   */
  stagger?: boolean;
  /** 交错滞后：尾端卡片相对前端卡片的最大延迟（毫秒），默认 140 */
  lag?: number;
  /** 交错时相邻卡片之间至少保留的间距 px，防止叠在一起，默认 3 */
  minGap?: number;
  /** 卡片的匹配选择器，默认 [data-spring-item] */
  itemSelector?: string;
  /**
   * 边缘缩放：卡片滑向顶部（越过 zoomOffset）或滑向底部（进入底部 zoomBottom 区域）时，
   * 内部媒体层（[data-spring-media-inner]）随滚动速度放大，最多放到 zoomScale 倍；
   * 运动停下后弹簧回落。视口中部的卡片不缩放。传 1 关闭，默认 1.32
   */
  zoomScale?: number;
  /** 边缘缩放从 0 到满额所需的位移 px，顶部和底部共用，默认 170 */
  zoomRange?: number;
  /** 顶部缩放起始线距容器顶部的距离 px（有固定头部时设为头部高度），默认 0 */
  zoomOffset?: number;
  /** 底部缩放区高度 px（距容器底部），0 关闭，默认 0 */
  zoomBottom?: number;
  /**
   * 整体滚动缩放：滚动时所有可见卡片的媒体额外再放大，滚得越快放得越大，
   * 停手后弹簧回落。0 关闭，默认 0
   */
  zoomMotion?: number;
  /**
   * 媒体缩放的锚点（0~1，按媒体高度比例，默认 0.5）：居中锚定，
   * 放大时内容从中心向四周扩、被卡片四边裁掉
   */
  zoomAnchor?: number;
  /** 媒体缩放弹簧刚度，越大跟得越快，默认 170 */
  zoomStiffness?: number;
  /** 媒体缩放弹簧阻尼，默认临界阻尼 ×1.02（不过冲，收尾利落） */
  zoomDamping?: number;
  /** 媒体的匹配选择器，默认 [data-spring-media-inner] */
  mediaSelector?: string;
  /**
   * 外部测量源：返回卡片元素在内容流里的 top / height（px）。
   * 虚拟化等场景下卡片由 transform 定位、offsetTop 链失效时，
   * 由调用方提供真实位置；返回 null / 非法值时退回内部 offsetTop 测量
   */
  measureItem?: (el: HTMLElement) => { top: number; height: number } | null;
  /** 位移变化回调，offset 为负数，0 表示顶部 */
  onScroll?: (offset: number, maxOffset: number) => void;
}

/** 引擎实例：由 createSpringScroll 创建 */
export interface SpringScrollInstance {
  /** 滚动到指定位移；immediate 为 true 时跳过动画直接落位 */
  scrollTo: (offset: number, immediate?: boolean) => void;
  /** 相对当前位移滚动 delta px */
  scrollBy: (delta: number) => void;
  /**
   * 外部驱动的即时偏移补偿（供虚拟化尺寸修正使用）。
   * delta 为滚动坐标系的补偿量（正 = 往下），会同步平移当前位移、目标与历史采样，
   * 但保留速度与卡片交错状态，避免修正打断惯性；
   * 同时按新的可滚动距离收拢越界目标（关闭回弹时直接钳制到位），
   * maxOffset 可选，用于同步虚拟列表的最新可滚动距离（零布局读取）
   */
  shiftOffset: (delta: number, maxOffset?: number) => void;
  /** 当前渲染位移（0 表示顶部，负数向下） */
  getOffset: () => number;
  /** 最大可滚动距离 */
  getMaxOffset: () => number;
  /** 重新收集卡片 / 媒体元素（内容增删后手动调用，MutationObserver 也会自动触发） */
  refreshItems: () => void;
  /** 清零所有卡片偏移与缩放状态 */
  resetItems: () => void;
  /** 启动动画帧（状态被外部改动后调用） */
  start: () => void;
  /** 原地合并更新配置（立即生效，无需重建实例） */
  update: (options: SpringScrollOptions) => void;
  /** 销毁实例：移除监听、停帧、清理由引擎写入的内联样式 */
  destroy: () => void;
}

/** 默认配置（与文档中的各参数默认值一一对应） */
export const defaultSpringScrollOptions: Required<
  Omit<SpringScrollOptions, "damping" | "zoomDamping" | "onScroll" | "measureItem">
> = {
  stiffness: 260,
  mass: 1,
  wheelSpeed: 1,
  inertia: 0.16,
  edgeResistance: 0.35,
  drag: true,
  bounce: false,
  stagger: true,
  lag: 140,
  minGap: 3,
  itemSelector: "[data-spring-item]",
  zoomScale: 1.32,
  zoomRange: 170,
  zoomOffset: 0,
  zoomBottom: 0,
  zoomMotion: 0,
  zoomAnchor: 0.5,
  zoomStiffness: 170,
  mediaSelector: "[data-spring-media-inner]",
};

/** 解析后的完整配置：damping / zoomDamping 已落到具体数值 */
export interface ResolvedOptions extends Required<
  Omit<SpringScrollOptions, "onScroll" | "measureItem">
> {
  onScroll?: (offset: number, maxOffset: number) => void;
  measureItem?: (el: HTMLElement) => { top: number; height: number } | null;
}

/** 根据传入配置解析出运行时用的完整配置（含默认的临界阻尼推导） */
export function resolveOptions(options: SpringScrollOptions): ResolvedOptions {
  const stiffness = options.stiffness ?? defaultSpringScrollOptions.stiffness;
  const mass = options.mass ?? defaultSpringScrollOptions.mass;
  const zoomStiffness = options.zoomStiffness ?? defaultSpringScrollOptions.zoomStiffness;
  // 显式传入 undefined 的字段不能覆盖默认值：
  // React 绑定层会把用户未传的 props 以 undefined 带进来（键存在、值为 undefined），
  // 朴素 spread 会用 undefined 盖掉默认值，导致 NaN 参与运算（例如 minGap 缺失
  // 会让防重叠钳制的 cap 变成 NaN 而永久失效）。
  const user: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined) user[key] = value;
  }
  return {
    ...defaultSpringScrollOptions,
    ...user,
    stiffness,
    mass,
    zoomStiffness,
    // 默认临界阻尼（略微偏过阻尼），保证任何刚度/质量组合下都不会过冲回弹
    damping: options.damping ?? 2 * Math.sqrt(Math.max(1, stiffness) * Math.max(0.05, mass)) * 1.05,
    zoomDamping: options.zoomDamping ?? 2 * Math.sqrt(Math.max(1, zoomStiffness)) * 1.02,
  } as ResolvedOptions;
}
