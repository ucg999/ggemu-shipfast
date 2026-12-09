# 街机AI陪玩语音对话 · 本地试玩（2026-12-03）

沿用现有9款街机陪玩、小美/丧彪/智能体1号、本局收费和进场门禁。新增按住说话、松手发送，AI按选中的身份回应。聊天不额外扣币，不执行充值、投币或任何账户命令。本轮未部署、未升版本，主目录并行发布所保留的1.2.96不回退。

## 使用

2026-12-03随性闲聊、重复过滤及基础打法提示的后续说明见[陪玩随性聊天与基础打法](./ai-companion-free-talk.md)，仍为本地试玩。

先邀请陪玩。电脑左侧摇杆下方新增「按住和小美说话」，手机在功能区显示；陪玩设置里也能分别对每位按住说话。第一次使用需允许浏览器麦克风；如果在权限弹窗出现时已松手，允许后再按住即可。最长15秒，松手即停麦，再识别并回应。可继续按住说话打断正在播的回应。

依然只播AI声音，不显示玩家转写或AI对白字幕；麦克风状态与错误属于操作提示。拒绝权限、没有声音、识别/生成失败均可重试；切后台、失焦、关闭游戏或关闭陪玩语音会取消录音并停止麦克风轨道。录音只在主动按住期间采集，不自动常开，不保存原始录音。最近4轮成功播放的聊天文本按账号+陪玩身份保存在本机，后续回应带入上下文；不是自动训练模型。

## 实现

- public/shared/ai-companion-chat.js：显式getUserMedia、AudioWorklet采集、16/44.1/48kHz输入转16kHz单声道PCM、15秒限制、权限/取消和ASR生命周期。
- public/shared/ai-companion-mic-worklet.js：只采集输入，输出静音，不把麦克风声音回放到扬声器。
- public/shared/ai-companion-runtime.js：对应身份按钮、自动插话避让、聊天记忆、语音回应和账户/页面生命周期。游戏循环不等待识别或模型。
- /api/ai-companion-transcribe：仅本地开发代理，限制810KB；公共请求保护仅给该路径保留1MB上限，其余JSON接口原上限不变。/api/ai-companion-voice增加conversation请求，继续仅本地可用。
- scripts/ai_companion_asr.py：Vosk 0.3.45 + vosk-model-small-cn-0.22本地中文识别，校验16k单声道16位PCM、时长及静音，不写入录音/转写日志。模型损坏/缺失时降级为不可用，不拖垮原语音。
- scripts/dino-companion-local.py：Qwen临时生成一两句回答，Kokoro按三位原声线合成，机器人声仍使用原调制。对话不连接钱包。现有小模型回答质量与十几秒等待仍有限。
- public/_headers：仅9款街机HTML明确microphone=(self)，其余SSR默认麦克风禁用不变。

识别模型来源为[Vosk官方模型表](https://alphacephei.com/vosk/models)中的中文小模型（Apache2），下载自官方链接，ZIP43,898,754字节，SHA256 3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba；本机CRC及安全解压通过，不声称该摘要由官方公布。位置E:/game/.tools/asr/vosk-model-small-cn-0.22，不进网站资源或小工具包。

## 验证

证据位于tmp/ai-companion-chat-20261203：

- browser-conversation-checks.json：Chromium/Edge真实getUserMedia和AudioWorklet，用合成普通话文件作为虚拟麦克风输入，完整经过真实本地ASR→Qwen→Kokoro→非零AudioBuffer播放。识别为「你好你叫什么名字你好」，小美确实回应并播放。验证无启动自动开麦、松手/失焦轨道结束、拒绝权限不上传、不新增扣币、分身份聊天记忆、无对白字幕和无页面异常。
- asr-checks.json：真实中文识别，静音不生成转写，错误base64/WAV/采样率/声道及过短过长拒绝。
- check-encode.mjs：16/44.1/48kHz均转为标准16k单声道PCM。
- regression-tests.log：原6组陪玩资金及6组请求保护共12项通过；旧9页布局、续关及真实恐龙原生P2进场检查再次通过，记录仍在tmp/ai-companion-mode-20261203。
- build.log：正式客户端/SSR构建通过。主目录全量tsconfig含历史副本，未扩大本轮检查到历史目录。

合成麦克风测试不等于实体麦克风、游戏外放噪声、方言或Android/iOS真机验收；真实体验仍需用户本地试玩。生产语音与收费继续关闭，本轮没有上线语音识别或收费服务。
