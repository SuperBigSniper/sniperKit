import { describe, expect, it } from "vite-plus/test";
import { defaultSpringScrollOptions, resolveOptions } from "./options";

describe("resolveOptions", () => {
  it("未传字段落到默认值", () => {
    const resolved = resolveOptions({});
    expect(resolved.minGap).toBe(3);
    expect(resolved.lag).toBe(140);
    expect(resolved.stagger).toBe(true);
    expect(resolved.stiffness).toBe(260);
    expect(resolved.zoomScale).toBe(1.32);
  });

  it("显式传入 undefined 不覆盖默认值（React 绑定层会把未传 props 以 undefined 带进来）", () => {
    // 模拟 SpringScroll.tsx 的 engineOptions：所有键都存在，未传的值为 undefined
    const engineOptions = {
      stiffness: undefined,
      damping: undefined,
      mass: undefined,
      wheelSpeed: undefined,
      inertia: undefined,
      edgeResistance: undefined,
      drag: true,
      bounce: undefined,
      stagger: true,
      lag: undefined,
      minGap: undefined,
      itemSelector: undefined,
      zoomScale: undefined,
      zoomRange: undefined,
      zoomOffset: undefined,
      zoomBottom: undefined,
      zoomMotion: undefined,
      zoomAnchor: undefined,
      zoomStiffness: undefined,
      zoomDamping: undefined,
      mediaSelector: undefined,
    };
    const resolved = resolveOptions(engineOptions);
    expect(resolved.minGap).toBe(defaultSpringScrollOptions.minGap);
    expect(resolved.lag).toBe(defaultSpringScrollOptions.lag);
    expect(resolved.wheelSpeed).toBe(defaultSpringScrollOptions.wheelSpeed);
    expect(resolved.zoomScale).toBe(defaultSpringScrollOptions.zoomScale);
    expect(resolved.bounce).toBe(defaultSpringScrollOptions.bounce);
    expect(resolved.drag).toBe(true);
    // damping 缺省推导：临界阻尼 ×1.05
    expect(resolved.damping).toBeCloseTo(2 * Math.sqrt(260) * 1.05, 6);
  });

  it("显式传入的具体值正常生效", () => {
    const resolved = resolveOptions({ minGap: 8, lag: 200 });
    expect(resolved.minGap).toBe(8);
    expect(resolved.lag).toBe(200);
  });
});
