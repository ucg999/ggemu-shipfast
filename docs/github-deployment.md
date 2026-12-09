# 网站发布约定（2026-12-09）

网站的测试部署和正式部署均须先提交并推送至 GitHub。测试服务器从 deploy/vps-test 拉取已推送的提交并构建，供用户在 https://test.ucg999.com 查看。用户明确确认上线后，再将审核通过的产品改动提交至 main，由正式服务器拉取并构建。禁止从本机上传源码或构建包直接部署。

邮箱登录候选版已从正式站撤回，正式站恢复 V1.3.26，待用户在测试站查看。

# GitHub 与服务器部署

正式网站 https://ucg999.com 已于2026-12-09迁至RackNerd，V1.3.24；GitHub仓库仍为ucg999/ggemu-shipfast，正式源码保存在main。测试站https://test.ucg999.com保持独立。

生产服务：ggemu-production.service，用户ggemuprod，源码/srv/ggemu-production/app，127.0.0.1:3302，Nginx负责HTTPS和静态资源。私密配置/etc/ggemu-production.env；账号和余额继续使用原Supabase，原Cloudflare D1历史记录已校验迁到/var/lib/ggemu-production/leaderboard.sqlite，正式启用后此文件是游戏/榜单数据的当前来源，不能再次用旧D1快照覆盖。

旧Cloudflare Worker版本和绑定保留用于回退，但自定义域名、Cron和GitHub自动构建已停用。wrangler.jsonc的routes/crons为空，避免误发布重新接管正式域名或重复运行奖励任务。不要默认运行Wrangler发布。

当前VPS由人工执行发布：先在E:/game/ggemu-shipfast选择性提交已确认的修改并按约定增加package/package-lock版本，验证后推GitHub main，再安排服务器拉取、安装锁定依赖、build:vps和scripts/vps/build-jobs.mjs，检查服务和静态资源后重启。现阶段GitHub推送不会自动部署到VPS。源码或数据库结构有更新时，先在测试环境验证；表结构由项目管理员显式迁移，运行账号不拥有旧表DDL权限。

维护任务在北京时间04:00执行，日榜奖励在05:30执行；由systemd timers负责，保留原幂等规则。每天03:30分别备份SQLite和Supabase public数据，保留7天在/var/backups/ggemu-production，另存SHA256清单。当前为同机备份，灾难恢复仍需将备份另存到其他设备。HTTPS由Certbot webroot方式自动续期。

完整迁移说明见scripts/vps/production-migration.md。切流后回退必须先冻结新写入并处理新增榜单数据，不能只改DNS；Supabase仍为原库。账号统一签到等主目录未发布改动保留，不因本次迁移自动上线。

## V1.3.25 网站访问统计

站长面板打开后立即读取最近10分钟活跃、本日和本月访客。访问记录写入后通知可见面板更新，同一浏览器每天和每月分别去重；空闲时最多15秒重新核对活动过期和北京时间日期切换。两个小时缓存均跳过统计接口。该版沿用现有数据库结构。

## V1.3.26 首页主机模式

首页主机选择器按平台抽取游戏视频，静音播放后轮换。服务端和浏览器最多缓存候选列表24小时，切换时只加载当前视频；无可播放视频的平台使用本平台游戏封面。
