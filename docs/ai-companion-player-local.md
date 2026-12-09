# 玩家自带本地智能语音试玩（2026-12-04）

用户确认先试玩家自行连接本地软件，网站提供人物陪玩选择，不接收费云端推理。本轮仅本地开发，package/package-lock保留1.2.97，不部署、不生成小工具ZIP，不开通外部收费服务。

## 行为

- 街机库和游戏内继续选择小美、丧彪、智能体1号及原生P位。选择与激活使用本页sessionStorage，不再调用网站 `/api/ai-companion`，游客也能选择。人物性格和近期本机记忆保留，不宣称模型自训练。
- 新邀请标记 `source:player-local-v1`。游戏端独立检查10款游戏、可用P位、已知人物和去重；旧服务端邀请不自动恢复或收费。原生游戏外面投币、每位进场/续关消耗1游戏内余币的规则保持，不增加账号币或语音服务费用。旧服务端账本和API实现保留但客户端不调用，生产推理接口原本关闭的状态保持。
- 默认关闭语音，不扫描本地端口。人物可以无声进场。“本地智能语音”配置、明确纯本地确认和试听均由用户操作，设置保存在本站浏览器。配置关闭/错误/超时没有云端回退。
- 本地助手：直接请求用户设定的loopback地址 `/speak` 和可选 `/transcribe`，兼容已有本机Qwen/Kokoro/Vosk助手；模型与音频不经网站服务器。
- 自定义本地接口：聊天 `/chat/completions`、合成 `/audio/speech`、可选识别 `/audio/transcriptions`，基地址包含 `/v1`。语音识别未配置时麦克风按钮禁用，游戏面板提供文字输入。已验证兼容协议，不等于所有第三方软件/模型都实测通过；模型、音色ID需与玩家软件一致。
- 地址限HTTP(S) localhost或127.0.0.1，不允许公网/LAN、URL凭据、查询参数和重定向，不提供云API密钥输入。配置拒绝cloud模型名称；仍需玩家关闭本地软件内部的云转发（Ollama参考 `OLLAMA_NO_CLOUD=1`），网站不能审计玩家软件内部行为。
- 浏览器用CORS、credentials=omit、no-referrer、redirect=error、loopback目标请求。公开页面如浏览器loopback权限为prompt，首次须主动点击测试；被拒绝时提示处理，不不断自动弹权限。仅multiplayer页面CSP增加两个loopback来源，首页及其他SSR页面保持旧策略。游戏静态页仍沿用已有麦克风策略，实际授予以浏览器为准。
- 自定义接口声音缓存为8份内存和私有IndexedDB（最多32份/约24M base64字符/30天），摘要键包含接口、模型、人物、音色和台词。跨文档可复用声音，不缓存聊天模型的推理答案。助手模式沿用其已有私有磁盘缓存。近期聊天只写本站本机记忆，录音不在网站服务端保存。
- 原临时8898公网试听进程和该通道SSH已停止。独立8897本地模型仍运行，用于本次试玩；帮助脚本CORS仅增加正式ucg999两个明确来源，未绑定公网。后续需要重新启动助手才能载入新允许列表。

## 试玩

入口 `http://localhost:3000/zh-CN/multiplayer?companion=1&game=dino`。在“本地智能语音”中选择“本地陪玩助手”，地址 `http://127.0.0.1:8897`，确认使用纯本地模型，保存后点“测试声音”或“测试智能对话”，再选好人物进入。

电脑端先验收。手机loopback地址指手机本身，不代表另一台电脑；手机没有相应本地服务时可以保留人物并关闭声音。浏览器系统语音和云API均未新增接入。玩家的本机运行仍消耗本机CPU/内存，不把没有云API收费称为没有任何设备或网站成本。

玩家连接说明也位于 `public/shared/ai-companion/local-guide.html`，引用Ollama本地/禁云/跨域说明及Kokoro-FastAPI项目。公开部署需要另行用户指令和部署前检查。

## 验证

记录在 `tmp/ai-player-local-20261204`。

