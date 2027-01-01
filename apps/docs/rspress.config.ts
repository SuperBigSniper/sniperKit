import { defineConfig } from "@rspress/core";
import { pluginPreview } from "@rspress/plugin-preview";

export default defineConfig({
  lang: "zh",
  title: "SniperKit",
  icon: "/sniperkit-logo.svg",
  description: "弹簧滚动交互套件 —— 框架无关核心 + React 绑定",
  // GitHub Pages 项目站路径（https://superbigsniper.github.io/sniperKit/）
  base: "/sniperKit/",
  plugins: [pluginPreview()],
  themeConfig: {
    nav: [
      { text: "指南", link: "/guide/" },
      { text: "组件", link: "/components/spring-scroll/" },
      {
        text: "生态",
        items: [
          { text: "sniperkit-core", link: "/guide/core-api/" },
          { text: "GitHub", link: "https://github.com/SuperBigSniper/sniperKit" },
        ],
      },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "指南",
          items: [
            { text: "介绍", link: "/guide/" },
            { text: "快速上手", link: "/guide/getting-started" },
            { text: "主题与暗色模式", link: "/guide/theming" },
            { text: "core API", link: "/guide/core-api" },
          ],
        },
      ],
      "/components/": [
        {
          text: "组件",
          items: [
            { text: "SpringScroll", link: "/components/spring-scroll/" },
            { text: "SpringScrollVirtual", link: "/components/spring-virtual/" },
            { text: "SpringItem", link: "/components/spring-item" },
            { text: "SpringMedia", link: "/components/spring-media" },
          ],
        },
      ],
    },
    socialLinks: [
      { icon: "github", mode: "link", content: "https://github.com/SuperBigSniper/sniperKit" },
    ],
    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © 2027 SniperKit contributors",
    },
  },
});
