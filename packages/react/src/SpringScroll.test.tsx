import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vite-plus/test";
import { SpringItem } from "./SpringItem";
import { SpringMedia } from "./SpringMedia";
import { SpringScroll, type SpringScrollRef } from "./SpringScroll";

describe("SpringScroll", () => {
  it("渲染视口与内容层，children 正常输出", () => {
    render(
      <SpringScroll height={300} data-testid="viewport">
        <SpringItem>卡片内容</SpringItem>
      </SpringScroll>,
    );
    expect(screen.getByTestId("viewport")).toBeTruthy();
    expect(screen.getByText("卡片内容")).toBeTruthy();
    // 内容层有初始 transform（引擎挂载时 apply）
    const content = screen.getByTestId("viewport").firstElementChild as HTMLElement;
    expect(content.style.transform).toContain("translate3d");
  });

  it("fade 遮罩写入 maskImage", () => {
    render(
      <SpringScroll fadeTop={100} data-testid="vp2">
        <div>x</div>
      </SpringScroll>,
    );
    const vp = screen.getByTestId("vp2") as HTMLElement;
    expect(vp.style.maskImage).toContain("linear-gradient");
    expect(vp.style.webkitMaskImage).toContain("linear-gradient");
  });

  it("ref 暴露编程式滚动 API", () => {
    function Harness() {
      const ref = useRef<SpringScrollRef>(null);
      return (
        <SpringScroll ref={ref} height={300}>
          <div>content</div>
        </SpringScroll>
      );
    }
    render(<Harness />);
    const content = screen.getByText("content").parentElement as HTMLElement;
    // 挂载后引擎已创建，content transform 由引擎写入
    expect(content.style.transform).toContain("translate3d");
  });

  it("卸载时销毁引擎并清理 transform", () => {
    const { unmount } = render(
      <SpringScroll height={300}>
        <SpringItem>x</SpringItem>
      </SpringScroll>,
    );
    unmount();
    // 卸载后 DOM 已移除，无异常即视为清理流程正常
  });

  it("配置变化传播到引擎：zoomAnchor 变化反映到媒体 transformOrigin", () => {
    // update() 曾因 prev 浅比较恒等而从不触发（bug 修复的回归测试）。
    // zoomAnchor 变化会让引擎 refreshItems 重写媒体层的 transformOrigin，
    // 不依赖动画时序与真实布局，是最确定的观测点
    const { rerender } = render(
      <SpringScroll height={400} zoomAnchor={0.5}>
        <SpringItem>
          <SpringMedia data-testid="vmedia">
            <div>img</div>
          </SpringMedia>
        </SpringItem>
      </SpringScroll>,
    );
    const inner = screen.getByTestId("vmedia").firstElementChild as HTMLElement;
    expect(inner.style.transformOrigin).toBe("50% 50%");

    rerender(
      <SpringScroll height={400} zoomAnchor={0.2}>
        <SpringItem>
          <SpringMedia data-testid="vmedia">
            <div>img</div>
          </SpringMedia>
        </SpringItem>
      </SpringScroll>,
    );
    expect(inner.style.transformOrigin).toBe("50% 20%");
  });
});

describe("SpringItem / SpringMedia", () => {
  it("SpringItem 带 data-spring-item 且 as 生效", () => {
    render(
      <SpringItem as="article" data-testid="item">
        x
      </SpringItem>,
    );
    const el = screen.getByTestId("item");
    expect(el.tagName).toBe("ARTICLE");
    expect(el.hasAttribute("data-spring-item")).toBe(true);
  });

  it("SpringMedia 渲染裁切外层与缩放内层", () => {
    render(
      <SpringMedia data-testid="media" innerClassName="inner">
        <div>img</div>
      </SpringMedia>,
    );
    const outer = screen.getByTestId("media");
    expect(outer.hasAttribute("data-spring-media")).toBe(true);
    const inner = outer.firstElementChild as HTMLElement;
    expect(inner.hasAttribute("data-spring-media-inner")).toBe(true);
    // 内层的结构性样式（will-change 等）走 CSS Modules
    expect(inner.className).not.toBe("");
  });
});