- `unit.log`：8项本机连接/地址/禁云/失败不回退/语音识别/取消/公开页面权限守卫测试，以及8项原钱包/余币兼容测试，共16项通过。
- 作用域TypeScript通过；`build.log`客户端/SSR构建通过。没有修改ROM、核心、角色控制源码或小工具包。
- `browser-checks.json`：390手机人物页无溢出，未配置声音的游客能选择进入；1280电脑配置重载保持，真实Qwen生成/Kokoro发声直连8897，浏览器AudioContext=running且PCM非零。由真实选人页进入街霸，原生1P和语音席位恰好消耗已投入的2枚余币，名字小美/语音正确。全程网站AI请求为0，pageerror为0。截图mobile-off.png、desktop-connected.png。
- `openai-checks.json`：隔离本机HTTP兼容协议夹具实际跨域请求、真实WAV解码、识别FormData及缓存跨新文档恢复；两次聊天仅一次TTS，关闭后零模型请求。另用真实已安装Vosk验证浏览器麦克风相同16k编码的音频直接识别。OpenAI协议夹具不冒充第三方模型实际运行。
- 首次UI直连被原站点CSP拦截，已限定只在multiplayer放行上述两个本机来源，回归通过；旧失败证据before-csp-fix.json。真实HTTPS公开站点的浏览器授权、不同手机及第三方软件组合仍待部署后验收，不能将localhost验证视为全平台通过。

## 设置内置教程增补（2026-12-04）

用户要求将几种免费本地连接教程直接内置设置。`public/shared/ai-companion-local-guides.js` 在选人页和10款游戏的“本地智能语音”设置中共用，默认折叠，包含三套完整组合：Ollama＋Kokoro、LM Studio＋Kokoro、Ollama＋Speaches（含可选中文识别）。旧单独教程页改为读取同一份内容，不另外维护一份容易过期的文本；保留已运行兼容助手8897的连接说明。

每套写明官网安装入口、模型下载、本机运行、禁云和跨域、模型/音色ID、保存测试以及下次重启方法，提供命令复制。Docker命令只发布127.0.0.1端口，跨域来源通过env文件设置，避免Windows终端直接传JSON参数的引号差异；没有在用户电脑执行教程的安装命令。地址预填仅改变表单、取消纯本地确认，不保存/连接/下载/安装，也不会覆盖现有已保存配置；玩家仍需检查实际模型后明确确认。LM Studio模型ID为提示文字，必须替换；Kokoro 1.0用zf_xiaobei/zm_yunjian/zm_yunxi，并说明与1.1中文音色不同。常见问题覆盖软件未启动、权限/CORS、401/403、模型不存在、只发声不聊天、手机loopback、慢或占资源及重进。

按2026-12-04官方资料核对：

- Ollama安装/模型：https://ollama.com/download、https://ollama.com/library/qwen2.5:3b；禁云、绑定和跨域：https://docs.ollama.com/faq。
- Kokoro镜像/接口：https://github.com/remsky/Kokoro-FastAPI；CORS环境配置：https://github.com/remsky/Kokoro-FastAPI/blob/master/docs/configuration.md；1.0中文音色：https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md。
- LM Studio本地服务与CORS：https://lmstudio.ai/docs/developer/core/server、https://lmstudio.ai/docs/developer/core/server/settings。
- Speaches CPU安装、模型下载与语音接口：https://speaches.ai/installation/、https://speaches.ai/usage/model-discovery/、https://speaches.ai/usage/text-to-speech/、https://speaches.ai/usage/speech-to-text/；ALLOW_ORIGINS/WHISPER配置按官方config.py核对。

`tmp/ai-local-guides-20261204/checks.json` 验证320/390/1280宽度无溢出，三套预填字段和未保存/未确认状态正确，复制保留换行/引号（在隔离浏览器用模拟剪贴板检查，没有改用户剪贴板），单独教程和真实恐龙游戏设置共用，打开/复制/预填均零推理请求、零pageerror。手机截图已检查。语法、作用域类型和客户端/SSR构建通过（同目录build.log）。本轮是教程和表单便捷填写更新，未下载/安装三套第三方软件，不将文档核对和UI验证当作三套实际安装性能验收。仍1.2.97、本地未部署。

## 正式发布与兼容复验（2026-12-04）

上述玩家本地陪玩和内置教程已随 V1.2.98 发布，V1.2.99 修复正式站静态 HTML 自动规范化为目录地址导致选人失效的问题，并将空会员身份统一为 guest-local，保持游客人物选择；真实换账号/注销仍结束原会话。十款页面和 settings/runtime 使用 v10 缓存标签，没有新增账号读取或轮询。

