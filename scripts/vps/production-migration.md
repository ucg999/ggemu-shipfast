# 正式迁移记录（V1.3.24已切流）

2026-12-09：正式版本1.3.23。独立分支deploy/vps-production基于测试分支；主目录未发布功能不混入。正式发布已成功，当前版本1.3.24。

已确认原Supabase项目ukfgocyopzgnlhmsdlzq的132个会员及55张public表。用户已授权并亲自完成ggemu_vps密码创建；VPS只读连接验证通过。该角色限12连接，仅网站表CRUD/序列权限和专属行访问策略，没有超级用户、BYPASSRLS、创建角色或数据库权限；完成一次性迁移后撤回public schema CREATE。旧postgres密码不变。运行时DDL通过vps-managed-schema核对已有表、索引、列和RLS，缺少迁移时报错停止，不忽略权限错误。Node端共用最多4连接的池，避免每条SQL重连。

Supabase原表和数据已用pg_dump备份（受限账号使用--enable-row-security，专属策略允许全部网站行），备份只存/root，600权限；pg_restore解码校验后执行production-schema-owner.sql，将分享奖励三个时间列扩宽BIGINT，保留原数据。未测试发币或改用户余额。

D1已获用户授权备份，初始SQL约55MB，SHA256为11e00b61c784328d2b01498475b4a35df4d6222d88454193741d9d26b257983d。隔离恢复50张业务表并通过完整性/外键检查。该快照不是最终切流快照；正式启用写入前必须冻结旧站写入、停旧Cron，再导出最终D1并核对各表数量，防止分叉。import-d1.mjs校验来源ID/摘要，拒绝覆盖已有数据库，写入校验标记；生产服务在缺少最终快照时只允许只读预检。

Resend由用户创建独立ggemu-vps-production密钥，仅Sending access及notify.ucg999.com域名；原密钥保留。发件地址recovery@notify.ucg999.com。密钥仅本机私有文件和服务器受限环境文件，不入Git。空收件人校验请求返回422 missing_required_field，未发送邮件。

运行位置计划：ggemuprod用户，/srv/ggemu-production/app，/etc/ggemu-production.env，/var/lib/ggemu-production，127.0.0.1:3302。测试站仍ggemutest/3301/独立测试库。正式环境VPS_ENV=production，预检VPS_READ_ONLY=1，同时Postgres会话强制只读并拒绝HTTP写方法；时长榜预检不执行真实奖励结算。

上线前完成正式Host下接口/资源/数据库核对，独立HTTPS证书、Nginx及每天北京时间04:00维护/05:30奖励任务。旧Worker版本、DNS、构建触发器及Cron需保存以便回退。若切流后回退，须先冻结新写入并处理新D1记录，不能只改DNS。

GitHub保留源码；切换时停用原Cloudflare自动构建，避免推main重新激活旧入口。旧主机未发布功能仍保留。本次迁移保留现有排行榜同步频率；迁移不代表已改成实时排行。

## 2026-12-09 最终切流完成
正式站V1.3.24已接通RackNerd，根域名和www的A记录均192.255.217.190且由Cloudflare代理，www跳转根域名。端到端加密已设Full (strict)。旧Worker不接域名流量、旧Cron已清空、旧GitHub自动构建已停用；原Worker版本和绑定留作回退。
最终D1快照已冻结旧入口后导出，恢复50业务表/209306行并与原D1逐表数量完全一致，SQLite完整性和外键检查通过。原Supabase账号、余额和会话继续使用原库；用户已实际登录确认正常。正式服务已启用写入并开机自启，测试站与其数据继续隔离。
预检14项适配器/迁移/配置检查及真实PostgreSQL三种事务只读探针通过，正式服务器构建通过。正式域名首页显示V1.3.24，主机模式/麻将/排行榜/愿望接口及游戏资源200，原私有ROM ZIP404；不声称已逐款长时间验收或人工发币测试。邮件独立发送权限配置已接好，空请求验证422且没有测试发信。
当前GitHub main仍作为正式源码，VPS发布采用人工拉取/构建/重启，不把推送描述为服务器自动发布。主目录未发布功能不混入。自动续期、日常维护/奖励和备份的最终运行状态以服务器验收记录为准。切流后的任何回退必须处理新增SQLite数据，不能使用过时D1覆盖。
