# RackNerd 独立测试站

正式站运维请阅读 [production-migration.md](./production-migration.md)。下列初始化和测试账号命令仅适用于独立测试站，正式环境会拒绝执行。

地址：https://test.ucg999.com 。GitHub 分支 `deploy/vps-test`，基于正式版本 1.3.23。此分支不触发正式站 main 的 Cloudflare 发布，测试部署不增加正式版本号。

Node 24 使用原生 SQLite 和 D1 兼容适配器，数据库独立，未接入生产会员、资金、邮件服务或 Cloudflare 数据绑定。测试账号 `vpstest` 的密码和签名密钥只保存在服务器受限环境文件及本机私有凭据文件，不提交 Git。

## 运行位置

- 源码：`/srv/ggemu-test/app`，低权限用户 `ggemutest`
- 数据：`/var/lib/ggemu-test/test.sqlite`，目录权限 700
- 环境：`/etc/ggemu-test.env`，权限 640，root:ggemutest
- 服务：`ggemu-test.service`，仅监听 `127.0.0.1:3301`
- Nginx：`/etc/nginx/sites-available/ggemu-test`
- HTTPS：Certbot 管理 `test.ucg999.com`，`certbot.timer` 自动续期

## 后续更新

在此分支提交并推送后，在服务器以 root 执行：

```bash
cd /srv/ggemu-test/app
runuser -u ggemutest -- git pull --ff-only
runuser -u ggemutest -- env HOME=/srv/ggemu-test npm ci --include=dev --no-audit --no-fund
runuser -u ggemutest -- env HOME=/srv/ggemu-test VPS_SITE_ORIGIN=https://test.ucg999.com npm run build:vps
set -a
source /etc/ggemu-test.env
set +a
runuser -u ggemutest --preserve-environment -- node scripts/vps/migrate.mjs
systemctl restart ggemu-test
curl --retry 5 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:3301/__health
```

更新前备份数据库应使用 SQLite 在线备份 API，不能只复制仍在运行的主文件而遗漏 WAL。`seed.mjs` 只在账号不存在时创建测试账号，不重置余额或密码。

## Nginx 必须保留的规则

静态文件由 `dist/client` 提供，其他路径反代 Node。根目录应显式 `location = / { return 302 /zh-CN; }`，防止 `try_files $uri/` 命中目录导致 403。`/robots.txt` 返回 `User-agent: *` 和 `Disallow: /`，全站加 `X-Robots-Tag: noindex, nofollow`。保留原私有 ROM ZIP、实验核心和隐藏文件的拒绝规则；kof97-boss 预压缩 ROM 保留 gzip 编码标头。

测试站当前使用 DNS only 记录直连 VPS。主站域名及生产数据库不切换。此环境没有 Cloudflare Worker 的计划任务执行器，也未配置真实邮件发送；长期游戏进程、平台服务及全部游戏尚需逐项试玩验收。
