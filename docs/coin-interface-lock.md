# 赚游戏币画面保护

## 2026-11-30 赚游戏币画面手势保护（本地待部署）
用户要求这些游戏画面禁止双击放大与长按保存图片。增强shared/arcade-interface-lock.js/css：禁止画面双击默认缩放及非按钮画面上的双击处理，屏蔽长按上下文菜单、选中和拖图；CSS关闭iOS touch-callout，保留单指滚动。没有拦截touchstart/touchend/pointerdown，押注长按保持；按钮双击只禁止默认缩放、不阻断真实双击动作，金币池双击+100检查通过。输入/文本编辑保留，React离开游戏恢复原viewport和类名，避免锁住首页其它区域。
当前游戏库16个静态入口加65/104/114三份实际内层HTML，共19份均直接加载保护，不等待账号；共用资源版本?v=2。React的扑克王/宝可梦竞技台/红蓝竞技场/幽灵捕手与历史coin-challenge由SiteLayout+useCoinInterfaceLock按路由加载同一实现，库页本身不锁。
4项共享事件/文档矩阵、1项真实React StrictMode/跨游戏/离开恢复、带保护的金钱豹12项钱包、32项游客/PG加载与原锁屏检查，共49项通过；客户端/SSR生产构建通过，19份HTML及共用JS/CSS与本地dist/client逐字节一致。尚未部署，版本1.2.80，真机系统长按菜单仍待手机确认。发布时须连同上一轮金钱豹手机音频/无忙等核心一起带上，资料tmp/coin-interface-lock-20261130。


2026-11-30：本轮修改已随网站V1.2.81发布。线上静态资源与发布包一致，远端绑定保持；验证记录：tmp/game-update-release-1281/verification.json。
