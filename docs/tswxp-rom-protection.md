# 泰山五线 ROM 加载保护（2026-11-29，本地）

- 当前版本仍为1.2.76，未部署。只改泰山五线加载，原ROM/核心/玩法/1币50分/钱包与游客五局规则不改。
- 原public/arcade-tswxp/tswxp.zip已移到private/arcade-roms/tswxp.zip作本地源备份，SHA256 e1614867c020459af1ab43850e78ffd5321c77d3cf91b3632141f862f9887aa0，1,828,923字节。服务器使用src/lib/private/tswxp.base64（原字节编码，无加密声明），只由API服务器处理器导入并打入私有Worker包，不需要R2。
- POST /api/arcade-rom 校验Origin、Fetch Metadata和游戏标记；领取120秒HMAC凭证，与HttpOnly SameSite=Strict浏览器会话cookie绑定。GET再次校验签名、有效期及会话；不允许导航、HEAD、跨站请求，不输出CORS放行头，响应no-store。两请求共享ROM_LOAD_LIMIT，每IP每分钟20次；生产绑定由wrangler配置提供。
- 原ZIP从公开发布目录删除，Vite旧地址明确404；Worker也拒绝原路径。assets.run_worker_first覆盖旧ZIP和API路径，避免静态资产优先或HTML回退绕过。
- ROM和核心同时开始下载。保护不会阻止有效玩家或能模拟HTTP请求的脚本获取自己的凭证，不能防浏览器内存提取；针对公开直链、跨站盗链和批量请求增加限制。开发Vite源文件服务不是安全边界，不应公开到公网。

## 验证

- 5项单测通过：匿名加载、会话隔离、到期/篡改拒绝、跨站/导航拒绝、缺密钥/限流/HEAD/旧地址拒绝。
- 实际本地HTTP受保护资源与原ZIP逐字节一致，旧URL404、无会话复制URL403；日志tmp/tswxp-protection-http.json。首次Vite编译冷请求约9秒，预热后一轮约0.9秒（含额外拒绝检查），不代表生产网络速度，也没有原版加载对照基准。
- 浏览器原生核心已正常显示倍数演示画面，全部按钮与钱包初始化完成；未操作生产会员资金。客户端与SSR构建通过，公开构建目录没有tswxp.zip，客户端JS没有ROM的base64内容。
- 相关记录tmp/tswxp-protection-tests.log、tmp/tswxp-protection-build.log、tmp/tswxp-protection-http.json。

## 发布前要求

- 本地.dev.vars已生成ROM_ACCESS_SECRET并被git忽略，不打印/提交密钥。正式发布必须先配置独立强随机Worker secret ROM_ACCESS_SECRET；缺失时API503失败关闭，不回退公开ROM。须保留其他已有secret与绑定。
- 发布包包含当前src（含私有base64），不得把private备份或服务器资源复制到dist/client/public。旧版本发布脚本的绑定一致性核验需将新增ROM_LOAD_LIMIT作为本轮预期新增项，其余现有绑定和推荐码仍逐项保持。部署失败按版本规则恢复；成功后核对旧URL404/API无凭证403及正式浏览器启动。
- 仅本地完成，正式首次请求、iOS/Android及投退币完整长测待后续验收。