正式站390/1280首页、免费选人后进入真实恐龙页面并跨周期保持active、十款原生加载后的设置默认off/三套教程、独立教程页全部通过；网站AI/本地模型请求、页面异常和资源失败均为0，所有非读请求均拦截，未使用生产资金。证据：E:/game/tmp/jzcf-analysis-20261203/binary-review/companion-production-smoke-20261204/checks.json（allPassed=true）。玩家第三方模型的实际安装、HTTPS权限和真机麦克风仍依赖其本机配置，本次未声称所有第三方模型组合已经实机验收。


## 一键安装与简约界面本地增补（2026-12-04）

用户要求玩家只点安装，不展示复杂选项。已制作原生Windows x64单EXE试玩安装器，输出E:/game/output/AI陪玩/Windows一键安装试玩版-20261204/陪玩助手-一键安装.exe。当前用户目录安装、桌面快捷方式、无控制台后台运行/托盘退出、进程Job清理；保留原三声音/聊天/识别模型，无额外下载。安装器LOCAL_TRIAL默认打开localhost:3000的multiplayer?companion=1&localAssistant=1，只供本机试玩；正式发行须切正式站并同步网站版本，未公开上传。

mountLocalSettings玩家表单改语音开关，安装器入口隐藏额外开关，在选好进入的真实点击中连接固定本机助手并保存；不在挂载时扫描，失败不启用，无云回退。保留底层自定义协议和旧已保存配置；原独立教程仍在，主流程移除。31项相关测试、390/1280真实浏览器与客户端SSR构建通过，原生安装/无窗口启动/退出清理及快捷方式记录见输出校验摘要、测试资料。仅本地，package/lock仍1.2.99，不部署不改ROM或冻结模板。

## 官方模型下载与三步接入（2026-12-04，覆盖整合安装包方向）

用户最新决定：玩家从软件官方/模型作者发布渠道下载，网站只提供连接；暂停整合安装包分发，不继续此前被叫停的发布。历史ZIP/EXE保留，本轮无上传、无R2开通、无部署，主目录package/lock仍1.2.99。

玩家页面现在为“让搭子开口说话”：1下载模型、2启动软件、3连接试玩。主路径收为Ollama＋Qwen2.5 3B＋Kokoro，直接链接Ollama官方下载/模型库、Kokoro作者Hugging Face发布页、Kokoro-FastAPI项目及Docker官方安装文档。说明声音程序会下载所需模型，无需重复手动下载，不把开源适配项目称为模型作者官方客户端。启动命令按需展开并可复制，网站不执行命令或自动下载/安装。原多方案完整教程留在高级入口，步骤尾部已同步新界面。

地址/模型/音色隐藏在“已经装好其他软件？”下，默认预填Kokoro 1.0的中文音色。点击“连接并试听”才请求本机聊天与合成并播放，成功后保存，失败/停止不自动启用；页面挂载、下载/启动步骤切换均零模型请求。关语音、取消、后台/离开停止及旧已保存配置保留。推荐方案仅文字对话并发声，开麦需另接识别，不声称默认具备。移除installer localAssistant参数的强制8897连接与隐藏开关逻辑，旧参数不会自动访问或阻断进入。

验证：31项相关本机接入/兼容/钱包测试通过。E:/game/tmp/companion-official-guided-20261204/checks.json记录390/1280真实Edge页面、官方链接、无整合包入口/默认隐藏字段、零自动请求、聊天后合成及浏览器真实解码非零PCM、成功持久化/关闭、失败不启用、无溢出/pageerror通过。聊天/语音接口为独立兼容夹具，不冒充新装Ollama/Docker实机验收。构建日志E:/game/tmp/companion-official-guided-build.log，单元日志同级companion-official-guided-unit.log；未安装新软件或下载模型。


## V1.2.100 正式发布（2026-12-04）

用户再次确认更新后，当前三步引导已上线：https://ucg999.com/zh-CN/multiplayer?companion=1 。Worker 089ca21e-ad89-41bc-9a54-5611c38af1ad，100%流量；package/package-lock均1.2.100，一次成功部署增加一次补丁号。发布快照从主目录1.2.99取19项指定源码/缓存变更，未从旧游戏或网站副本覆盖。

