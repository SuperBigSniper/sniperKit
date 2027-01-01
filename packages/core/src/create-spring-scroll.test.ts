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
});
