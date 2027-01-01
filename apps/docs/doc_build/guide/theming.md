> For AI agents: the complete documentation index is available at /llms.txt, the full documentation bundle is available at /llms-full.txt.

# 主题与暗色模式

组件的视觉面全部收敛为三个 CSS Variables token（定义在 `styles.css` 的 `:root` 上）：

| Token | 默认值 | 说明 |
| - | - | - |
| `--snk-viewport-bg` | `transparent` | 滚动视口背景 |
| `--snk-focus-ring-color` | `rgba(59, 130, 246, 0.55)` | 视口键盘焦点描边颜色 |
| `--snk-media-radius` | `0px` | 媒体裁切框默认圆角 |

## 覆盖 token

```css
/* 全局换肤 */
:root {
  --snk-media-radius: 16px;
  --snk-focus-ring-color: rgba(16, 185, 129, 0.7);
}

/* 局部换肤：只影响某个容器内的组件 */
.card-area {
  --snk-viewport-bg: #f8fafc;
  --snk-media-radius: 24px;
}
```

## 暗色模式

`styles.css` 内置了 `prefers-color-scheme: dark` 的默认适配（仅焦点描边颜色略有差异）。
如果你的暗色方案走 class 切换，直接在根容器上覆盖即可：

```css
.dark {
  --snk-focus-ring-color: rgba(96, 165, 250, 0.7);
}
```

## 类名隔离

组件类名经 CSS Modules 哈希（如 `SpringScroll-module__viewport__2qXz9`），
不会污染也不受污染。卡片、媒体内容上的 `className` 由你自己传入，照常生效。
