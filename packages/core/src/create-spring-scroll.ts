import {
  type ResolvedOptions,
  type SpringScrollInstance,
  type SpringScrollOptions,
  resolveOptions,
} from "./options";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 滚轮停止多久后把越界目标收回边界（毫秒） */
const WHEEL_IDLE = 140;
/** 指针移动超过多少像素才算拖拽 */
const DRAG_THRESHOLD = 6;
/** 积分子步长上限，保证高刚度下依然稳定（自适应步长按弹簧自然频率取更小值，见 tick） */
const MAX_STEP = 1 / 120;
/** 判定静止的阈值：位移 px / 速度 px/s（肉眼不可见的亚像素级残差直接吸附） */
const REST_POS = 0.2;
const REST_VEL = 0.8;
/** 媒体缩放静止阈值：额外比例 / 速度 */
const ZOOM_REST = 0.0006;
const ZOOM_REST_VEL = 0.004;
/** 达到满额「滚动整体缩放」所需的滚动速度 px/s */
const MOTION_REF = 760;
/** 达到这个速度时，交错滞后权重完全按运动方向分配（前端 0 / 尾端 1） */
const DIR_REF = 280;
/** 尾端卡片相对前端卡片的最大滞后位移 px */
const LAG_MAX = 96;
const LAG_MIN = 32;

/** 位移写回阈值 px：小于该值不写 transform，避免无意义的样式写入 */
const WRITE_D = 0.02;
/** 缩放写回阈值：小于该值视为 1 倍 */
const WRITE_Z = 0.0008;

interface Physics {
  /** 当前渲染位移 */
  pos: number;
  /** 当前速度 px/s */
  vel: number;
  /** 未受限的目标位移，允许越界产生橡皮筋 */
  raw: number;
  /** 受限后的弹簧目标位移 */
  target: number;
  /** 最大可滚动距离 */
  max: number;
  raf: number;
  lastTime: number;
  lastWheelAt: number;
  dragging: boolean;
  lastReport: number;
}

/** 卡片内部媒体层的缩放状态 */
interface MediaState {
  el: HTMLElement;
  /** 额外放大比例：0 = 1 倍，0.25 = 1.25 倍 */
  z: number;
  v: number;
  /** 最近一次写入的 scale，1 表示未写缩放 */
  written: number;
}

/** 单张卡片的独立状态 */
interface ItemState {
  el: HTMLElement;
  /** 卡片在内容流里的顶部位置（相对内容顶部，不含任何位移） */
  baseTop: number;
  height: number;
  /** 交错滞后：相对整体位移的额外偏移，正数表示比整体慢半拍 */
  d: number;
  v: number;
  /** 最近一次写入的 translateY，0 表示未写位移 */
  writtenD: number;
  /** 卡片底部到下方下一个内容块的布局间距（没有则为 Infinity） */
  gapBelow: number;
  /** 下方紧挨着的块是否也是一张卡片（是则它的滞后偏移会让出空间） */
  belowIsItem: boolean;
  medias: MediaState[];
}

interface DragSession {
  id: number;
  startY: number;
  startRaw: number;
  lastY: number;
  lastT: number;
  vy: number;
  active: boolean;
}

/**
 * 橡皮筋映射：越往外拉，同样的原始位移换来的视觉位移越小，
 * 最终趋近于 dimension * resistance，天然带有“拉不动”的手感。
 */
function rubberBand(distance: number, dimension: number, resistance: number) {
  if (dimension <= 0 || resistance <= 0) return 0;
  return (1 - 1 / ((distance * 0.55) / dimension + 1)) * dimension * resistance;
}

/**
 * 创建弹簧滚动引擎（框架无关，纯 DOM 操作）。
 *
 * @param viewport 视口元素：overflow hidden，承接滚轮 / 指针 / 键盘事件
 * @param content  内容元素：viewport 的直接子级，整体位移写在其 transform 上；
 *                 必须是 position: relative，offsetTop 链才能正确测量卡片位置
 */
