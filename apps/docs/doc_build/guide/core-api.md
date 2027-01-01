> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# core API

`sniperkit-core` 导出 `createSpringScroll`，供非 React 技术栈直接使用：

```ts
import { createSpringScroll } from "sniperkit-core";

const engine = createSpringScroll(viewportEl, contentEl, {
  stiffness: 260,
  stagger: true,
  zoomScale: 1.32,
  onScroll(offset, maxOffset) {
    console.log(offset, maxOffset);
  },
});

engine.scrollTo(-600);
engine.destroy();
```

## createSpringScroll(viewport, content, options?)

| 参数 | 说明 |
| - | - |
| `viewport` | 视口元素：`overflow: hidden`，承接滚轮 / 指针 / 键盘事件 |
| `content` | 内容元素：viewport 的直接子级，整体位移写在其 transform 上；**必须是 `position: relative`**，卡片位置测量依赖 offsetTop 链 |

返回 `SpringScrollInstance`：

| 方法 | 说明 |
| - | - |
| `scrollTo(offset, immediate?)` | 滚到指定位移；`immediate` 跳过动画直接落位 |
| `scrollBy(delta)` | 相对当前位移滚动 |
| `getOffset()` / `getMaxOffset()` | 当前位移 / 最大可滚动距离 |
| `refreshItems()` | 重新收集卡片 / 媒体元素（内容增删后手动调用；引擎内置 MutationObserver 也会自动触发） |
| `resetItems()` | 清零所有卡片偏移与缩放状态 |
| `start()` | 启动动画帧 |
| `update(options)` | 原地合并配置，立即生效，无需重建实例 |
| `destroy()` | 销毁：移除监听、停帧、清理由引擎写入的内联样式 |

## 卡片 / 媒体标记

引擎靠选择器找动画参与元素（可自定义，见配置表）：

- 卡片：`data-spring-item` 属性
- 媒体缩放层：`data-spring-media-inner` 属性（缩放锚点由引擎写入）

不用任何包装组件，直接给普通元素加这两个属性即可接入。
