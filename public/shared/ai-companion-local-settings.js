import {loadAutoConfig,saveAutoConfig,requestPresetSpeech} from './ai-companion-auto.js';
import {createSystemVoiceSource} from './ai-companion-system-voice.js';
import {loadLocalConfig,saveLocalConfig,normalizeLocalConfig,requestLocalSpeech} from './ai-companion-local.js';
import {LOCAL_GUIDES,QWEN_LOCAL} from './ai-companion-local-guides.js';

function mountLegacySettings(container){
 if(!document.querySelector('link[data-local-voice-style]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/shared/ai-companion-local-settings.css?v=4';link.dataset.localVoiceStyle='';document.head.append(link)}
 const root=document.createElement('section');root.className='ai-voice-setup';
 const heading=document.createElement('h3');heading.textContent='让搭子开口说话';
 const intro=document.createElement('p');intro.className='ai-setup-intro';intro.textContent='模型从官方渠道下载到你的电脑，网站只负责连接。首次准备一次，以后打开软件就能用。';root.append(heading,intro);
 const nav=document.createElement('div');nav.className='ai-setup-steps';nav.setAttribute('role','group');nav.setAttribute('aria-label','语音连接步骤');root.append(nav);
 const panels=[],steps=[],config=loadLocalConfig(),preset={...LOCAL_GUIDES[0].preset,chatModel:'qwen2.5:0.5b'};
 let step=0,busy=false,disposed=false,controller,context,source,serial=0;
 const initialPreset=config.ttsEngine==='qwen3'?QWEN_LOCAL.preset:preset;
 const candidate=config.mode==='off'?{...initialPreset,voices:{...initialPreset.voices}}:{...config,voices:{...config.voices}};
 let scheme=candidate.ttsEngine==='qwen3'||/Qwen3-TTS/i.test(candidate.ttsModel)?'qwen3':'standard';
 const choiceRow=document.createElement('label');choiceRow.className='ai-setup-voice-choice';choiceRow.textContent='选择声音';
 const choice=document.createElement('select');choice.setAttribute('aria-label','选择声音方案');
 for(const [value,label] of [['standard','Kokoro'],['qwen3','千问本地语音']]){const option=document.createElement('option');option.value=value;option.textContent=label;choice.append(option)}choice.value=scheme;choiceRow.append(choice);root.insertBefore(choiceRow,nav);
 const status=document.createElement('p');status.className='ai-setup-status';status.setAttribute('role','status');
 function button(parent,label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;parent.append(b);return b}
 function text(parent,value){const p=document.createElement('p');p.textContent=value;parent.append(p);return p}
 function link(parent,label,url){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);return a}
 function code(parent,label,value){const detail=document.createElement('details');detail.className='ai-setup-command';const summary=document.createElement('summary');summary.textContent=label;const pre=document.createElement('pre');pre.textContent=value;detail.append(summary,pre);button(detail,'复制命令',async()=>{try{await navigator.clipboard.writeText(value);status.textContent='已复制，请在你电脑的 PowerShell 中粘贴执行。'}catch{status.textContent='未能复制，可以选中上方命令手动复制。'}});parent.append(detail)}
 function show(index){step=index;panels.forEach((p,i)=>p.hidden=i!==step);steps.forEach((b,i)=>b.setAttribute('aria-current',i===step?'step':'false'));}
 for(const [i,label] of ['下载模型','启动软件','连接试玩'].entries()){
  steps.push(button(nav,`${i+1} ${label}`,()=>{if(!busy)show(i)}));const p=document.createElement('div');p.className='ai-setup-panel';panels.push(p);root.append(p);
 }
 const one=panels[0];text(one,'先准备聊天，再准备声音。推荐使用下面这一套，连接配置已经填好。');
 const chat=document.createElement('div');chat.className='ai-setup-download';chat.innerHTML='<strong>聊天：Ollama ＋ Qwen2.5 0.5B</strong>';text(chat,'安装 Ollama，再从它的模型库下载 qwen2.5:0.5b。');link(chat,'下载 Ollama','https://ollama.com/download');link(chat,'打开模型下载页','https://ollama.com/library/qwen2.5:0.5b');code(chat,'用命令下载模型',LOCAL_GUIDES[0].steps[0].code.replaceAll('qwen2.5:3b','qwen2.5:0.5b'));one.append(chat);
 const voice=document.createElement('div');voice.className='ai-setup-download';one.append(voice);
 function renderVoice(){
  voice.replaceChildren();const title=document.createElement('strong');title.textContent=scheme==='qwen3'?'声音：千问 Qwen3-TTS':'声音：Kokoro';voice.append(title);
  if(scheme==='qwen3'){
   text(voice,'使用千问官方开源语音模型。此方案需先准备Linux/WSL2和兼容GPU服务，安装条件比Kokoro多；只下载模型或聊天App还不能直接发声。');
   for(const [label,url] of QWEN_LOCAL.links)link(voice,label,url);
  }else{
   text(voice,'模型由作者发布，搭配开源声音程序，让搭子发声。推荐程序会下载所需模型，不必重复手动下载。首次安装需要 Docker。');link(voice,'模型作者发布页','https://huggingface.co/hexgrad/Kokoro-82M');link(voice,'声音程序与安装方法','https://github.com/remsky/Kokoro-FastAPI');link(voice,'安装 Docker','https://docs.docker.com/get-started/get-docker/');
  }
 }
 button(one,'下载好了，下一步',()=>show(1));
 const two=panels[1];text(two,'只需在自己的电脑上完成以下启动准备，网站不会替你执行命令。');
 const ollama=document.createElement('div');ollama.className='ai-setup-download';ollama.innerHTML='<strong>1. 启动聊天</strong>';text(ollama,'先从托盘退出 Ollama，再复制下面的命令，在 PowerShell 中运行。它会关闭云端功能，并允许本站连接。保持窗口开启。');code(ollama,'查看并复制启动命令',LOCAL_GUIDES[0].steps[1].code);two.append(ollama);
 const kokoro=document.createElement('div');kokoro.className='ai-setup-download';two.append(kokoro);
 function renderStartup(){
  kokoro.replaceChildren();const title=document.createElement('strong');title.textContent=scheme==='qwen3'?'2. 启动千问声音':'2. 启动声音';kokoro.append(title);
  if(scheme==='qwen3'){
   text(kokoro,QWEN_LOCAL.steps[1].text);link(kokoro,'先完成服务安装',QWEN_LOCAL.links[3][1]);
   text(kokoro,QWEN_LOCAL.steps[2].text);code(kokoro,'Linux / WSL 启动命令',QWEN_LOCAL.command);
   text(kokoro,'首次启动会下载并加载模型，等服务就绪后再点连接。只负责发声，聊天仍需上面的Ollama。');
  }else{
   text(kokoro,'先打开 Docker Desktop。首次使用时，在一个空文件夹的 PowerShell 中执行下面命令，等待程序和模型下载完成。');
   const env=LOCAL_GUIDES[0].steps.find(s=>s.title==='保存声音服务配置').code;
   const run=LOCAL_GUIDES[0].steps.find(s=>s.title==='启动声音服务').code;
   code(kokoro,'首次启动声音：复制这一段',`@'\n${env}\n'@ | Set-Content -Encoding ascii ucg-kokoro.env\n${run}`);
   code(kokoro,'以后再玩：启动已有声音程序','docker start ucg-kokoro');
  }
 }
 text(two,'浏览器询问是否允许连接本地软件时，请点允许。此推荐方案先支持文字聊天并发声；按住说话需要另接语音识别。');
 button(two,'软件已启动，去连接',()=>show(2));
 const three=panels[2];text(three,'点击后会检查聊天和声音，并播放一句回应。成功后自动记住设置。');
 const actions=document.createElement('div');actions.className='ai-setup-actions';three.append(actions);
 const connect=button(actions,'连接并试听',test);
 const stop=button(actions,'停止',()=>{cancel();status.textContent='已停止播放。'});stop.hidden=true;
 const off=button(actions,'关闭语音',()=>{cancel();saveLocalConfig({...loadLocalConfig(),mode:'off'});status.textContent='语音已关闭，人物仍可选择。';refresh()});
 const advanced=document.createElement('details');advanced.className='ai-setup-advanced';const title=document.createElement('summary');title.textContent='已经装好其他软件？';advanced.append(title);three.append(advanced);
 text(advanced,'默认地址和模型已经填好。只有自己的软件使用不同设置时才需要修改。');
 const mode=document.createElement('select');mode.setAttribute('aria-label','本地软件类型');for(const [value,label] of [['openai','Ollama / LM Studio 等兼容软件'],['bridge','已有兼容本地助手']]){const option=document.createElement('option');option.value=value;option.textContent=label;mode.append(option)}mode.value=candidate.mode==='bridge'?'bridge':'openai';advanced.append(mode);
 const fields={};function input(label,key,value){const row=document.createElement('label');row.textContent=label;const el=document.createElement('input');el.value=value;el.autocomplete='off';el.spellcheck=false;el.dataset.localField=key;row.append(el);advanced.append(row);fields[key]=el;return row}
 const bridge=input('助手地址','bridge',candidate.bridge||'http://127.0.0.1:8897');
 const custom=[];for(const [label,key] of [['聊天地址','chat'],['聊天模型','chatModel'],['声音地址','tts'],['声音模型','ttsModel'],['小美音色','xiaomei'],['丧彪音色','sangbiao'],['智能体1号音色','agent1'],['语音识别地址（可留空）','asr'],['语音识别模型','asrModel']])custom.push(input(label,key,candidate.voices[key]??candidate[key]??''));
 function layout(){bridge.hidden=mode.value!=='bridge';custom.forEach(row=>row.hidden=mode.value!=='openai')};mode.onchange=layout;layout();
 link(advanced,'其他软件的完整接入教程','/shared/ai-companion/local-guide.html');root.append(status);
 function refresh(){off.hidden=loadLocalConfig().mode==='off';connect.textContent=loadLocalConfig().mode==='off'?'连接并试听':'重新连接并试听'}
 function cancel(){serial++;controller?.abort();controller=null;try{source?.stop()}catch{}source=null;stop.hidden=true;busy=false;connect.disabled=false;steps.forEach(b=>b.disabled=false)}
 function read(){return normalizeLocalConfig({...candidate,mode:mode.value,ttsEngine:scheme,localOnly:true,...Object.fromEntries(Object.entries(fields).filter(([k])=>!['xiaomei','sangbiao','agent1'].includes(k)).map(([k,v])=>[k,v.value])),voices:Object.fromEntries(['xiaomei','sangbiao','agent1'].map(id=>[id,fields[id].value]))})}
 async function test(){
  cancel();const token=serial;let config;try{config=read()}catch(error){status.textContent=error.message;return}
  busy=true;stop.hidden=false;connect.disabled=true;steps.forEach(b=>b.disabled=true);controller=new AbortController();const active=controller,timer=setTimeout(()=>active.abort(),90000);status.textContent='正在检查聊天和声音，第一次可能稍慢…';
  try{
   context??=new AudioContext();const resume=context.resume();
   const request=requestLocalSpeech({persona:'xiaomei',event:'conversation',message:'请简短说一句，你已经准备好陪我玩了。',game:{id:'dino',title:'恐龙快打'},memory:{},scene:{known:false}},active.signal,config);
   const [,data]=await Promise.all([resume,request]);if(disposed||token!==serial)return;
   const raw=Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0)),audio=await context.decodeAudioData(raw.buffer);if(disposed||token!==serial||document.hidden)return;
   source=context.createBufferSource();source.buffer=audio;source.connect(context.destination);source.start();saveLocalConfig(config);refresh();status.textContent='连接成功，声音正在播放。现在可以选人进入游戏了。';
  }catch(error){if(!disposed&&token===serial)status.textContent=error.name==='AbortError'?'连接超时或已停止，请确认软件启动后再试。':`没连上：${error.message} 请返回第2步检查。`}
  finally{clearTimeout(timer);if(!disposed&&token===serial){busy=false;connect.disabled=false;steps.forEach(b=>b.disabled=false);controller=null}}
 }
 const hide=()=>{if(document.hidden)cancel()};const externalStop=()=>cancel();document.addEventListener('visibilitychange',hide);window.addEventListener('ucg-companion-preview-stop',externalStop);window.addEventListener('ucg-companion-local-change',refresh);
 choice.onchange=()=>{
  cancel();scheme=choice.value;const next=scheme==='qwen3'?QWEN_LOCAL.preset:preset;
  for(const key of ['tts','ttsModel'])fields[key].value=next[key];
  for(const id of ['xiaomei','sangbiao','agent1'])fields[id].value=next.voices[id];
  mode.value='openai';layout();renderVoice();renderStartup();show(0);
  status.textContent='已填好所选声音方案，连接试听成功后才保存。';
 };
 renderVoice();renderStartup();
 container.append(root);show(config.mode==='off'?0:2);refresh();if(config.mode!=='off')status.textContent='已记住上次连接。打开对应软件后即可继续。';
 return ()=>{disposed=true;cancel();document.removeEventListener('visibilitychange',hide);window.removeEventListener('ucg-companion-preview-stop',externalStop);window.removeEventListener('ucg-companion-local-change',refresh);void context?.close();root.remove()};
}

