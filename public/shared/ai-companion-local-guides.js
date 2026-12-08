// Embedded documentation only: never installs software or contacts a model.
const origins='["http://localhost:3000","http://127.0.0.1:3000","https://ucg999.com","https://www.ucg999.com"]';
const voices={xiaomei:'zf_xiaobei',sangbiao:'zm_yunjian',agent1:'zm_yunxi'};
const ollamaSteps=[
 {title:'安装并下载聊天模型',text:'从 Ollama 官网安装电脑客户端，先保持它运行。在 PowerShell 中下载本地模型；下载完成后不需要云API。',links:[['Ollama 下载','https://ollama.com/download'],['模型说明','https://ollama.com/library/qwen2.5:3b']],code:'ollama pull qwen2.5:3b'},
 {title:'关闭云端功能，允许网站连接',text:'先从系统托盘退出 Ollama，再在 PowerShell 执行下面命令。保留这个窗口运行；它只监听本机。',code:`$env:OLLAMA_NO_CLOUD = '1'\n$env:OLLAMA_HOST = '127.0.0.1:11434'\n$env:OLLAMA_ORIGINS = '${JSON.parse(origins).join(',')}'\nollama serve`,links:[['禁云与跨域说明','https://docs.ollama.com/faq']]},
];
const kokoroSteps=[
 {title:'准备免费的本地声音服务',text:'安装并启动适合自己电脑的 Docker。CPU 方案不要求 NVIDIA 显卡，第一次会下载较大的镜像和模型；运行速度取决于电脑。',links:[['Docker 安装方法','https://docs.docker.com/get-started/get-docker/'],['Kokoro-FastAPI 项目','https://github.com/remsky/Kokoro-FastAPI']]},
 {title:'保存声音服务配置',text:'在一个新文件夹里用记事本新建 ucg-kokoro.env，粘贴以下内容并保存，文件名不要多出 .txt。',code:`CORS_ORIGINS=${origins}\nUSE_GPU=false\nDEVICE_TYPE=cpu`},
 {title:'启动声音服务',text:'在上述文件夹打开 PowerShell，执行一次启动命令。容器只映射到本机8880端口。以后可用 docker stop ucg-kokoro 停止，用 docker start ucg-kokoro 再启动。',code:'docker run --detach --name ucg-kokoro --restart unless-stopped --publish 127.0.0.1:8880:8880 --env-file ucg-kokoro.env ghcr.io/remsky/kokoro-fastapi-cpu:latest',links:[['声音服务配置说明','https://github.com/remsky/Kokoro-FastAPI/blob/master/docs/configuration.md']]},
 {title:'确认中文音色',text:'打开下方本机音色列表，确认有 zf_xiaobei、zm_yunjian 等中文音色。教程预填这组1.0音色；如果软件使用另一版模型，请改成实际列表里的ID。智能体1号的实际声音也取决于你选的音色。',links:[['本机音色列表','http://127.0.0.1:8880/v1/audio/voices'],['Kokoro 中文音色说明','https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md']]},
];
const finish={title:'回到网站连接试玩',text:'回到“让搭子开口说话”的第3步，推荐方案已填好。其他软件可展开“已经装好其他软件？”核对地址、模型和音色。确认软件按教程运行在本地后，点“连接并试听”；浏览器询问连接权限时选择允许。聊天和声音测试成功后自动保存，再进入游戏。'};
const basePreset={mode:'openai',localOnly:false,chat:'http://127.0.0.1:11434/v1',chatModel:'qwen2.5:3b',tts:'http://127.0.0.1:8880/v1',ttsModel:'kokoro',asr:'',asrModel:'whisper-1',voices};
export const QWEN_LOCAL={
 name:'千问本地语音',model:'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',
 preset:{...basePreset,ttsEngine:'qwen3',tts:'http://127.0.0.1:8091/v1',ttsModel:'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',voices:{xiaomei:'serena',sangbiao:'dylan',agent1:'uncle_fu'}},
 links:[['千问官方项目','https://github.com/QwenLM/Qwen3-TTS'],['官方下载模型','https://modelscope.cn/models/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'],['Hugging Face 作者页','https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'],['本地服务安装方法','https://docs.vllm.ai/projects/vllm-omni/en/stable/getting_started/quickstart/']],
 command:`vllm serve Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice --omni --host 127.0.0.1 --port 8091 --allowed-origins '${origins}'`,
 steps:[
  {title:'下载千问语音模型',text:'使用千问团队发布的 Qwen3-TTS CustomVoice 模型，本示例为1.7B固定音色版。首次启动本地服务会按官方模型ID下载所需权重；如果已另行下载到文件夹，请按服务文档改用该目录并设置一致的服务模型名，避免重复下载。',links:[['ModelScope 作者页','https://modelscope.cn/models/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice'],['千问官方项目','https://github.com/QwenLM/Qwen3-TTS']]},
  {title:'准备本地语音服务',text:'本示例使用 vLLM-Omni，需要 Linux、Python 3.12 及受支持的GPU/驱动。Windows需先准备WSL2及相应GPU环境；普通Windows/手机不能只下载模型就直接连接。按官方安装文档选与你硬件匹配的版本。网站不会代装或上传模型。',links:[['服务安装文档','https://docs.vllm.ai/projects/vllm-omni/en/stable/getting_started/quickstart/'],['千问服务示例','https://docs.vllm.ai/projects/vllm-omni/en/stable/user_guide/examples/online_serving/text_to_speech/']]},
  {title:'在Linux或WSL终端启动',text:'完成服务安装后执行本机启动命令，等待模型加载结束，保持终端运行。命令只监听本机，并只允许本站与本地预览来源；不填写云API密钥。Windows浏览器还需能通过localhost访问WSL中的服务，无法访问时按WSL网络配置排查，不改为公网服务。'},
  {title:'回到网站选择千问',text:'选择“千问本地语音”，小美/丧彪/智能体1号预填serena/dylan/uncle_fu。人物性格保持，实际声音由模型音色决定，不额外加机器人效果。聊天仍需Ollama等聊天程序，语音识别需另接；千问语音模型本身不负责聊天或听写。点“连接并试听”，成功后才保存。'},
 ]
};
export const LOCAL_GUIDES=[
 {id:'ollama-kokoro',title:'方案一：Ollama＋Kokoro',tag:'先从这套开始',description:'本地生成对白和中文声音，使用文字与陪玩对话。需要开麦时可再按方案三配置识别服务。',preset:{...basePreset},steps:[...ollamaSteps,...kokoroSteps,finish]},
 {id:'lmstudio-kokoro',title:'方案二：LM Studio＋Kokoro',tag:'图形界面选模型',description:'用 LM Studio 下载、加载聊天模型，Kokoro 负责声音。聊天和发声都在本机，默认用文字对话。',preset:{...basePreset,chat:'http://127.0.0.1:1234/v1',chatModel:'请填写LM Studio实际加载的模型ID'},steps:[
  {title:'安装并加载聊天模型',text:'安装 LM Studio，在模型搜索中选适合电脑的中文聊天模型，例如 Qwen 系列的3B/4B量化模型。下载后加载到本机；不要选择远程推理服务。模型是否免费及使用范围以模型说明为准。',links:[['LM Studio 下载','https://lmstudio.ai/download']]},
  {title:'启动本地接口',text:'打开 Developer 页面，启动本地服务。端口设为1234，打开 Enable CORS，保持 Serve on Local Network 关闭。当前试玩不发送API令牌，请使用不要求令牌的本机实例。复制实际加载的模型ID，稍后填到“本地聊天模型”。',links:[['本地服务说明','https://lmstudio.ai/docs/developer/core/server'],['CORS和服务设置','https://lmstudio.ai/docs/developer/core/server/settings']]},
  ...kokoroSteps,{...finish,text:finish.text+' LM Studio的模型ID必须改成你实际加载的名称，预填文字只是提示。'},
 ]},
 {id:'ollama-speaches',title:'方案三：Ollama＋Speaches',tag:'支持按住语音对话',description:'Ollama负责聊天；Speaches负责中文发声和把麦克风录音转成文字。安装步骤较多，先完成前两种之一也可以。',preset:{...basePreset,tts:'http://127.0.0.1:8000/v1',ttsModel:'speaches-ai/Kokoro-82M-v1.0-ONNX',asr:'http://127.0.0.1:8000/v1',asrModel:'Systran/faster-whisper-small'},steps:[
  ...ollamaSteps,
  {title:'安装 Docker，保存配置',text:'安装并启动Docker，在新文件夹新建 ucg-speaches.env，保存以下配置。此方案使用CPU，不调用外部聊天服务。',code:`ALLOW_ORIGINS=${origins}\nWHISPER__INFERENCE_DEVICE=cpu\nWHISPER__COMPUTE_TYPE=int8`,links:[['Docker 安装','https://docs.docker.com/get-started/get-docker/'],['Speaches 安装文档','https://speaches.ai/installation/']]},
  {title:'启动发声与识别服务',text:'在配置文件所在文件夹打开PowerShell，执行以下命令。保持容器运行；以后可用 docker stop ucg-speaches 停止，docker start ucg-speaches 重启。',code:'docker run --detach --name ucg-speaches --restart unless-stopped --publish 127.0.0.1:8000:8000 --env-file ucg-speaches.env --volume ucg-speaches-models:/home/ubuntu/.cache/huggingface/hub ghcr.io/speaches-ai/speaches:latest-cpu'},
  {title:'下载声音模型和中文识别模型',text:'先打开本机支持模型列表，确认包含下面两个模型，再逐条执行下载命令。识别中文要用多语种模型，不选名称以 .en 结尾的英文专用模型。模型ID如有变化，应以实际列表为准同步修改设置。',code:'Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/v1/models/speaches-ai/Kokoro-82M-v1.0-ONNX"\nInvoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/v1/models/Systran/faster-whisper-small"',links:[['本机支持模型列表','http://127.0.0.1:8000/v1/registry'],['模型下载方法','https://speaches.ai/usage/model-discovery/'],['语音合成说明','https://speaches.ai/usage/text-to-speech/'],['语音识别说明','https://speaches.ai/usage/speech-to-text/']]},
  {title:'填写声音与识别接口',text:'声音和识别的地址都填写 http://127.0.0.1:8000/v1。声音模型用 speaches-ai/Kokoro-82M-v1.0-ONNX，识别模型用实际下载的多语种模型ID。音色先用 zf_xiaobei / zm_yunjian / zm_yunxi，以本机版本实际支持为准。'},finish,
 ]},
];
LOCAL_GUIDES.push({id:'ollama-qwen-tts',title:'方案四：Ollama＋千问本地语音',tag:'Qwen3-TTS',description:'聊天沿用Ollama，声音使用千问官方开源模型。需准备兼容的本地GPU语音服务。',preset:QWEN_LOCAL.preset,steps:[...ollamaSteps,...QWEN_LOCAL.steps.map((s,i)=>i===2?{...s,code:QWEN_LOCAL.command}:s)]});
const troubleshooting=[
 ['连不上本机软件','先确认服务窗口或容器正在运行，再核对端口。手机的127.0.0.1指手机本身，不能用它连接电脑；本轮先用电脑浏览器。'],
 ['浏览器提示跨域或连接权限','Ollama需配置OLLAMA_ORIGINS；LM Studio需打开Enable CORS；声音/识别服务需设置允许的网站来源。浏览器的本地连接权限也要允许，不要公开端口到互联网。'],
 ['401或403','核对本机软件的认证和允许来源。当前试玩没有API令牌输入，不适用于强制要求令牌的本地实例；不要填云API地址。'],
 ['400或模型/音色不存在','确认模型已下载、名称与软件里完全一致。Kokoro 1.0的zf_xiaobei与1.1中文包的zf_001不是同一个ID。'],
 ['有声音，但不能聊天或开麦','声音软件只负责发声；聊天需要本地聊天模型，开麦还需要本地识别接口。方案一和二不默认安装识别服务，可先用文字聊天。'],
 ['第一次生成很慢或游戏变卡','先等模型下载和加载完成。选更小的聊天模型，关闭其他占用资源的软件；效果以自己的电脑实测为准，随时可以关闭智能语音。'],
 ['以后重新打开游戏怎么连接','网站会记住已保存的地址和音色，但不会自动启动电脑软件。先启动本地聊天与声音服务，再进游戏测试。'],
];
export function mountLocalGuides(container,{onPreset}={}){
 const root=document.createElement('details');root.className='ai-local-guides';root.dataset.localGuides='';const heading=document.createElement('summary');heading.textContent='免费本地连接教程 · 3种方案';root.append(heading);
 const intro=document.createElement('p');intro.textContent='电脑端先使用。以下是本地运行方案，不收云API调用费；首次要下载软件和模型，运行会占用电脑资源。人物性格由网站提供，声音取决于你选的本地音色。';root.append(intro);
 const state=document.createElement('p');state.className='ai-guide-status';state.setAttribute('role','status');root.append(state);
 for(const guide of LOCAL_GUIDES){
  const card=document.createElement('details');card.className='ai-guide-recipe';card.dataset.guide=guide.id;const title=document.createElement('summary');title.textContent=guide.title+' · '+guide.tag;card.append(title);const description=document.createElement('p');description.textContent=guide.description;card.append(description);
  const steps=document.createElement('ol');for(const step of guide.steps){const li=document.createElement('li'),strong=document.createElement('strong'),p=document.createElement('p');strong.textContent=step.title;p.textContent=step.text;li.append(strong,p);
   if(step.code){const block=document.createElement('div'),pre=document.createElement('pre'),code=document.createElement('code'),copy=document.createElement('button');block.className='ai-guide-code';code.textContent=step.code;pre.append(code);copy.type='button';copy.textContent='复制';copy.setAttribute('aria-label','复制：'+step.title);copy.onclick=async()=>{try{await navigator.clipboard.writeText(step.code);state.textContent='已复制，请在自己的电脑中执行。'}catch{const range=document.createRange(),selection=window.getSelection();range.selectNodeContents(code);selection?.removeAllRanges();selection?.addRange(range);state.textContent='浏览器未允许复制，已选中内容，可手动复制。'}};block.append(copy,pre);li.append(block)}
   if(step.links){const links=document.createElement('p');links.className='ai-guide-links';for(const [label,url] of step.links){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}li.append(links)}steps.append(li);
  }card.append(steps);
  if(onPreset){const fill=document.createElement('button');fill.type='button';fill.className='ai-guide-fill';fill.textContent='填入本方案地址';fill.onclick=()=>{onPreset({...guide.preset,voices:{...guide.preset.voices}});state.textContent='已填入“'+guide.title+'”的连接示例。请核对模型，确认纯本地运行后再保存；尚未连接或启动任何软件。'};card.append(fill)}root.append(card);
 }
 const existing=document.createElement('details');existing.className='ai-guide-recipe';const existingTitle=document.createElement('summary'),existingText=document.createElement('p');existingTitle.textContent='已经有本地陪玩助手';existingText.textContent='如果电脑已经运行兼容的陪玩助手，可直接选择“本地陪玩助手”，填它的地址，例如 http://127.0.0.1:8897，确认纯本地后保存并测试。助手需提供 /speak 和可选 /transcribe 接口；仅安装普通聊天App不等于有这个接口。网站不会替你安装助手。';existing.append(existingTitle,existingText);root.append(existing);
 const issues=document.createElement('details');issues.className='ai-guide-recipe';const issueHeading=document.createElement('summary');issueHeading.textContent='常见问题与检查方法';issues.append(issueHeading);for(const [title,text] of troubleshooting){const h=document.createElement('strong'),p=document.createElement('p');h.textContent=title;p.textContent=text;issues.append(h,p)}root.append(issues);
 const full=document.createElement('a');full.href='/shared/ai-companion/local-guide.html';full.target='_blank';full.rel='noopener';full.textContent='单独打开完整教程';root.append(full);container.append(root);return ()=>root.remove();
}