31项相关单元测试、客户端SSR构建通过。65个新/变更资源线上SHA一致；390/1280真实Edge正式站官方链接、三步骤、默认高级折叠、无安装包入口、零本机模型自动请求/页面异常通过，检查时拦截了全部非读站内请求，未操作生产资金。17项原绑定与两cron保持；历史编译资源保留。证据tmp/companion-guided-release-1300的release-result.json、verify.json、live-assets-verification.json、production-checks.json。

正式发布只包含接入引导，不上传模型/历史整合包，不开通R2。模型从第三方官方/作者渠道下载；本次未在用户机器安装Ollama/Docker或下载新模型。上方“未部署/暂停”均为发布前记录，当前状态以本节为准。


## 千问本地语音 V1.3.0（2026-12-04，已上线）

新增Kokoro/千问本地语音选择，切换时只预填地址、模型、音色，不自动保存或发请求；Kokoro原流程保留。Qwen采用官方固定音色CustomVoice 1.7B，默认本机8091/v1，serena/dylan/uncle_fu；请求带language=Chinese及WAV格式，声音缓存按引擎/语言隔离。成功聊天并解码播放后才保存；连接失败保留原方案。

下载/启动说明链接Qwen官方项目、ModelScope/Hugging Face作者模型页、vLLM-Omni官方服务说明。服务示例只绑定127.0.0.1，明确来源CORS；Linux/Python3.12/兼容GPU条件及Windows先准备WSL2写明。只是本地语音，聊天仍需聊天程序，识别另接；智能体不额外添加机器人音效。网站不托管模型、不下载权重、不调用云语音、不收API密钥。

32相关测试、390/1280独立兼容接口夹具、浏览器解码/切换/重进/失败保护/Kokoro回归及客户端SSR构建通过；没有安装真实Qwen语音模型或做GPU发声/性能实测，不能把夹具音频称为千问生成声音。

发布Worker d66e644d-a990-42c3-b9c1-3993ae199874，100%流量，package/lock从1.2.100按规则升1.3.0。63项线上资源SHA、390/1280正式站选项/官方下载/命令/高级折叠/零自动模型请求通过；非读请求被拦截，未动生产资金。17项既有绑定和两cron保持，历史资源保留。

并行工作区出现另一批游戏变更：本轮以当前线上V1.2.100快照构建独立发布副本，只叠加主目录本轮16项已核验文件；23项其他游戏变动未打包且未覆盖/回退主目录，保持待其自己的验收与发布。记录tmp/qwen-local-release-130/unrelated-changes-excluded.json。完整证据在该发布目录及E:/game/tmp/companion-qwen-local-20261204。


## 自动陪玩语音 V1.3.2（2026-12-04，已部署，正式站验收被限额阻断）

默认免安装预设语音，根据可确认的游戏事件选台词，无聊天、文字输入或麦克风入口。3位人物共90段MP3，合计1,954,368字节，按需加载；旧用户主动关闭语音的设置继续生效。邀请和游戏币逻辑保留。

可选折叠区提供Qwen2.5 0.5B本机即兴解说：官方模型约398MB，运行软件另计。默认本机离线中文系统音色，另可配置已有Kokoro/千问声音服务；成功试听才启用。服务失败或8秒超时回退预设，主动取消/关闭不补播。无离线中文音色保持预设；要求主动短句、不等玩家回复，不编造未知战况。网站不托管模型或运行推理。

40项测试与客户端/SSR构建通过；90段真实MP3解码及非零波形、390/1280本地界面、真实runtime播放/关闭生命周期、接口模拟升级保存和失败回退通过。真实小模型推理、系统音色实机效果未验收；系统语音不保证进入页面录像，发布前检查成片。

Worker e3440041-e554-4340-9e76-2111420cf91a 已成功部署100%，远端17绑定与两cron保持。package/lock同步保留1.3.2；以已部署V1.3.1快照叠加109项指定文件，保留前版编译资源和主目录其它工作。没有模型/安装包上传，没有生产资金操作。

正式站请求返回Cloudflare HTTP429 / Error1027：owner has reached their plan limits（账户套餐限额）。线上资源SHA及手机/电脑播放验收因此未通过，不能记作正式站验收成功；原站页面同样受阻，不以回滚代码或再次发版消耗版本号。未自动购买/升级套餐，需额度恢复或用户另行决定套餐后，继续同一V1.3.2线上核验。证据tmp/auto-voice-release-132/public-blocker.json、verify.json、deploy.log及本地校验。
