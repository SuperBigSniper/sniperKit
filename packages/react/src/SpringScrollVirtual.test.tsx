import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { SpringScrollVirtual, type SpringScrollVirtualRef } from "./SpringScrollVirtual";

// jsdom 没有 ResizeObserver，stub 掉（引擎与 virtualizer 都有缺失保护）
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

describe("SpringScrollVirtual", () => {
  it("渲染视口与占位层，占位高度等于总估算高度", () => {
    render(
      <SpringScrollVirtual count={10} estimateSize={() => 100} height={300} data-testid="vvp">
        {() => <div>row</div>}
      </SpringScrollVirtual>,
    );
    const vp = screen.getByTestId("vvp");
    expect(vp).toBeTruthy();
    // content transform 由引擎写入
    const content = vp.firstElementChild as HTMLElement;
    expect(content.style.transform).toContain("translate3d");
    // 占位层（sizer）由 virtualizer 的 containerRef 直写总高度
    const sizer = content.firstElementChild as HTMLElement;
    expect(sizer.style.height).toBe("1000px");
  });

  it("ref 暴露滚动 API 与 virtualizer 实例", () => {
    const ref = createRef<SpringScrollVirtualRef>();
    render(
      <SpringScrollVirtual ref={ref} count={5} estimateSize={() => 80} height={300}>
        {() => <div>row</div>}
      </SpringScrollVirtual>,
    );
    // jsdom 视口尺寸为 0，virtualizer 渲染 0 条是预期行为；
    // 这里验证 ref API 可用且 virtualizer 实例存在
    expect(ref.current?.getVirtualizer()).toBeTruthy();
    expect(() => ref.current?.scrollToIndex(2)).not.toThrow();
    expect(() => ref.current?.scrollBy(-50)).not.toThrow();
    expect(ref.current?.getOffset()).toBeTypeOf("number");
  });

  it("gap 计入占位层总高度", () => {
    render(
      <SpringScrollVirtual
        count={10}
        estimateSize={() => 100}
        gap={16}
        height={300}
        data-testid="gv"
      >
        {() => <div>row</div>}
      </SpringScrollVirtual>,
    );
    const vp = screen.getByTestId("gv");
    const sizer = (vp.firstElementChild as HTMLElement).firstElementChild as HTMLElement;
    // 10 × 100 + 9 × 16 = 1144
    expect(sizer.style.height).toBe("1144px");
  });

  it("卸载不抛错（引擎与 virtualizer 各自清理）", () => {
    const { unmount } = render(
      <SpringScrollVirtual count={5} estimateSize={() => 80} height={300}>
        {() => <div>row</div>}
      </SpringScrollVirtual>,
    );
    unmount();
  });
});
