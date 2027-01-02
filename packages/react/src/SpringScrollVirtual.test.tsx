import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { SpringScrollVirtual, type SpringScrollVirtualRef } from "./SpringScrollVirtual";

// jsdom 没有 ResizeObserver，stub 掉（引擎与 virtualizer 都有缺失保护）
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

describe("SpringScrollVirtual", () => {
  // jsdom 无布局：只给容器 mock 高度，虚拟行保持与 estimateSize 一致，
  // 否则 virtualizer 用行 offsetHeight 覆盖估算值、污染 getTotalSize()
  const mockLayout = (contentHeight = 2000, viewportHeight = 300, rowHeight = 80) => {
    const clientSpy = vi
      .spyOn(Element.prototype, "clientHeight", "get")
      .mockReturnValue(viewportHeight);
    const scrollHeightSpy = vi
      .spyOn(Element.prototype, "scrollHeight", "get")
      .mockReturnValue(contentHeight);
    const offsetSpy = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.hasAttribute("data-index") ? rowHeight : contentHeight;
      });
    return () => {
      clientSpy.mockRestore();
      scrollHeightSpy.mockRestore();
      offsetSpy.mockRestore();
    };
  };

  const stubRaf = () => {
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
    return {
      runFrames(n: number) {
        for (let i = 0; i < n; i++) {
          now += 16.7;
          const cbs = Array.from(queue.values());
          queue.clear();
          for (const cb of cbs) cb(now);
        }
      },
      restore() {
        window.requestAnimationFrame = origRaf;
        window.cancelAnimationFrame = origCancel;
      },
    };
  };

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

  it("尺寸修正带上 adjustments 并立即落位，scrollToIndex 仍走弹簧", () => {
    // jsdom 默认布局尺寸全 0，引擎 maxOffset=0 会把所有目标钳制到 0
    const clientSpy = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(300);
    const offsetSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(2000);
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual ref={ref} count={20} estimateSize={() => 80} height={300}>
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      const virtualizer = ref.current?.getVirtualizer();
      expect(virtualizer).toBeTruthy();
      // 尺寸修正：adjustments 必须计入目标并立即落位，否则 virtualizer 与引擎互相追赶
      virtualizer!.options.scrollToFn(200, { behavior: undefined, adjustments: 15 }, virtualizer!);
      expect(ref.current?.getOffset()).toBe(-215);
      ref.current?.scrollTo(0, true);
      // 普通 scrollToIndex 不传 adjustments，交给弹簧平滑滚动
      virtualizer!.options.scrollToFn(160, { behavior: "auto" }, virtualizer!);
      expect(ref.current?.getOffset()).toBe(0);
    } finally {
      clientSpy.mockRestore();
      offsetSpy.mockRestore();
    }
  });

  it("observeElementOffset 以 isScrolling=false 上报取反后的引擎位移", () => {
    const restore = mockLayout();
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual ref={ref} count={20} estimateSize={() => 80} height={300}>
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      ref.current?.scrollTo(-120, true);
      const virtualizer = ref.current!.getVirtualizer()!;
      const calls: Array<[number, boolean]> = [];
      virtualizer.options.observeElementOffset(virtualizer, (offset, isScrolling) => {
        calls.push([offset, isScrolling]);
      });
      expect(calls.length).toBeGreaterThan(0);
      // viewport 无原生滚动，isScrolling 必须为 false，否则 virtualizer 用
      // scrollHeight/clientHeight(=0) 把正向偏移误判成越界
      expect(calls[0][1]).toBe(false);
      expect(calls[0][0]).toBe(120);
    } finally {
      restore();
    }
  });

  it("引擎初始上限以 virtualizer 总高度为准，并把最新上限传给 onScroll", () => {
    // DOM 高度与虚拟列表总高度（20 × 80 = 1600）故意不一致，验证以 virtualizer 为准
    const restore = mockLayout();
    try {
      const maxes: number[] = [];
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual
          ref={ref}
          count={20}
          estimateSize={() => 80}
          height={300}
          onScroll={(_offset, maxOffset) => maxes.push(maxOffset)}
        >
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      expect(ref.current!.getMaxOffset()).toBe(1300); // 1600 - 300，而非 content.offsetHeight 的 2000 - 300
      ref.current?.scrollTo(-100, true);
      expect(maxes.at(-1)).toBe(1300);
    } finally {
      restore();
    }
  });

  it("尺寸修正走 shiftOffset 保留惯性，并沿用 virtualizer 默认行高补偿策略", async () => {
    const restore = mockLayout();
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual ref={ref} count={20} estimateSize={() => 80} height={300}>
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      const virtualizer = ref.current!.getVirtualizer()!;
      // 不覆盖默认补偿策略：由 virtualizer 区分首次测量（视口上方行补偿）与重测
      // （仅整行在视口上方且非反向滚动时补偿），避免可见行增长时平移画面
      expect(virtualizer.shouldAdjustScrollPositionOnItemSizeChange).toBeUndefined();
      virtualizer.options.scrollToFn(400, { behavior: undefined }, virtualizer);
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      const pos = ref.current!.getOffset();
      expect(pos).toBeLessThan(0);
      expect(pos).toBeGreaterThan(-400);
      // 15px 尺寸修正：立即落位到权威目标 -430，但不打断弹簧惯性
      virtualizer.options.scrollToFn(415, { behavior: undefined, adjustments: 15 }, virtualizer);
      expect(ref.current!.getOffset()).toBeCloseTo(-430, 1);
      expect(ref.current!.getMaxOffset()).toBe(1300);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      expect(ref.current!.getOffset()).toBeLessThan(-430);
    } finally {
      restore();
    }
  });

  it("总高度变化与引擎报告同帧时，onScroll 不会被重入触发两次", () => {
    const restore = mockLayout();
    try {
      const onScroll = vi.fn();
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual
          ref={ref}
          count={20}
          estimateSize={() => 80}
          height={300}
          onScroll={onScroll}
        >
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      const virtualizer = ref.current!.getVirtualizer()!;
      onScroll.mockClear();
      // 第 0 行变高让总高度 1600 → 1610（React 提交 / layout effect 尚未同步上限）
      virtualizer.resizeItem(0, 90);
      // 此时引擎先报告一次滚动：syncMax → shiftOffset → 引擎 report(true) 会同步重入
      ref.current!.scrollTo(-100, true);
      const reports = onScroll.mock.calls.filter(([offset]) => offset === -100);
      expect(reports).toHaveLength(1);
      expect(reports[0][1]).toBe(1310);
    } finally {
      restore();
    }
  });

  it("onScroll 里同步 scrollTo 时，virtualizer 能收到最终偏移", () => {
    const restore = mockLayout();
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      let jumped = false;
      const onScroll = vi.fn((offset: number) => {
        // 用户在回调里同步跳到远端：引擎会同步再 report，重入通知不能丢
        if (offset === -100 && !jumped) {
          jumped = true;
          ref.current!.scrollTo(-800, true);
        }
      });
      render(
        <SpringScrollVirtual
          ref={ref}
          count={20}
          estimateSize={() => 80}
          height={300}
          onScroll={onScroll}
        >
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      const virtualizer = ref.current!.getVirtualizer()!;
      ref.current!.scrollTo(-100, true);
      expect(ref.current!.getOffset()).toBe(-800);
      // virtualizer 偏移是引擎位移的取反；补轮合并后必须落在最终位置
      expect(virtualizer.scrollOffset).toBe(800);
      expect(onScroll.mock.calls.some(([offset]) => offset === -800)).toBe(true);
    } finally {
      restore();
    }
  });

  it("回调里连续同步改偏移超过合并轮数时，virtualizer 仍与引擎最终偏移一致", () => {
    const restore = mockLayout();
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      let armed = false;
      let hops = 0;
      const onScroll = (offset: number) => {
        if (!armed || hops >= 10 || offset <= -1000) return;
        hops++;
        ref.current?.scrollTo(offset - 1, true);
      };
      render(
        <SpringScrollVirtual
          ref={ref}
          count={20}
          estimateSize={() => 80}
          height={300}
          onScroll={onScroll}
        >
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      armed = true;
      ref.current!.scrollTo(-1, true);
      const finalOffset = ref.current!.getOffset();
      // 连续跳步超过合并轮数上限，最终位置由引擎持有
      expect(finalOffset).toBeLessThan(-2);
      expect(ref.current!.getVirtualizer()!.scrollOffset).toBe(-finalOffset);
    } finally {
      restore();
    }
  });

  it("scrollToIndex 经弹簧引擎平滑滚动并落到目标条目", () => {
    const restore = mockLayout();
    const raf = stubRaf();
    try {
      const ref = createRef<SpringScrollVirtualRef>();
      render(
        <SpringScrollVirtual ref={ref} count={20} estimateSize={() => 80} height={300}>
          {() => <div>row</div>}
        </SpringScrollVirtual>,
      );
      ref.current!.scrollToIndex(10, "start");
      raf.runFrames(90);
      // 第 10 条 start = 800，顶部对齐
      expect(ref.current!.getOffset()).toBeCloseTo(-800, 0);
      ref.current!.scrollToIndex(3, "center");
      raf.runFrames(90);
      // 第 3 条 start = 240，80 高在 300 视口内居中：240 + 40 - 150 = 130
      expect(ref.current!.getOffset()).toBeCloseTo(-130, 0);
    } finally {
      raf.restore();
      restore();
    }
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
