"use strict";(self.rspackChunk_sniperkit_docs=self.rspackChunk_sniperkit_docs||[]).push([[6],{Og(e,r,s){s.N(r);var n=s.r("H"),i=s.r("X");function d(e){let r={a:"a",code:"code",h1:"h1",h2:"h2",li:"li",p:"p",pre:"pre",span:"span",strong:"strong",ul:"ul",...i.R(),...e.components};return n.jsxs(n.Fragment,{children:[n.jsxs(r.h1,{id:"介绍",children:[n.jsx(r.a,{className:"rp-header-anchor","aria-hidden":"true",tabIndex:"-1",href:"#介绍",children:"#"}),"介绍"]}),`
`,n.jsxs(r.p,{children:[n.jsx(r.strong,{children:"SniperKit"})," 是一套弹簧滚动交互套件，包含三个能力："]}),`
`,n.jsxs(r.ul,{children:[`
`,n.jsxs(r.li,{children:[n.jsx(r.strong,{children:"弹簧滚动"}),"：滚轮 / 拖拽 / 键盘输入都汇入一根弹簧，位移跟手、到边界停住（可选橡皮筋回弹）"]}),`
`,n.jsxs(r.li,{children:[n.jsx(r.strong,{children:"卡片交错滞后"}),"：沿运动方向前端的卡片先动、后方依次滞后，滚动时卡片间距被拉开，像有东西在前方拽着列表走"]}),`
`,n.jsxs(r.li,{children:[n.jsx(r.strong,{children:"边缘媒体缩放"}),"：卡片滑向上下边缘时内部媒体随滚动速度放大，停手后弹簧回落"]}),`
`]}),`
`,n.jsxs(r.h2,{id:"架构",children:[n.jsx(r.a,{className:"rp-header-anchor","aria-hidden":"true",tabIndex:"-1",href:"#架构",children:"#"}),"架构"]}),`
`,n.jsx(r.pre,{className:"shiki css-variables",style:{backgroundColor:"var(--shiki-background)",color:"var(--shiki-foreground)"},tabIndex:"0",lang:"txt",children:n.jsxs(r.code,{children:[n.jsx(r.span,{className:"line",children:n.jsx(r.span,{children:"sniperkit-core   纯 TypeScript：弹簧物理 / rAF 调度 / 交错滞后 / 缩放状态机"})}),`
`,n.jsx(r.span,{className:"line",children:n.jsx(r.span,{children:"                 不含任何框架代码，直接操作 DOM"})}),`
`,n.jsx(r.span,{className:"line",children:n.jsx(r.span,{children:"sniperkit-react  React 绑定：<SpringScroll> <SpringItem> <SpringMedia>"})}),`
`,n.jsx(r.span,{className:"line",children:n.jsx(r.span,{children:"                 React 19 编写，peerDependencies 兼容 ^18 || ^19"})})]})}),`
`,n.jsx(r.p,{children:"核心逻辑与框架解耦，未来可以加 Vue / Solid 等绑定层，零改动复用 core。"}),`
`,n.jsxs(r.h2,{id:"特性",children:[n.jsx(r.a,{className:"rp-header-anchor","aria-hidden":"true",tabIndex:"-1",href:"#特性",children:"#"}),"特性"]}),`
`,n.jsxs(r.ul,{children:[`
`,n.jsxs(r.li,{children:["所有动画直接写 DOM transform，",n.jsx(r.strong,{children:"不触发 React 重渲染"})]}),`
`,n.jsx(r.li,{children:"半隐式欧拉 + 固定子步长积分，高刚度、掉帧场景下数值稳定"}),`
`,n.jsx(r.li,{children:"每个设计细节都是可调参数：刚度、阻尼、质量、滞后时间、缩放锚点……"}),`
`,n.jsx(r.li,{children:"CSS Modules 类名隔离 + CSS Variables token，覆盖变量即可换肤"}),`
`]}),`
`,n.jsxs(r.h2,{id:"许可",children:[n.jsx(r.a,{className:"rp-header-anchor","aria-hidden":"true",tabIndex:"-1",href:"#许可",children:"#"}),"许可"]}),`
`,n.jsx(r.p,{children:"MIT"})]})}function l(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:{},{wrapper:r}={...i.R(),...e.components};return r?(i.R(),n.jsx(r,{...e,children:n.jsx(d,{...e})})):d(e)}l.__RSPRESS_PAGE_META={},l.__RSPRESS_PAGE_META["guide%2Findex.mdx"]={toc:[{id:"架构",text:"架构",depth:2},{id:"特性",text:"特性",depth:2},{id:"许可",text:"许可",depth:2}],title:"介绍",headingTitle:"介绍",frontmatter:{}},s.d(r,{},{default:l})}}]);