export function mountLocalSettings(container){
 if(!document.querySelector('link[data-auto-voice-style]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/shared/ai-companion-local-settings.css?v=6';css.dataset.autoVoiceStyle='';css.dataset.localVoiceStyle='';document.head.append(css)}
 const root=document.createElement('section');root.className='ai-voice-setup ai-auto-settings';
 root.innerHTML='<h3>自动陪玩语音</h3><p>即开即听：根据游戏事件播放预设语音，不用安装软件或下载模型。</p>';
 const level=document.createElement('p');level.className='ai-auto-level';root.append(level);
 const actions=document.createElement('div');actions.className='ai-setup-actions';root.append(actions);
 const status=document.createElement('p');status.setAttribute('role','status');status.className='ai-setup-status';
 let context,source,controller,token=0,disposed=false;
 function button(parent,label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;parent.append(b);return b}
 function stop(){token++;controller?.abort();controller=null;try{source?.stop()}catch{}source=null;demo.disabled=modelButton.disabled=false}
 const demo=button(actions,'试听并开启预设语音',()=>play(false));
 const off=button(actions,'关闭自动语音',()=>{stop();saveAutoConfig({...loadAutoConfig(),enabled:false});status.textContent='自动语音已关闭。'});
 button(actions,'停止试听',stop);
 const upgrade=document.createElement('details');upgrade.className='ai-setup-advanced';const summary=document.createElement('summary');summary.textContent='可选：升级小模型即兴解说';upgrade.append(summary);root.append(upgrade);
 const note=document.createElement('p');note.textContent='让小模型自己组织新句子，只主动解说，不提供聊天或麦克风入口。模型约398MB，另需安装运行软件；没装好或响应超时，自动继续用预设语音。';upgrade.append(note);
 const links=document.createElement('p');for(const [label,url] of [['下载Ollama','https://ollama.com/download'],['约398MB的小模型','https://ollama.com/library/qwen2.5:0.5b'],['国内作者模型页','https://modelscope.cn/models/Qwen/Qwen2.5-0.5B-Instruct-GGUF']]){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}upgrade.append(links);
 const commands=document.createElement('details'),heading=document.createElement('summary'),pre=document.createElement('pre');heading.textContent='下载与启动步骤';pre.textContent="ollama pull qwen2.5:0.5b\n\n# 先从托盘退出Ollama，再执行以下命令并保持窗口开启\n"+LOCAL_GUIDES[0].steps[1].code;commands.append(heading,pre);button(commands,'复制命令',async()=>{try{await navigator.clipboard.writeText(pre.textContent);status.textContent='已复制，请在自己电脑的PowerShell中执行。'}catch{status.textContent='复制失败，可选中上方命令手动复制。'}});upgrade.append(commands);
 const speech=document.createElement('select');speech.setAttribute('aria-label','即兴解说声音');for(const [value,label] of [['system','系统中文离线声音（免语音模型）'],['existing','我已有Kokoro或千问声音服务']]){const o=document.createElement('option');o.value=value;o.textContent=label;speech.append(o)}upgrade.append(speech);
 const warning=document.createElement('p');warning.textContent='系统声音需要设备已有中文离线音色，音色因设备而异；网页录制不保证收录系统声音。录制是否包含旁白，请先检查成片。';upgrade.append(warning);
 const advanced=document.createElement('details'),advancedTitle=document.createElement('summary');advancedTitle.textContent='高级连接';advanced.append(advancedTitle);const fields={};for(const [key,label,value] of [['chat','聊天模型地址','http://127.0.0.1:11434/v1'],['chatModel','聊天模型','qwen2.5:0.5b']]){const row=document.createElement('label');row.textContent=label;const input=document.createElement('input');input.value=value;input.setAttribute('aria-label',label);row.append(input);fields[key]=input;advanced.append(row)}upgrade.append(advanced);
 const modelButton=button(upgrade,'测试并开启即兴解说',()=>play(true));
 const legacy=document.createElement('details');legacy.className='ai-setup-advanced';const legacyTitle=document.createElement('summary');legacyTitle.textContent='配置已有Kokoro / 千问声音服务';legacy.append(legacyTitle);upgrade.append(legacy);let cleanLegacy;
 legacy.ontoggle=()=>{if(legacy.open&&!cleanLegacy)cleanLegacy=mountLegacySettings(legacy)};
 root.append(status);container.append(root);
 function refresh(){const c=loadAutoConfig();level.textContent=!c.enabled?'当前：自动语音已关闭':c.mode==='improv'?'当前：小模型即兴解说，不可用时自动使用预设':'当前：免安装预设语音';off.hidden=!c.enabled;demo.textContent=c.enabled&&c.mode==='preset'?'试听预设语音':'试听并开启预设语音'}
 async function play(improv){
  stop();const serial=token;controller=new AbortController();const active=controller,timer=setTimeout(()=>active.abort(),45000);demo.disabled=modelButton.disabled=true;
  try{
   context??=new AudioContext();const resume=context.resume();const data={persona:'xiaomei',event:improv?'chat':'preview',topic:'company',game:{id:'dino',title:'恐龙快打'},memory:{history:[]},scene:{known:false}};
   let c;
   if(improv){const saved=loadLocalConfig();if(speech.value==='existing'&&saved.mode!=='openai')throw Error('请先在下方连接已有声音服务，预设语音仍可使用。');c=normalizeLocalConfig({...saved,mode:'openai',localOnly:true,chat:fields.chat.value,chatModel:fields.chatModel.value,ttsEngine:speech.value==='system'?'system':saved.ttsEngine==='system'?'standard':saved.ttsEngine});}
   status.textContent=improv?'正在测试小模型，未成功前继续使用原来的语音。':'正在准备预设语音…';
   const request=improv?requestLocalSpeech(data,active.signal,c):requestPresetSpeech(data,active.signal);
   const [,result]=await Promise.all([resume,request]);if(disposed||serial!==token||document.hidden)return;
   if(result.systemSpeech){source=createSystemVoiceSource(result.text,'xiaomei',1)}else{const buffer=await context.decodeAudioData(Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0)).buffer);if(disposed||serial!==token||document.hidden)return;source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination)}
   source.start();if(improv)saveLocalConfig(c);saveAutoConfig({enabled:true,mode:improv?'improv':'preset'});status.textContent=improv?'即兴解说已开启；服务不可用时自动回到预设语音。':'预设语音已开启，进入游戏后会根据事件自动说话。';
  }catch(error){if(!disposed&&serial===token)status.textContent=(error.name==='AbortError'?'测试已停止或超时。':error.message)+' 未启用新配置，预设语音仍可使用。';}
  finally{clearTimeout(timer);if(!disposed&&serial===token){demo.disabled=modelButton.disabled=false;controller=null}}
 }
 const cancel=()=>{stop();demo.disabled=modelButton.disabled=false};const hidden=()=>{if(document.hidden)cancel()};
 window.addEventListener('ucg-companion-preview-stop',cancel);window.addEventListener('ucg-companion-local-change',refresh);document.addEventListener('visibilitychange',hidden);refresh();
 return()=>{disposed=true;cancel();cleanLegacy?.();void context?.close();window.removeEventListener('ucg-companion-preview-stop',cancel);window.removeEventListener('ucg-companion-local-change',refresh);document.removeEventListener('visibilitychange',hidden);root.remove()};
}
