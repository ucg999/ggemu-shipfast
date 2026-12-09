# 街机1P身份与账号币支付（2026-12-03）

本轮只更新已有9款街机陪玩相关页面，未部署、不自行升版本，主目录1.2.96保持。

- 1P优先显示当前登录账号displayName，空时回退username；未登录固定显示「游客」，不再使用排行榜昵称、随机游客编号或平台旧名。
- shared/arcade-player-identity.js复用现有member-access及小时缓存，一次身份读取，订阅登录/退出/账号切换事件；游戏帧循环只读本机名称，不轮询账户。
- 普通CPS1与恐龙无双顶部名称、雷电的整币身份快照、鲛鲛鲛身份和斗神光辉名字均接同一身份源。旧头像和陪玩身份不改。
- 邀请/续关文案明确为账号币，客户端显式source=member。服务端仍只操作members.coin_balance；显式browser/guest/mixed来源请求拒绝且不扣币，旧未带source的凭据仍按账号币兼容，不回退浏览币。
- 真人1P原投币规则没有修改；游客能玩原有游戏，但不能用游客浏览币购买陪玩。陪玩仍仅本地模拟账号开放，生产收费关闭。

验证集中在tmp/ai-player-identity-20261203：identity-browser-checks.json覆盖9款名称渲染（CPS1 DOM及各专用身份提供器）、登录、退出为游客、切换账号及username回退，事件更新不增加账户读取；检查使用隔离原生状态夹具，不声称又完成了9款自然通关。

wallet-tests.log共7项真实SQLite事务检查，包括来源拒绝且余额不变；finder-browser-checks.json和renew-browser-checks.json验证界面账号币文案、客户端member来源、浏览币99999/账号币0仍不能邀请及不足提示、续关member来源。费用API使用隔离夹具，不触真实资金。

严格限定本轮源的类型检查及正式客户端/SSR构建通过，见types-scoped.log、build.log。新的身份读取未增加分钟轮询，仍复用原小时缓存。
