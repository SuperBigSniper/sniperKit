import { describe, expect, it } from "vite-plus/test";
import { createSpringScroll } from "./create-spring-scroll";

function setup() {
  const viewport = document.createElement("div");
  const content = document.createElement("div");
  content.style.position = "relative";
  // jsdom 没有真实布局，手动给个固定高度让 maxOffset 可预期
  Object.defineProperty(viewport, "clientHeight", { value: 400 });
  Object.defineProperty(content, "offsetHeight", { value: 2000 });
  viewport.appendChild(content);
  document.body.appendChild(viewport);
  return { viewport, content, cleanup: () => viewport.remove() };
}

function stubRaf() {
  const queue = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let now = performance.now();
  const origRaf = window.requestAnimationFrame;
  const origCancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((id: number) => {
    queue.delete(id);
  }) as typeof window.cancelAnimationFrame;
  const frame = () => {
    now += 16.7;
    const cbs = Array.from(queue.values());
    queue.clear();
    for (const cb of cbs) cb(now);
  };
  return {
    pending: () => queue.size,
    frame,
    runFrames(n: number) {
      for (let i = 0; i < n; i++) frame();
    },
    restore() {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
    },
  };
}

describe("createSpringScroll", () => {
  it("创建实例并立即写入初始 transform", () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content);
    expect(engine.getMaxOffset()).toBe(1600);
    expect(content.style.transform).toContain("translate3d(0px");
    engine.destroy();
    cleanup();
  });

  it("scrollTo immediate 同步落位并钳制在边界内", () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content);
    engine.scrollTo(-500, true);
    expect(engine.getOffset()).toBe(-500);
    expect(content.style.transform).toContain("-500px"); // 超界会被 clamp 到 max
    engine.scrollTo(-99999, true);
    expect(engine.getOffset()).toBe(-1600);
    engine.destroy();
    cleanup();
  });

  it("update 原地合并配置并生效", () => {
    const { viewport, content, cleanup } = setup();
    const offsets: number[] = [];
    const engine = createSpringScroll(viewport, content, {
      onScroll: (offset) => offsets.push(offset),
    });
    engine.update({ wheelSpeed: 3 });
    expect(engine.getOffset()).toBe(0);
    // scrollTo immediate 会 force report
    engine.scrollTo(-100, true);
    expect(offsets.at(-1)).toBe(-100);
    engine.destroy();
    cleanup();
  });

  it("onScroll 回调里触发引擎操作不会叠加 rAF 循环", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      let engine: ReturnType<typeof createSpringScroll> | null = null;
      engine = createSpringScroll(viewport, content, {
        // 用户常见用法：滚动回调里吸附 / 分页，再次调用引擎 API
        onScroll: () => {
          engine?.scrollBy(0);
        },
      });
      engine.scrollTo(-120);
      raf.runFrames(12);
      // 回归：未先占住 s.raf 时，report 里的 start() 会再排一帧，待执行帧每帧递增
      expect(raf.pending()).toBeLessThanOrEqual(1);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });

  it("update 改变刚度时未显式指定的阻尼按新刚度重新推导", async () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content, {});
    // 默认阻尼原本按 stiffness=260 推导；更新刚度后必须重新推导，否则临界阻尼比被破坏
    engine.update({ stiffness: 1000 });
    engine.scrollTo(-300);
    let lowest = 0;
    for (let i = 0; i < 45; i++) {
      lowest = Math.min(lowest, engine.getOffset());
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    // 临界阻尼（×1.05）不会过冲；旧阻尼会让最低点明显越过 -300
    expect(lowest).toBeGreaterThan(-301);
    expect(lowest).toBeLessThan(-290);
    engine.destroy();
    cleanup();
  });

  it("运行时关闭 bounce 后越界目标被收回，帧循环能正常停止", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      const engine = createSpringScroll(viewport, content, { bounce: true });
      engine.scrollTo(120);
      raf.runFrames(2);
      expect(engine.getOffset()).toBeGreaterThan(0);
      // 越界状态下关闭回弹：raw 必须被收回边界，否则 settled 永不成立、rAF 永不停
      engine.update({ bounce: false });
      raf.runFrames(120);
      expect(engine.getOffset()).toBeCloseTo(0, 2);
      expect(raf.pending()).toBe(0);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });

  it("destroy 移除监听并清理内联样式", () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content);
    engine.scrollTo(-300, true);
    engine.destroy();
    expect(content.style.transform).toBe("");
    // 重复 destroy 不抛错
    expect(() => engine.destroy()).not.toThrow();
    cleanup();
  });

  it("卡片元素带 data-spring-item 时被收集，交错关闭时清掉样式", () => {
    const { viewport, content, cleanup } = setup();
    const card = document.createElement("div");
    card.setAttribute("data-spring-item", "");
    content.appendChild(card);
    const engine = createSpringScroll(viewport, content, { stagger: true });
    engine.scrollTo(-50, true);
    // engine 内部收集卡片无对外 API，这里验证不抛错 + transform 正常写回
    expect(content.style.transform).toContain("-50px");
    engine.update({ stagger: false });
    expect(card.style.transform).toBe("");
    engine.destroy();
    cleanup();
  });

  it("measureItem 外部测量源被采用，返回 null 时退回内部测量", () => {
    const { viewport, content, cleanup } = setup();
    const card = document.createElement("div");
    card.setAttribute("data-spring-item", "");
    content.appendChild(card);
    const seen: HTMLElement[] = [];
    const engine = createSpringScroll(viewport, content, {
      stagger: true,
      measureItem: (el) => {
        seen.push(el);
        return { top: 500, height: 120 };
      },
    });
    // 初始 refreshItems 就会走外部测量源
    expect(seen).toContain(card);
    // 回调返回 null 时安全退回 offsetTop 测量，引擎照常工作
    engine.update({ measureItem: () => null });
    engine.scrollTo(-100, true);
    expect(engine.getOffset()).toBe(-100);
    engine.destroy();
    cleanup();
  });

  it("MutationObserver 触发的刷新合并到下一帧，新增卡片参与交错", async () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content, { stagger: true });
    const card = document.createElement("div");
    card.setAttribute("data-spring-item", "");
    // jsdom 没有布局，给卡片一个视口中下部的位置和真实高度，
    // 保证交错权重 w > 0（贴着视口顶部的卡片本来就不滞后）
    Object.defineProperty(card, "offsetTop", { value: 500 });
    Object.defineProperty(card, "offsetHeight", { value: 300 });
    content.appendChild(card);
    // 去抖后的刷新在下一帧执行
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    // 非 immediate 滚动让弹簧动起来，参与交错的卡片会被写入 transform
    engine.scrollTo(-600);
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    expect(card.style.transform).toContain("translate3d");
    engine.destroy();
    cleanup();
  });

  it("refreshItems 在元素与测量未变时跳过重复收集", () => {
    const { viewport, content, cleanup } = setup();
    const card = document.createElement("div");
    card.setAttribute("data-spring-item", "");
    content.appendChild(card);
    const engine = createSpringScroll(viewport, content, {
      stagger: true,
      measureItem: () => ({ top: 0, height: 100 }),
    });
    const media = document.createElement("div");
    media.setAttribute("data-spring-media-inner", "");
    card.appendChild(media);
    engine.refreshItems(); // 先让新增媒体层进入签名并完成一次收集
    // 命中签名时跳过状态重建：不再逐卡写回 transformOrigin 等样式
    let originWrites = 0;
    Object.defineProperty(media.style, "transformOrigin", {
      configurable: true,
      get: () => "",
      set: () => {
        originWrites++;
      },
    });
    // 同一帧 MO 与调用方各触发一次刷新时，命中签名直接返回，不再逐卡重建媒体层状态 / 写回样式
    engine.refreshItems();
    engine.refreshItems();
    expect(originWrites).toBe(0);
    // 媒体层增删也计入签名：直接刷新即可感知
    const media2 = document.createElement("div");
    media2.setAttribute("data-spring-media-inner", "");
    card.appendChild(media2);
    engine.refreshItems();
    expect(originWrites).toBeGreaterThan(0);
    let mediaQueries = 0;
    const orig = card.querySelectorAll.bind(card);
    card.querySelectorAll = ((...args: Parameters<typeof orig>) => {
      mediaQueries++;
      return orig(...args);
    }) as typeof orig;
    // 新增卡片后 signature 变化，重新收集
    const card2 = document.createElement("div");
    card2.setAttribute("data-spring-item", "");
    content.appendChild(card2);
    engine.refreshItems();
    expect(mediaQueries).toBeGreaterThan(0);
    engine.destroy();
    cleanup();
  });

  it("shiftOffset 平移位移并同步最大距离，不打断当前速度", async () => {
    const { viewport, content, cleanup } = setup();
    const maxes: number[] = [];
    const engine = createSpringScroll(viewport, content, {
      onScroll: (_offset, maxOffset) => maxes.push(maxOffset),
    });
    engine.scrollTo(-600);
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    const before = engine.getOffset();
    // 虚拟列表长高 800px，并有 40px 尺寸修正
    engine.shiftOffset(40, 2000);
    expect(engine.getOffset()).toBeCloseTo(before - 40, 1);
    expect(engine.getMaxOffset()).toBe(2000);
    expect(maxes.at(-1)).toBe(2000);
    // 惯性仍在：下一帧继续朝原方向运动，没有被清零
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(engine.getOffset()).toBeLessThan(before - 40);
    // 仅同步最大滚动距离时不改变当前位移
    const pos = engine.getOffset();
    engine.shiftOffset(0, 2600);
    expect(engine.getOffset()).toBe(pos);
    expect(engine.getMaxOffset()).toBe(2600);
    engine.destroy();
    cleanup();
  });

  it("新增卡片继承相邻卡片的滞后位移，不把已有卡片压跳", async () => {
    const { viewport, content, cleanup } = setup();
    const makeCard = (top: number) => {
      const card = document.createElement("div");
      card.setAttribute("data-spring-item", "");
      Object.defineProperty(card, "offsetTop", { value: top });
      Object.defineProperty(card, "offsetHeight", { value: 160 });
      content.appendChild(card);
      return card;
    };
    const c1 = makeCard(500);
    const c2 = makeCard(660);
    const engine = createSpringScroll(viewport, content, { stagger: true });
    engine.scrollTo(-600);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    const dOf = (el: HTMLElement) => {
      const m = /translate3d\([^,]+,\s*([-\d.]+)px/.exec(el.style.transform);
      return m ? Number(m[1]) : 0;
    };
    const before = dOf(c2);
    expect(before).toBeGreaterThan(3);
    // 模拟向下滚时新行挂入链尾：若以 d=0 起步，防重叠约束会把 c2 瞬间压到 cap
    const c3 = makeCard(820);
    engine.refreshItems();
    expect(Math.abs(dOf(c3) - before)).toBeLessThan(1);
    expect(dOf(c2)).toBeCloseTo(before, 1);
    expect(c1).toBeTruthy();
    engine.destroy();
    cleanup();
  });

  it("shiftOffset 保留卡片交错状态，不像 scrollTo immediate 那样清零", async () => {
    const { viewport, content, cleanup } = setup();
    const makeCard = (top: number) => {
      const card = document.createElement("div");
      card.setAttribute("data-spring-item", "");
      Object.defineProperty(card, "offsetTop", { value: top });
      Object.defineProperty(card, "offsetHeight", { value: 160 });
      content.appendChild(card);
      return card;
    };
    makeCard(500);
    const c2 = makeCard(660);
    const engine = createSpringScroll(viewport, content, { stagger: true });
    engine.scrollTo(-600);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    const dOf = (el: HTMLElement) => {
      const m = /translate3d\([^,]+,\s*([-\d.]+)px/.exec(el.style.transform);
      return m ? Number(m[1]) : 0;
    };
    const before = dOf(c2);
    expect(before).toBeGreaterThan(3);
    const pos = engine.getOffset();
    engine.shiftOffset(40, 2400);
    expect(engine.getOffset()).toBeCloseTo(pos - 40, 3);
    // 卡片 d 不被重置，紧接着下一帧仍沿原方向收敛
    expect(dOf(c2)).toBeCloseTo(before, 1);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(dOf(c2)).toBeGreaterThan(1);
    // 反例对照：immediate scrollTo 会 resetItems，把交错状态清零
    engine.scrollTo(engine.getOffset(), true);
    expect(dOf(c2)).toBe(0);
    engine.destroy();
    cleanup();
  });

  it("无回弹模式下静止时收拢最大距离，越界位移立即钳制到位", async () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content, { bounce: false });
    engine.shiftOffset(0, 2000);
    engine.scrollTo(-1800, true);
    // 等弹簧与初始 rAF 彻底静止，确保后续不依赖残留帧
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    expect(engine.getOffset()).toBe(-1800);
    // 列表变矮：位移、目标与原始目标都必须立刻落回新边界内
    engine.shiftOffset(0, 1000);
    expect(engine.getMaxOffset()).toBe(1000);
    expect(engine.getOffset()).toBe(-1000);
    // 静止状态不残留常驻帧，后续帧位移保持不变
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(engine.getOffset()).toBe(-1000);
    engine.destroy();
    cleanup();
  });

  it("回弹模式下静止时收拢最大距离，会起帧把越界位移拉回边界", async () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content, { bounce: true });
    engine.shiftOffset(0, 2000);
    engine.scrollTo(-1800, true);
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    engine.shiftOffset(0, 1000);
    expect(engine.getMaxOffset()).toBe(1000);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    expect(engine.getOffset()).toBeGreaterThan(-1010);
    expect(engine.getOffset()).toBeLessThan(-990);
    engine.destroy();
    cleanup();
  });

  it("关闭回弹时，底部修正不会把位移/原始目标推出边界", async () => {
    const { viewport, content, cleanup } = setup();
    const engine = createSpringScroll(viewport, content, { bounce: false });
    engine.shiftOffset(0, 1000);
    engine.scrollTo(-1000, true);
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    // 底部发生尺寸修正：平移后不能停在 -1040 之外，也不能留下越界的 raw 让 tick 永不静止
    engine.shiftOffset(40, 1000);
    expect(engine.getOffset()).toBe(-1000);
    expect(engine.getMaxOffset()).toBe(1000);
    const reported: number[] = [];
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    reported.push(engine.getOffset());
    expect(reported).toEqual([-1000]);
    engine.destroy();
    cleanup();
  });

  it("关闭回弹时，底部修正钳制位移会清掉越界速度，不再冲出边界", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      const engine = createSpringScroll(viewport, content, { bounce: false });
      engine.shiftOffset(0, 1000);
      engine.scrollTo(-900, true);
      engine.scrollTo(-990);
      // 滚到接近底部，此时已有明显的向下速度
      raf.runFrames(12);
      const before = engine.getOffset();
      expect(before).toBeLessThan(-960);
      expect(before).toBeGreaterThan(-1000);
      // 底部尺寸修正把位移推到边界之外：钳制到 -1000 的同时必须清掉速度，
      // 否则后续帧会带着残留速度冲到 -1000 以下再弹回
      engine.shiftOffset(40, 1000);
      expect(engine.getOffset()).toBe(-1000);
      let lowest = engine.getOffset();
      for (let i = 0; i < 30; i++) {
        raf.runFrames(1);
        lowest = Math.min(lowest, engine.getOffset());
      }
      expect(lowest).toBeCloseTo(-1000, 1);
      expect(raf.pending()).toBe(0);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });

  it("shiftOffset 同步平移历史采样，交错滞后不因修正出现跳变", async () => {
    const dOf = (el: HTMLElement) => {
      const m = /translate3d\([^,]+,\s*([-\d.]+)px/.exec(el.style.transform);
      return m ? Number(m[1]) : 0;
    };
    const create = () => {
      const { viewport, content, cleanup } = setup();
      const cards = [500, 660, 820].map((top) => {
        const card = document.createElement("div");
        card.setAttribute("data-spring-item", "");
        let value = top;
        Object.defineProperty(card, "offsetTop", { get: () => value });
        Object.defineProperty(card, "offsetHeight", { value: 160 });
        content.appendChild(card);
        return { card, setTop: (v: number) => (value = v) };
      });
      const engine = createSpringScroll(viewport, content, { stagger: true });
      engine.scrollTo(-400, true);
      engine.scrollTo(-460); // 温和弹簧运动，避免滞后目标被上限饱和
      return {
        engine,
        cards: cards.map((c) => c.card),
        // 模拟上方行变高 delta：后续行整体下移，视觉位置由 shiftOffset 补偿保持不动
        growAbove: (delta: number) => {
          for (const c of cards) c.setTop(c.card.offsetTop + delta);
          engine.refreshItems();
          engine.shiftOffset(delta, 2000);
        },
        cleanup,
      };
    };
    const control = create();
    const shifted = create();
    const step = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    // 两个实例同步跑帧，第 6 帧时给 shifted 注入 30px 尺寸修正
    for (let i = 0; i < 12; i++) {
      await step();
      if (i === 5) shifted.growAbove(30);
    }
    // 修正只是整体平移坐标系，卡片相对位移应与对照组几乎一致
    for (let i = 0; i < control.cards.length; i++) {
      expect(Math.abs(dOf(shifted.cards[i]) - dOf(control.cards[i]))).toBeLessThan(1.5);
    }
    shifted.engine.destroy();
    shifted.cleanup();
    control.engine.destroy();
    control.cleanup();
  });

  it("向上滚动时链头挂入的新卡片继承已有卡片位移", async () => {
    const { viewport, content, cleanup } = setup();
    const makeCard = (top: number) => {
      const card = document.createElement("div");
      card.setAttribute("data-spring-item", "");
      Object.defineProperty(card, "offsetTop", { value: top });
      Object.defineProperty(card, "offsetHeight", { value: 160 });
      content.appendChild(card);
      return card;
    };
    const c1 = makeCard(300);
    makeCard(460);
    const engine = createSpringScroll(viewport, content, { stagger: true });
    engine.scrollTo(-800, true);
    // 从深处向上滚，上方卡片成为尾端，d 为负
    engine.scrollTo(-300);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    const dOf = (el: HTMLElement) => {
      const m = /translate3d\([^,]+,\s*([-\d.]+)px/.exec(el.style.transform);
      return m ? Number(m[1]) : 0;
    };
    const before = dOf(c1);
    expect(before).toBeLessThan(-3);
    // 链头挂入新行：应向后继承 c1 的位移，而不是从 0 突然弹向负值
    const c0 = makeCard(140);
    engine.refreshItems();
    expect(Math.abs(dOf(c0) - before)).toBeLessThan(1);
    expect(dOf(c1)).toBeCloseTo(before, 1);
    engine.destroy();
    cleanup();
  });

  it("卡片直接挂在 content 下也能参与交错", async () => {
    const { viewport, content, cleanup } = setup();
    for (let i = 0; i < 2; i++) {
      const card = document.createElement("div");
      card.setAttribute("data-spring-item", "");
      Object.defineProperty(card, "offsetTop", { value: 500 + i * 200 });
      Object.defineProperty(card, "offsetHeight", { value: 160 });
      content.appendChild(card);
    }
    const engine = createSpringScroll(viewport, content, { stagger: true });
    engine.scrollTo(-600);
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    expect((content.children[1] as HTMLElement).style.transform).toContain("translate3d");
    engine.destroy();
    cleanup();
  });

  it("卡片紧贴（gapBelow=0）小于 minGap 时仍能静止，不被钳成负位移", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      const cards: HTMLElement[] = [];
      for (let i = 0; i < 3; i++) {
        const card = document.createElement("div");
        card.setAttribute("data-spring-item", "");
        Object.defineProperty(card, "offsetTop", { value: 500 + i * 160 });
        Object.defineProperty(card, "offsetHeight", { value: 160 });
        content.appendChild(card);
        cards.push(card);
      }
      const engine = createSpringScroll(viewport, content, { stagger: true });
      engine.scrollTo(-500, true);
      engine.scrollTo(-600);
      raf.runFrames(600);
      // 防重叠上限最多压到 belowD（可用富余为 0），不能变成 belowD - 3 导致永远无法收敛
      expect(raf.pending()).toBe(0);
      expect(cards.map((c) => c.style.transform)).toEqual(["", "", ""]);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });

  it("初始化时 onScroll 只触发一次", () => {
    const { viewport, content, cleanup } = setup();
    const calls: Array<[number, number]> = [];
    const engine = createSpringScroll(viewport, content, {
      onScroll: (offset, maxOffset) => calls.push([offset, maxOffset]),
    });
    expect(calls).toEqual([[0, 1600]]);
    engine.destroy();
    cleanup();
  });

  it("高阻尼下弹簧积分保持稳定，不发散", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      // 显式欧拉阻尼项要求 h·c/m < 2；damping=1000 远超稳定边界，
      // 阻尼走指数衰减后任意阻尼都应保持有限并朝目标收敛
      const engine = createSpringScroll(viewport, content, {
        stiffness: 260,
        damping: 1000,
      });
      engine.scrollTo(-500);
      raf.runFrames(240);
      const offset = engine.getOffset();
      expect(Number.isFinite(offset)).toBe(true);
      // 重度过阻尼：只缓慢逼近，但必须朝目标移动且不越界
      expect(offset).toBeLessThan(0);
      expect(offset).toBeGreaterThanOrEqual(-500);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });

  it("拖拽中尺寸修正同步拖拽基准，下一次 pointermove 不跳回", () => {
    const { viewport, content, cleanup } = setup();
    const raf = stubRaf();
    try {
      const engine = createSpringScroll(viewport, content);
      engine.scrollTo(-100, true);
      const fire = (target: EventTarget, type: string, y: number) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperties(e, {
          pointerId: { value: 1 },
          pointerType: { value: "touch" },
          clientY: { value: y },
          button: { value: 0 },
        });
        target.dispatchEvent(e);
      };
      fire(viewport, "pointerdown", 300);
      // 第一次越过阈值：startY 重定为 250、startRaw = 当前 raw（-100）
      fire(window, "pointermove", 250);
      // 上移 50px → raw = -150
      fire(window, "pointermove", 200);
      // 拖拽中发生 50px 尺寸修正（virtualizer 方向为正，引擎位移向负平移）
      engine.shiftOffset(50, 1600);
      // 指针不动再触发一次 move：必须停在修正后的 raw（-200），不能跳回 -150
      fire(window, "pointermove", 200);
      raf.runFrames(120);
      expect(engine.getOffset()).toBeCloseTo(-200, 0);
      engine.destroy();
    } finally {
      raf.restore();
      cleanup();
    }
  });
});
