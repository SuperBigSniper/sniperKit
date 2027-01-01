import { describe, expect, it } from "vitest";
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
});
