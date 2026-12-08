"""Small temporary online TTS trial, never a proxy to the site or file tree."""
import argparse
import base64
import hashlib
import io
import json
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def compact_audio(audio):
    """Reduce temporary tunnel bandwidth; keep the private PCM cache unchanged."""
    import soundfile as sf
    samples,rate=sf.read(io.BytesIO(base64.b64decode(audio['audio'],validate=True)),dtype='float32')
    output=io.BytesIO()
    sf.write(output,samples,rate,format='OGG',subtype='VORBIS')
    return {**audio,'audio':base64.b64encode(output.getvalue()).decode(),'audioFormat':'ogg'}


def build_trial(config_file, port=8898):
    root=Path(__file__).resolve().parent.parent
    config_file=Path(config_file)
    if config_file.is_file():config=json.loads(config_file.read_text(encoding='utf-8'))
    else:
        config={'prefix':'/try/'+secrets.token_urlsafe(24),'expiresAt':time.time()+4*3600}
        config_file.parent.mkdir(parents=True,exist_ok=True)
        config_file.write_text(json.dumps(config),encoding='utf-8')
    prefix=config['prefix']
    if not prefix.startswith('/try/') or len(prefix)!=37:raise ValueError('Invalid trial prefix')
    html=(root/'scripts/previews/ai-voice.html').read_text(encoding='utf-8')
    html=html.replace('/api/ai-companion-voice',prefix+'/api').replace('/shared/ai-companion/avatars/',prefix+'/avatars/')
    html=html.replace("event:'tts',persona:selected", "event:'tts',audioFormat:'ogg',persona:selected")
    html=html.replace('本地试玩 · KOKORO','临时线上试玩 · KOKORO').replace('本机语音','试玩语音')
    html=html.replace('这里直接试听声音，游戏里的聊天仍保留。','这里先试听声音，输入你想听的话即可。')
    html=html.replace('<div class="footer"><a href="/zh-CN/multiplayer?companion=1&amp;game=sf2cemtbd">进入街霸陪玩试玩 →</a><a href="/zh-CN/multiplayer">返回街机列表</a></div>','<div class="footer"><a href="https://ucg999.com/zh-CN/multiplayer" rel="noreferrer">返回 ucg999 网站 →</a></div>')
    html=html.replace('试听不扣游戏币。声音在本机生成，页面关闭或切到后台就停止播放。','试听不扣游戏币。本次临时链接4小时有效，测试设备和连接关闭后会失效。页面切到后台就停止播放。')
    avatars={persona:(root/'public/shared/ai-companion/avatars'/f'{persona}.webp').read_bytes() for persona in ['xiaomei','sangbiao','agent1']}
    rate_lock=threading.Lock();inference=threading.Lock();visits=defaultdict(list);total=0

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass

        def send(self,status,payload,kind='application/json; charset=utf-8'):
            if not isinstance(payload,bytes):payload=json.dumps(payload,ensure_ascii=False).encode()
            self.send_response(status)
            for key,value in {'Content-Type':kind,'Content-Length':str(len(payload)),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'microphone=(), camera=()','Connection':'close','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'"}.items():self.send_header(key,value)
            self.end_headers()
            try:
                if self.command!='HEAD':self.wfile.write(payload)
            except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
            self.close_connection=True

        def allowed_path(self):
            path=urllib.parse.urlsplit(self.path).path
            if path!=prefix+'/' and not path.startswith(prefix+'/'):
                self.send(404,{'error':'没有这个试玩入口'});return None
            if time.time()>=config['expiresAt']:
                self.send(410,{'error':'本次临时试玩已结束'});return None
            return path[len(prefix):]

        def do_GET(self):
            path=self.allowed_path()
            if path is None:return
            if path=='/':return self.send(200,html.encode(),'text/html; charset=utf-8')
            if path.startswith('/avatars/') and path.endswith('.webp'):
                persona=path[len('/avatars/'):-5]
                if persona in avatars:return self.send(200,avatars[persona],'image/webp')
            if path=='/api':
                try:
                    with urllib.request.urlopen('http://127.0.0.1:8897/health',timeout=5) as response:health=json.loads(response.read(4096))
                    return self.send(200,{'ready':bool(health.get('ready')),'ttsModel':health.get('ttsModel')})
                except (OSError,ValueError):return self.send(503,{'error':'试玩语音服务暂未连接'})
            self.send(404,{'error':'没有这个试玩入口'})

        def do_HEAD(self):self.do_GET()

        def do_POST(self):
            nonlocal total
            path=self.allowed_path()
            if path is None:return
            if path!='/api':return self.send(404,{'error':'没有这个试玩入口'})
            origin=urllib.parse.urlsplit(self.headers.get('Origin',''))
            if origin.scheme not in ('http','https') or origin.netloc.lower()!=self.headers.get('Host','').lower():return self.send(403,{'error':'请从试玩页面试听'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 0<length<=2048:return self.send(413,{'error':'试听内容太长'})
                data=json.loads(self.rfile.read(length))
                if not isinstance(data,dict) or data.get('event')!='tts' or data.get('persona') not in avatars or not isinstance(data.get('text'),str) or not 1<=len(data['text'].strip())<=80:return self.send(400,{'error':'请选择声音并输入1到80字'})
            except (ValueError,TypeError):return self.send(400,{'error':'试听内容不正确'})
            now=time.monotonic();client=hashlib.sha256(self.headers.get('Cf-Connecting-IP',self.client_address[0]).encode()).hexdigest()
            with rate_lock:
                visits[client]=[at for at in visits[client] if now-at<60]
                if len(visits[client])>=6 or total>=240:return self.send(429,{'error':'试听次数较多，请稍后再试'})
                if not inference.acquire(blocking=False):return self.send(429,{'error':'正在为另一位试听者生成，请稍后再试'})
                visits[client].append(now);total+=1
                if len(visits)>512:
                    for key in list(visits):
                        if not visits[key] or now-visits[key][-1]>60:visits.pop(key,None)
            try:
                payload=json.dumps({'event':'tts','persona':data['persona'],'text':data['text'].strip()}).encode()
                request=urllib.request.Request('http://127.0.0.1:8897/speak',data=payload,headers={'Content-Type':'application/json','Origin':'http://localhost:3000'})
                with urllib.request.urlopen(request,timeout=50) as response:
                    audio=json.loads(response.read(3000000))
                if not isinstance(audio.get('audio'),str) or len(audio['audio'])>2500000:return self.send(502,{'error':'语音返回异常，请稍后再试'})
                if data.get('audioFormat')=='ogg':audio=compact_audio(audio)
                self.send(200,audio)
            except urllib.error.HTTPError as error:
                self.send(429 if error.code==429 else 503,{'error':'语音正在准备，请稍后再试'})
            except (OSError,ValueError):self.send(503,{'error':'试玩语音服务暂未连接'})
            finally:inference.release()

    server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
    server.daemon_threads=True
    return server,config


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--config',required=True);parser.add_argument('--port',type=int,default=8898);args=parser.parse_args()
    server,config=build_trial(args.config,args.port)
    print('Temporary TTS trial ready on loopback port '+str(args.port),flush=True)
    server.serve_forever()
