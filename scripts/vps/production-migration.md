# 正式迁移记录（尚未切流）

2026-12-09：正式版本1.3.23。独立分支deploy/vps-production基于测试分支；主目录未发布功能不混入。正式发布成功后升级1.3.24。

已确认原Supabase项目ukfgocyopzgnlhmsdlzq的132个会员及55张public表。用户已授权并亲自完成ggemu_vps密码创建；VPS只读连接验证通过。该角色限12连接，仅网站表CRUD/序列权限和专属行访问策略，没有超级用户、BYPASSRLS、创建角色或数据库权限；完成一次性迁移后撤回public schema CREATE。旧postgres密码不变。运行时DDL通过vps-managed-schema核对已有表、索引、列和RLS，缺少迁移时报错停止，不忽略权限错误。Node端共用最多4连接的池，避免每条SQL重连。

Supabase原表和数据已用pg_dump备份（受限账号使用--enable-row-security，专属策略允许全部网站行），备份只存/root，600权限；pg_restore解码校验后执行production-schema-owner.sql，将分享奖励三个时间列扩宽BIGINT，保留原数据。未测试发币或改用户余额。

D1已获用户授权备份，初始SQL约55MB，SHA256为11e00b61c784328d2b01498475b4a35df4d6222d88454193741d9d26b257983d。隔离恢复50张业务表并通过完整性/外键检查。该快照不是最终切流快照；正式启用写入前必须冻结旧站写入、停旧Cron，再导出最终D1并核对各表数量，防止分叉。import-d1.mjs校验来源ID/摘要，拒绝覆盖已有数据库，写入校验标记；生产服务在缺少最终快照时只允许只读预检。

Resend由用户创建独立ggemu-vps-production密钥，仅Sending access及notify.ucg999.com域名；原密钥保留。发件地址recovery@notify.ucg999.com。密钥仅本机私有文件和服务器受限环境文件，不入Git。空收件人校验请求返回422 missing_required_field，未发送邮件。

运行位置计划：ggemuprod用户，/srv/ggemu-production/app，/etc/ggemu-production.env，/var/lib/ggemu-production，127.0.0.1:3302。测试站仍ggemutest/3301/独立测试库。正式环境VPS_ENV=production，预检VPS_READ_ONLY=1，同时Postgres会话强制只读并拒绝HTTP写方法；时长榜预检不执行真实奖励结算。

上线前完成正式Host下接口/资源/数据库核对，独立HTTPS证书、Nginx及每天北京时间04:00维护/05:30奖励任务。旧Worker版本、DNS、构建触发器及Cron需保存以便回退。若切流后回退，须先冻结新写入并处理新D1记录，不能只改DNS。

GitHub保留源码；切换时停用原Cloudflare自动构建，避免推main重新激活旧入口。旧主机未发布功能仍保留。本次迁移保留现有排行榜同步频率；迁移不代表已改成实时排行。
