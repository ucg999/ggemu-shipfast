# GitHub 部署

生产站为 Cloudflare Worker `ggemu-shipfast`，GitHub 仓库 `ucg999/ggemu-shipfast`。

本次恢复以最后成功发布的 V1.3.21 独立快照为基线；账号统一签到等未发布功能未纳入。依赖固定为该次实际构建所用版本，使用 npm 与 package-lock.json，禁止用旧 pnpm 锁文件安装。

Cloudflare 构建配置：
- 生产分支：main
- 构建命令：npm run build
- 部署命令：npx wrangler deploy --config dist/server/wrangler.json
- 根目录：/
- 关闭非生产分支预览构建。

修改在 E:/game/ggemu-shipfast 开发。提交上线前，先核对暂存文件，排除本地未发布专项，不得 git add 全部本地目录。部署前按工作区约定同步递增 package.json/package-lock.json；补丁达到100后进位。构建通过后推送 main，由 Cloudflare 构建与部署，检查部署日志及实际流量后才能认定上线。

生产密钥继续保存在 Cloudflare，仓库不提交 .dev.vars、.env、数据库或本地验证资料。Wrangler 的 keep_vars、数据库、Hyperdrive、限流、域名和两个 Cron 触发器保留。public/assets 保留旧版本哈希资源，public/.assetsignore 保留原有资源排除项。

恢复用隔离 worktree：E:/game/tmp/github-production-sync-20261208。原主目录本地改动保持；同步远端后主目录的本地 main 可能落后，禁止直接 reset --hard 或用旧目录全量覆盖线上。

Cloudflare 仓库连接已于2026-12-08恢复，使用现有 game build token，生产 main 自动构建开启。首次发布验证版本 V1.3.22。