export function createSpringScroll(
  viewport: HTMLElement,
  content: HTMLElement,
  options: SpringScrollOptions = {},
): SpringScrollInstance {
  const vp = viewport;
  // 运行时读取的配置对象；update() 原地合并，所有事件回调都从这里读最新值
  let opts: ResolvedOptions = resolveOptions(options);
  // damping / zoomDamping 是否由用户显式指定：未指定时随刚度变化按临界阻尼重新推导
  let dampingExplicit = options.damping !== undefined;
  let zoomDampingExplicit = options.zoomDamping !== undefined;

  const s: Physics = {
    pos: 0,
    vel: 0,
    raw: 0,
    target: 0,
    max: -1,
    raf: 0,
    lastTime: 0,
    lastWheelAt: 0,
    dragging: false,
    lastReport: Number.NaN,
  };

  /** 当前列表里参与交错动画的卡片 */
  let items: ItemState[] = [];
  /** 整体位移的历史采样，供各卡片按各自的滞后时间取“过去的位置” */
  const history: { t: number; pos: number }[] = [];
  let dragSession: DragSession | null = null;
  let destroyed = false;

  /** DOM 节点稳定编号：给 refreshItems 做签名去重，避免同帧重复全量收集 */
  const elIds = new WeakMap<HTMLElement, number>();
  let nextElId = 1;
  const elId = (el: HTMLElement) => {
    let id = elIds.get(el);
    if (id === undefined) {
      id = nextElId++;
      elIds.set(el, id);
    }
    return id;
  };
  let lastItemsSig = "";

  // 卡片相对内容顶部的布局位置（不含任何 transform，位移/缩放都不影响测量）。
  // 依赖 content 是 position: relative，offsetTop 链才能一路加回 content。
  const layoutTop = (el: HTMLElement) => {
    let y = 0;
    let node: HTMLElement | null = el;
    while (node && node !== content) {
      y += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    return y;
  };

  /**
   * 卡片测量：优先走外部测量源（虚拟化场景下卡片由 transform 定位，
   * offsetTop 链测出来的是布局位置而非视觉位置），
   * 回调缺省或返回非法值时退回内部 offsetTop / offsetHeight 测量
   */
  const measureEl = (el: HTMLElement): { top: number; height: number } => {
    const m = opts.measureItem?.(el);
    if (m && Number.isFinite(m.top) && Number.isFinite(m.height) && m.height >= 0) {
      return m;
    }
    return { top: layoutTop(el), height: el.offsetHeight };
  };

  /**
   * 卡片当前有多深入上下边缘的缩放区：0 = 完全在视口内，1 = 越过缩放线满额。
   * 顶部看卡片顶越过 zoomOffset 多少，底部看卡片底进入底部 zoomBottom 区多少。
   */
  const zoomEdge = (baseTop: number, height: number, d: number, pos: number, viewportH: number) => {
    const range = Math.max(1, opts.zoomRange);
    const top = baseTop + pos + d;
    const topProg = clamp((opts.zoomOffset - top) / range, 0, 1);
    const bottomProg =
      opts.zoomBottom > 0 ? clamp((top + height - (viewportH - opts.zoomBottom)) / range, 0, 1) : 0;
    return Math.max(topProg, bottomProg);
  };

  const clearItem = (it: ItemState) => {
    it.d = 0;
    it.v = 0;
    if (it.writtenD !== 0) {
      it.el.style.transform = "";
      it.writtenD = 0;
    }
    for (const md of it.medias) {
      md.z = 0;
      md.v = 0;
      if (md.written !== 1) {
        md.el.style.transform = "";
        md.written = 1;
      }
      md.el.style.transformOrigin = "";
    }
  };

  /** 把每张卡片的位移与内部媒体缩放写回 DOM（值没变就不写） */
  const writeItems = () => {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const d = Math.abs(it.d) < WRITE_D ? 0 : Math.round(it.d * 100) / 100;
      if (d === 0) {
        if (it.writtenD !== 0) {
          it.el.style.transform = "";
          it.writtenD = 0;
        }
      } else if (d !== it.writtenD) {
        // 注意：卡片自己的 CSS 不要加 transform 过渡，位移/缩放完全由这里驱动
        it.el.style.transform = `translate3d(0, ${d}px, 0)`;
        it.writtenD = d;
      }

      for (let j = 0; j < it.medias.length; j++) {
        const md = it.medias[j];
        const z = Math.abs(md.z) < WRITE_Z ? 0 : md.z;
        const sc = z === 0 ? 1 : Math.round((1 + z) * 10000) / 10000;
        if (sc === 1) {
          if (md.written !== 1) {
            md.el.style.transform = "";
            md.written = 1;
          }
        } else if (sc !== md.written) {
          md.el.style.transform = `scale(${sc})`;
          md.written = sc;
        }
      }
    }
  };

  /** 媒体缩放是否参与运行（位置缩放或滚动动效缩放开着任一即可） */
  const zoomActive = () => Math.max(1, opts.zoomScale) > 1.0005 || opts.zoomMotion > 0.0005;

  /** 媒体缩放锚点（默认居中） */
  const zoomOrigin = () => {
    const y = Math.round(clamp(opts.zoomAnchor, 0, 1) * 1000) / 10;
    return `50% ${y}%`;
  };

  const refreshItems = () => {
    const zoomOn = zoomActive();
    const origin = zoomOn ? zoomOrigin() : "";
    const prev = new Map<HTMLElement, ItemState>();
    for (const it of items) prev.set(it.el, it);

    if (!opts.stagger && !zoomOn) {
      for (const it of items) clearItem(it);
      items = [];
      lastItemsSig = "";
      return;
    }

    const selector = opts.itemSelector || "[data-spring-item]";
    const mediaSelector = opts.mediaSelector || "[data-spring-media-inner]";
    // 同一次收集里每个元素只测量一次（虚拟化下 measureItem 还要反查 virtualizer）
    const measured = new Map<HTMLElement, { top: number; height: number }>();
    const getMeasured = (el: HTMLElement) => {
      let m = measured.get(el);
      if (!m) {
        m = measureEl(el);
        measured.set(el, m);
      }
      return m;
    };
    const mediaElsOf = new Map<HTMLElement, HTMLElement[]>();
    const getMediaEls = (el: HTMLElement) => {
      if (!zoomOn) return [];
      let list = mediaElsOf.get(el);
      if (!list) {
        list = Array.from(el.querySelectorAll<HTMLElement>(mediaSelector));
        mediaElsOf.set(el, list);
      }
      return list;
    };

    const itemNodes = Array.from(content.querySelectorAll<HTMLElement>(selector));
    // 卡片之间夹着的普通内容块（比如文章段落）也一起参与交错：否则上方卡片滞后时
    // 会被这块静止内容挡住，整条交错在中间断掉
    let blockEls = itemNodes;
    if (opts.stagger && itemNodes.length > 1) {
      const itemSet = new Set(itemNodes);
      const parents = new Set<HTMLElement>();
      for (const el of itemNodes) {
        const parent = el.parentElement;
        if (parent && parent !== content && content.contains(parent)) parents.add(parent);
      }
      const found = new Set<HTMLElement>();
      // 一并检查 content 自身：卡片直接挂在 content 下时（无中间包装层），
      // 不能因为 parents 为空而把卡片全丢掉
      const containers = new Set<HTMLElement>([content, ...parents]);
      for (const parent of containers) {
        for (const child of Array.from(parent.children)) {
          if (!(child instanceof HTMLElement) || found.has(child)) continue;
          if (itemSet.has(child) || !child.querySelector(selector)) found.add(child);
        }
      }
      // 只保留夹在首尾卡片之间的块，列表外的兄弟节点不参与
      let minTop = Number.POSITIVE_INFINITY;
      let maxBottom = Number.NEGATIVE_INFINITY;
      for (const el of itemNodes) {
        const m = getMeasured(el);
        minTop = Math.min(minTop, m.top);
        maxBottom = Math.max(maxBottom, m.top + m.height);
      }
      blockEls = Array.from(found)
        .filter((el) => {
          if (itemSet.has(el)) return true;
          const t = getMeasured(el).top;
          return t > minTop && t < maxBottom;
        })
        .sort((a, b) => getMeasured(a).top - getMeasured(b).top);
    }

    // MO 与 SpringScrollVirtual 的范围 effect 常在同一帧各触发一次收集；
    // 元素、位置、媒体层都没变就直接返回，省掉重复的状态重建 / 样式写回。
    // 媒体层也计入签名：卡片内只增删媒体层时同样能触发重收集
    let sig = `${opts.stagger ? 1 : 0}:${zoomOn ? 1 : 0}:${origin}:${selector}:${mediaSelector}`;
    for (const el of blockEls) {
      const m = getMeasured(el);
      sig += `|${elId(el)}:${m.top}:${m.height}`;
      if (zoomOn) {
        for (const mEl of getMediaEls(el)) sig += `,${elId(mEl)}`;
      }
    }
    if (sig === lastItemsSig) return;
    lastItemsSig = sig;

    const next: ItemState[] = [];
    const kept = new Set<ItemState>();
    for (const el of blockEls) {
      const old = prev.get(el);
      const mediaEls = getMediaEls(el);
      const m = getMeasured(el);
      if (old) {
        old.baseTop = m.top;
        old.height = m.height;
        // 重新收集媒体层（卡片里可能增删了媒体层），保留已有缩放状态
        const oldMedias = new Map<HTMLElement, MediaState>();
        for (const md of old.medias) oldMedias.set(md.el, md);
        const medias: MediaState[] = [];
        for (const mEl of mediaEls) {
          const prevM = oldMedias.get(mEl);
          if (prevM) {
            medias.push(prevM);
            oldMedias.delete(mEl);
          } else {
            medias.push({ el: mEl, z: 0, v: 0, written: 1 });
          }
        }
        for (const md of oldMedias.values()) {
          if (md.written !== 1) md.el.style.transform = "";
          md.el.style.transformOrigin = "";
        }
        old.medias = medias;
        next.push(old);
        kept.add(old);
        prev.delete(el);
      } else {
        const medias: MediaState[] = [];
        for (const mEl of mediaEls) medias.push({ el: mEl, z: 0, v: 0, written: 1 });
        next.push({
          el,
          baseTop: m.top,
          height: m.height,
          d: 0,
          v: 0,
          writtenD: 0,
          gapBelow: Number.POSITIVE_INFINITY,
          belowIsItem: false,
          medias,
        });
      }
    }
    // 已经不在列表里的卡片，清掉残留样式
    for (const it of prev.values()) clearItem(it);
    // 锚点可能随配置变化，统一刷一遍
    if (zoomOn) {
      for (const it of next) {
        for (const md of it.medias) md.el.style.transformOrigin = origin;
      }
    }

    // 预计算防重叠约束用到：每个块底部到下一个块的空隙
    for (let i = 0; i < next.length; i++) {
      const it = next[i];
      const nextItem = next[i + 1];
      if (nextItem) {
        it.gapBelow = Math.max(0, nextItem.baseTop - (it.baseTop + it.height));
        it.belowIsItem = true;
      } else {
        it.gapBelow = Number.POSITIVE_INFINITY;
        it.belowIsItem = false;
      }
    }

    // 虚拟化边界：新挂入的卡片若以 d=0 起步，会成为静止的"钉子"——
    // 下滚时链尾卡片正带着几十 px 的滞后位移，新行加入后防重叠约束会在同一帧
    // 把它们全部压到 cap 上，表现为底部卡片集体往上跳一下。
    // 让新卡片继承最近相邻卡片的当前位移与速度，接缝连续后再由各自弹簧平滑收敛；
    // 上滚时同样受益（新卡片不必从 0 被猛地拉向负值）。
    // 只做正反两趟线性扫描：正向继承前驱，链头（首趟无前驱）由反向趟继承后继；
    // 没有任何保留卡片（首次收集 / 整段替换）时无需继承，直接跳过
    if (kept.size > 0) {
      const seeded = new Set<ItemState>();
      let ref: ItemState | null = null;
      for (let i = 0; i < next.length; i++) {
        const it = next[i];
        if (kept.has(it)) {
          ref = it;
          continue;
        }
        if (ref) {
          it.d = ref.d;
          it.v = ref.v;
          seeded.add(it);
          ref = it;
        }
      }
      ref = null;
      for (let i = next.length - 1; i >= 0; i--) {
        const it = next[i];
        if (kept.has(it) || seeded.has(it)) {
          ref = it;
          continue;
        }
        if (ref) {
          it.d = ref.d;
          it.v = ref.v;
          ref = it;
        }
      }
    }

    items = next;
    writeItems();
  };

  const resetItems = () => {
    const zoomOn = zoomActive();
    for (const it of items) {
      it.d = 0;
      it.v = 0;
      if (zoomOn) {
        for (const md of it.medias) {
          md.z = 0;
          md.v = 0;
        }
      }
    }
    history.length = 0;
    writeItems();
  };

  /** 最近一次写入内容层的 transform：位移未变的帧（仅交错 / 缩放收尾）跳过重复写入 */
  let lastTransform = "";
  const apply = () => {
    const next = `translate3d(0, ${Math.round(s.pos * 100) / 100}px, 0)`;
    if (next === lastTransform) return;
    lastTransform = next;
    content.style.transform = next;
  };

  const report = (force = false) => {
    const cb = opts.onScroll;
    if (!cb) return;
    const changed = Number.isNaN(s.lastReport) || Math.abs(s.lastReport - s.pos) > 0.5;
    if (force || changed) {
      s.lastReport = s.pos;
      cb(s.pos, s.max);
    }
  };

  /** 取 t 时刻的整体位移（线性插值），没有采样时退回当前值 */
  const sampleHistory = (t: number) => {
    const len = history.length;
    if (len === 0) return s.pos;
    if (t >= history[len - 1].t) return history[len - 1].pos;
    if (t <= history[0].t) return history[0].pos;
    // 历史按时间升序，二分定位相邻两帧再线性插值
    let lo = 0;
    let hi = len - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (history[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = history[lo];
    const b = history[hi];
    const span = b.t - a.t;
    return span > 0 ? a.pos + ((b.pos - a.pos) * (t - a.t)) / span : b.pos;
  };

  // 弹簧积分：半隐式欧拉 + 固定子步长，避免大刚度或掉帧时数值发散
  const tick = (now: number) => {
    s.raf = 0;
    const zoomOn = zoomActive();
    const viewportH = vp.clientHeight;
    const last = s.lastTime || now;
    s.lastTime = now;
    let dt = (now - last) / 1000;
    if (dt > 0.064) dt = 0.064;
    if (dt < 0) dt = 0;

    // 无回弹模式：任何路径（例如运行时把 bounce 从 true 改成 false）留下的越界目标都先收回边界，
    // 否则 raw 永远越界会让 settled 无法成立、rAF 空转不停
    if (!opts.bounce) {
      const clampedRaw = clamp(s.raw, -s.max, 0);
      if (clampedRaw !== s.raw) s.raw = clampedRaw;
    }

    // 滚轮停下后，把越界的目标收回边界，弹簧再把内容拉回来
    if (!s.dragging && opts.bounce && now - s.lastWheelAt > WHEEL_IDLE) {
      const clamped = clamp(s.raw, -s.max, 0);
      if (clamped !== s.raw) s.raw = clamped;
    }

    // 原始目标 -> 受橡皮筋约束的真实目标
    let target = s.raw;
    if (opts.bounce) {
      if (s.raw > 0) {
        target = rubberBand(s.raw, viewportH, opts.edgeResistance);
      } else if (s.raw < -s.max) {
        target = -s.max - rubberBand(-s.max - s.raw, viewportH, opts.edgeResistance);
      }
    } else {
      target = clamp(s.raw, -s.max, 0);
    }
    s.target = target;

    let pos = s.pos;
    let vel = s.vel;
    const k = Math.max(1, opts.stiffness);
    const c = Math.max(0, opts.damping);
    const m = Math.max(0.05, opts.mass);
    // 阻尼比：≥1 时（默认）不会过冲回弹
    const zeta = c / (2 * Math.sqrt(k * m));
    // 高刚度下按自然频率自动缩小子步长保证稳定，常规配置用 MAX_STEP 即可（默认 60fps 每帧 2 次积分）
    const step = Math.min(MAX_STEP, 0.16 / Math.sqrt(k / m));

    let remain = dt;
    while (remain > 1e-6) {
      const h = Math.min(step, remain);
      // 阻尼用精确指数衰减而不是显式项 -c·v·h/m：显式格式要求 h·c/m < 2，
      // 高阻尼配置（如 damping=1000）会越过稳定边界按帧放大直至发散；
      // 指数衰减对任意阻尼无条件稳定，且不必为阻尼额外缩步长
      vel *= Math.exp((-c * h) / m);
      vel += ((-k * (pos - target)) / m) * h;
      pos += vel * h;
      remain -= h;
    }

    // 主位移的弹簧是否已经停下
    const mainRest = Math.abs(pos - target) < REST_POS && Math.abs(vel) < REST_VEL;

    let itemsActive = false;

    // 卡片交错：每张卡片是一根独立弹簧，目标 = 它自己的位置 - 主位移。
    // 沿运动方向前端的卡片先动（权重 0，直接跟上），后方卡片依次滞后（权重→1，弹簧更软），
    // 于是无论上滚还是下滚，卡片之间的间距都会被拉开，像前面有东西把列表拽着走
    if (items.length > 0 && opts.stagger) {
      const hist = history;
      if (hist.length && now - hist[hist.length - 1].t > 250) hist.length = 0;
      hist.push({ t: now, pos });
      const maxLag = Math.max(0, opts.lag);
      const maxAge = maxLag + 120;
      while (hist.length > 2 && now - hist[0].t > maxAge) hist.shift();

      // 方向符号：向下滚（vel<0，内容上移）为 +1，向上滚为 -1，减速到 0 附近时平滑过渡
      const dir = clamp(-vel / DIR_REF, -1, 1);

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        // f: 1 = 卡片中心贴着视口顶部，0 = 贴着视口底部
        const centerY = it.baseTop + pos + it.height / 2;
        const f = clamp(1 - centerY / Math.max(1, viewportH), 0, 1);
        // 尾端权重：下滚时底部是尾端（w = 1-f），上滚时顶部是尾端（w = f）
        const w = clamp(0.5 + dir * (0.5 - f), 0, 1);

        // 滞后上限随卡片位置渐变：尾端最多落后约 0.85 个卡片高度（不超过 LAG_MAX），
        // 前端几乎不落后，避免快速滑动时卡片被甩飞
        const lagPx = Math.min(LAG_MAX, Math.max(LAG_MIN, it.height * 0.85)) * w;
        const delayed = sampleHistory(now - maxLag * w);
        const targetD = clamp(delayed - pos, -lagPx, lagPx);

        // 越靠尾端的卡片弹簧略软一点（ζ 略高一点更稳），跟随时只滞后逼近，不回弹过冲
        const kk = k * (1 - 0.32 * w);
        const cc = 2 * Math.sqrt(kk * m) * zeta * (1 + 0.1 * w);

        let d = it.d;
        let v = it.v;
        let rem = dt;
        while (rem > 1e-6) {
          const h = Math.min(step, rem);
          // 与主弹簧一致：阻尼走指数衰减，避免高阻尼时显式欧拉发散
          v *= Math.exp((-cc * h) / m);
          v += ((-kk * (d - targetD)) / m) * h;
          d += v * h;
          rem -= h;
        }

        const itemRest = Math.abs(d - targetD) < REST_POS && Math.abs(v) < REST_VEL;
        if (itemRest) {
          d = targetD;
          v = 0;
        }
        it.d = d;
        it.v = v;
        // 目标还没归零（主位移仍在动）或者卡片自己还在晃，都要继续跑帧
        if (!itemRest || Math.abs(targetD) > REST_POS || Math.abs(d) > REST_POS) {
          itemsActive = true;
        }
      }

      // 靠拢但不重叠：每张卡片能向下滞后多少，受下方紧挨着的内容块与空隙限制；
      // 从下往上逐张收紧，最多让相邻卡片帖到只剩 minGap。
      // 布局本身间隙就不足 minGap（含紧贴的 gap=0）时，允许的富余是 0 而不是负数：
      // 负上限会把卡片钳到反向位移，弹簧目标却是 0，形成永远无法静止的帧循环
      const gapLimit = Math.max(0, opts.minGap);
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (i >= items.length - 1) continue;
        const belowD = it.belowIsItem ? items[i + 1].d : 0;
        const cap = belowD + Math.max(0, it.gapBelow - gapLimit);
        if (Number.isFinite(cap) && it.d > cap) {
          it.d = cap;
          if (it.v > 0) it.v = 0;
        }
      }
    }

    // 媒体缩放：卡片滑出顶部 / 滑入底部时内部媒体放大，视口中部的卡片保持原大；
    // 放大程度随滚动速度增长，停手后弹簧回落（缩放锚点默认居中）
    if (zoomOn && items.length > 0) {
      const kz = Math.max(1, opts.zoomStiffness);
      const cz = Math.max(0, opts.zoomDamping);
      // 缩放弹簧刚度与主弹簧独立，按自己的自然频率取步长，避免软主弹簧 + 硬缩放弹簧时步长过大
      const zStep = Math.min(MAX_STEP, 0.16 / Math.sqrt(kz));
      // 速度系数：静止为 0（边缘卡片也回到 1 倍），滚快时趋近 1
      const speedGate = clamp(Math.abs(vel) / MOTION_REF, 0, 1);
      // 边缘缩放满额时的额外比例
      const edgeExtra = Math.max(0, Math.max(1, opts.zoomScale) - 1) * speedGate;
      // 可选的整屏滚动缩放：所有可见卡片一起放大
      const motionExtra = opts.zoomMotion > 0.0005 ? opts.zoomMotion * speedGate : 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.medias.length === 0) continue;
        const cardTop = it.baseTop + pos + it.d;
        const visible = cardTop < viewportH + 80 && cardTop + it.height > -80;
        const edge = edgeExtra > 0 ? zoomEdge(it.baseTop, it.height, it.d, pos, viewportH) : 0;
        const tz = edge * edgeExtra + (visible ? motionExtra : 0);
        for (let j = 0; j < it.medias.length; j++) {
          const md = it.medias[j];
          let z = md.z;
          let v = md.v;
          let rem = dt;
          while (rem > 1e-6) {
            const h = Math.min(zStep, rem);
            // 同上：缩放弹簧阻尼同样走指数衰减（质量按 1 计）
            v *= Math.exp(-cz * h);
            v += -kz * (z - tz) * h;
            z += v * h;
            rem -= h;
          }
          const rest = Math.abs(z - tz) < ZOOM_REST && Math.abs(v) < ZOOM_REST_VEL;
          if (rest) {
            z = tz;
            v = 0;
          }
          md.z = z;
          md.v = v;
          if (!rest) itemsActive = true;
        }
      }
    }

    const rawInBounds = s.raw >= -s.max && s.raw <= 0;
    // 越界且非拖拽时还要等目标被收回，不能提前停帧
    const settled = mainRest && !itemsActive && (rawInBounds || s.dragging);

    if (settled) {
      pos = target;
      vel = 0;
      for (const it of items) {
        it.d = 0;
        it.v = 0;
        if (zoomOn) {
          for (const md of it.medias) {
            md.z = 0;
            md.v = 0;
          }
        }
      }
      history.length = 0;
    }

    s.pos = pos;
    s.vel = vel;
    apply();
    writeItems();

    if (settled) {
      s.lastTime = 0;
      report(true);
    } else {
      // 必须先占住 s.raf 再回调：用户 onScroll 里可能调用 scrollBy / scrollTo / update，
      // 它们会调用 start()；若此时 s.raf 还是 0，会再排一帧，与这里的下一帧形成双 rAF 循环
      s.raf = requestAnimationFrame(tick);
      report();
    }
  };

  const start = () => {
    if (s.raf) return;
    // 用当前时间做基准，首帧就能按真实经过时间积分，而不是先空跑一帧 dt=0
    s.lastTime = performance.now();
    s.raf = requestAnimationFrame(tick);
  };

  const measure = () => {
    const vpH = vp.clientHeight;
    const contentH = content.offsetHeight;
    // 尺寸都没变就跳过：结构性增删由 MutationObserver 的去抖刷新兜底，
    // 这里不再无条件做全量卡片重收集 + 强制布局
    if (vpH === measure.lastVpH && contentH === measure.lastContentH) return;
    measure.lastVpH = vpH;
    measure.lastContentH = contentH;
    refreshItems();
    const nextMax = Math.max(0, contentH - vpH);
    if (nextMax !== s.max) {
      s.max = nextMax;
      const clamped = clamp(s.raw, -nextMax, 0);
      if (clamped !== s.raw) s.raw = clamped;
      report(true);
      start();
    }
  };
  measure.lastVpH = -1;
  measure.lastContentH = -1;

  const handleWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return;
    if (s.max <= 0.5) return;
    // 横向手势放行，交还给页面或内部横向滚动区域
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();

    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 16;
    else if (e.deltaMode === 2) delta *= vp.clientHeight;
    // 单次滚动最多不超过一屏，避免个别环境下的大 delta 让目标一下飞太远
    const limit = Math.max(240, vp.clientHeight);
    delta = clamp(delta, -limit, limit);

    const speed = opts.wheelSpeed > 0 ? opts.wheelSpeed : 1;
    const next = s.raw - delta * speed;
    s.raw = opts.bounce ? next : clamp(next, -s.max, 0);
    s.lastWheelAt = performance.now();
    start();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.target !== vp) return;
    if (s.max <= 0.5) return;
    const page = vp.clientHeight * 0.85;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowDown":
        next = s.raw - 60;
        break;
      case "ArrowUp":
        next = s.raw + 60;
        break;
      case "PageDown":
        next = s.raw - page;
        break;
      case "PageUp":
        next = s.raw + page;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = -s.max;
        break;
      default:
        break;
    }
    if (next === null) return;
    e.preventDefault();
    s.raw = opts.bounce ? next : clamp(next, -s.max, 0);
    s.lastWheelAt = performance.now();
    start();
  };

  const swallowClick = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  /** 拖拽结束后短暂拦截 click 的定时器，销毁时需要一并清掉 */
  let clickSwallowTimer = 0;

  const handlePointerDown = (e: PointerEvent) => {
    if (!opts.drag) return;
    if (s.max <= 0.5) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dragSession) return;
    dragSession = {
      id: e.pointerId,
      startY: e.clientY,
      startRaw: s.raw,
      lastY: e.clientY,
      lastT: performance.now(),
      vy: 0,
      active: false,
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  };

  const handlePointerMove = (e: PointerEvent) => {
    const d = dragSession;
    if (!d || e.pointerId !== d.id) return;

    if (!d.active) {
      if (Math.abs(e.clientY - d.startY) < DRAG_THRESHOLD) return;
      // 超过阈值才真正进入拖拽，这样点击卡片不会误触发
      d.active = true;
      d.startY = e.clientY;
      d.startRaw = s.raw;
      d.lastY = e.clientY;
      d.lastT = performance.now();
      d.vy = 0;
      s.dragging = true;
      try {
        vp.setPointerCapture(e.pointerId);
      } catch {
        /* 某些环境不支持 pointer capture，忽略即可 */
      }
      vp.style.setProperty("user-select", "none");
      vp.style.setProperty("-webkit-user-select", "none");
    }

    if (e.cancelable) e.preventDefault();

    const now = performance.now();
    const span = Math.max(1, now - d.lastT) / 1000;
    const inst = (e.clientY - d.lastY) / span;
    d.vy = d.vy * 0.6 + inst * 0.4;
    d.lastY = e.clientY;
    d.lastT = now;

    const raw = d.startRaw + (e.clientY - d.startY);
    s.raw = opts.bounce ? raw : clamp(raw, -s.max, 0);
    start();
  };

  const handlePointerUp = (e: PointerEvent) => {
    const d = dragSession;
    if (!d || e.pointerId !== d.id) return;
    dragSession = null;
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    vp.style.removeProperty("user-select");
    vp.style.removeProperty("-webkit-user-select");
    try {
      vp.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (!d.active) return;

    s.dragging = false;
    const now = performance.now();
    const paused = e.type === "pointercancel" || now - d.lastT > 100;
    const v = paused ? 0 : clamp(d.vy, -3000, 3000);
    const inertial = Math.max(0, opts.inertia);

    // 松手后让目标继续滑一段，弹簧追上去，形成惯性滑行
    s.raw = s.raw + v * inertial;
    if (!opts.bounce) s.raw = clamp(s.raw, -s.max, 0);
    // 置 0 让越界的目标在下一帧立刻被收回
    s.lastWheelAt = 0;
    start();

    // 拖拽结束后拦截紧随其后的 click，避免松手时误触卡片
    vp.addEventListener("click", swallowClick, { capture: true, once: true });
    window.clearTimeout(clickSwallowTimer);
    clickSwallowTimer = window.setTimeout(() => {
      vp.removeEventListener("click", swallowClick, true);
    }, 80);
  };

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
  ro?.observe(vp);
  ro?.observe(content);

  // 卡片增删时刷新引用（只监听节点变化，不监听我们写的 transform 属性）。
  // React 批量渲染 / 虚拟化滚动会连发多次 mutation，这里先标脏、合并到下一帧，
  // 避免一次变更触发多轮全量 querySelectorAll + 强制布局
  let refreshPending = false;
  const scheduleRefresh = () => {
    if (refreshPending || destroyed) return;
    refreshPending = true;
    requestAnimationFrame(() => {
      refreshPending = false;
      if (destroyed) return;
      // 签名已包含卡片与媒体层元素，DOM 子树增删会改变签名，无需强制清空
      refreshItems();
    });
  };
  const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(scheduleRefresh) : null;
  mo?.observe(content, { childList: true, subtree: true });

  vp.addEventListener("wheel", handleWheel, { passive: false });
  vp.addEventListener("pointerdown", handlePointerDown);
  vp.addEventListener("keydown", handleKeyDown);

  measure();
  apply();

  const instance: SpringScrollInstance = {
    scrollTo(offset, immediate = false) {
      if (destroyed) return;
      s.lastWheelAt = performance.now();
      if (immediate) {
        const next = clamp(offset, -s.max, 0);
        s.raw = next;
        s.target = next;
        s.pos = next;
        s.vel = 0;
        resetItems();
        apply();
        report(true);
        return;
      }
      s.raw = opts.bounce ? offset : clamp(offset, -s.max, 0);
      start();
    },
    scrollBy(delta) {
      if (destroyed) return;
      s.lastWheelAt = performance.now();
      const next = s.raw + delta;
      s.raw = opts.bounce ? next : clamp(next, -s.max, 0);
      start();
    },
    shiftOffset(delta, maxOffset) {
      if (destroyed) return;
      const beforeRaw = s.raw;
      let changed = false;
      if (maxOffset !== undefined && Number.isFinite(maxOffset)) {
        const nextMax = Math.max(0, maxOffset);
        if (nextMax !== s.max) {
          s.max = nextMax;
          changed = true;
        }
      }
      if (delta && Number.isFinite(delta)) {
        // 虚拟化尺寸修正：virtualizer 把滚动偏移补偿 delta（正为向下），
        // 引擎位移为负，因此 pos/raw/target 同步减 delta。
        // 历史采样存的是绝对位移，必须一起平移，否则 delayed - pos 会凭空多出 delta
        // 的滞后偏置，把卡片弹簧目标突然推高；vel 保留，修正瞬间不会打断惯性。
        const shift = -delta;
        s.pos += shift;
        s.raw += shift;
        s.target += shift;
        for (const h of history) h.pos += shift;
        changed = true;
      }
      if (!opts.bounce) {
        // 无回弹模式：所有位移都必须落在 [-max, 0]，否则 raw 越界会让 tick 永远无法静止
        const p = clamp(s.pos, -s.max, 0);
        const r = clamp(s.raw, -s.max, 0);
        const t = clamp(s.target, -s.max, 0);
        if (p !== s.pos || r !== s.raw || t !== s.target) {
          // 位移被钳到边界时清掉速度：否则残留的越界速度会带着弹簧冲出边界再弹回，
          // 无回弹模式下仍能看到一截过冲
          if (p !== s.pos) s.vel = 0;
          s.pos = p;
          s.raw = r;
          s.target = t;
          changed = true;
        }
      } else {
        // 与 measure() 一致：只收拢越界目标，不主动放开此前被旧上限截断的目标
        const r = clamp(s.raw, -s.max, 0);
        if (r !== s.raw) {
          s.raw = r;
          changed = true;
        }
      }
      if (!changed) return;
      // 拖拽中发生尺寸修正 / 上限变化：拖拽基准也要同步平移，
      // 否则下一次 pointermove 仍按旧基准算 raw，位移会跳回修正前的位置。
      // 用 s.raw 的实际变化量（含边界钳制）对齐，保证 startRaw + (clientY - startY)
      // 与当前位移保持同一对应关系
      if (dragSession) dragSession.startRaw += s.raw - beforeRaw;
      apply();
      report(true);
      // 目标被收拢或位移越界时，即使弹簧当前静止也要起帧把内容拉回边界
      if (s.raw !== s.target || s.raw !== s.pos || s.raw > 0 || s.raw < -s.max) start();
    },
    getOffset() {
      return s.pos;
    },
    getMaxOffset() {
      return s.max;
    },
    refreshItems,
    resetItems,
    start,
    update(partial) {
      if (destroyed) return;
      // 显式传入 damping / zoomDamping 才覆盖默认推导值；
      // React 绑定层每次传完整对象，未传的字段以 undefined 出现（用户移除该 prop 时同样如此）
      if (Object.prototype.hasOwnProperty.call(partial, "damping")) {
        dampingExplicit = partial.damping !== undefined;
      }
      if (Object.prototype.hasOwnProperty.call(partial, "zoomDamping")) {
        zoomDampingExplicit = partial.zoomDamping !== undefined;
      }
      // 跳过显式 undefined，避免未传字段把当前生效配置清掉（理由同 resolveOptions）
      const merged = { ...opts } as Record<string, unknown>;
      for (const [key, value] of Object.entries(partial)) {
        if (value !== undefined) merged[key] = value;
      }
      // 阻尼不是显式指定时不沿用旧推导值：stiffness / mass / zoomStiffness 变化后需重新推导，
      // 否则动态调刚度会留下旧阻尼，临界阻尼比被破坏而过冲或发肉
      if (!dampingExplicit) delete merged.damping;
      if (!zoomDampingExplicit) delete merged.zoomDamping;
      opts = resolveOptions(merged as SpringScrollOptions);
      refreshItems();
      start();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ro?.disconnect();
      mo?.disconnect();
      vp.removeEventListener("wheel", handleWheel);
      vp.removeEventListener("pointerdown", handlePointerDown);
      vp.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      if (dragSession) {
        // 拖拽中途销毁：清掉拖拽期间写入的样式、指针捕获与待移除的 click 拦截
        const pointerId = dragSession.id;
        vp.style.removeProperty("user-select");
        vp.style.removeProperty("-webkit-user-select");
        try {
          vp.releasePointerCapture(pointerId);
        } catch {
          /* 未捕获或环境不支持时忽略 */
        }
      }
      window.clearTimeout(clickSwallowTimer);
      clickSwallowTimer = 0;
      vp.removeEventListener("click", swallowClick, true);
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      s.lastTime = 0;
      s.dragging = false;
      dragSession = null;
      for (const it of items) clearItem(it);
      items = [];
      history.length = 0;
      content.style.transform = "";
      lastTransform = "";
    },
  };

  return instance;
}
