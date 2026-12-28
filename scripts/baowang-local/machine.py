from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import time,threading,re,json
lock=threading.Lock()
def read(name):
 for _ in range(5):
  try:
   p=Path(name+'.txt')
   if time.time()-p.stat().st_mtime<3:
    v=p.read_text()
    if v:return v
  except OSError:pass
  time.sleep(.005)
 raise ValueError('机台未连接')
def meter():
 c,i,o,r,b=map(int,read('meter').split(','))
 return dict(cash=c,inc=i,out=o,ready=r,bets=b)
owner=Path('owner')
def perform(j):
 key=j['key']
 token=j['token']
 if not re.fullmatch('[a-f0-9-]{36}',token):raise ValueError('会话无效')
 if owner.exists() and owner.read_text()!=token:raise ValueError('机台已有另一浏览器在用')
 a=meter()
 if key=='read':return a
 if key=='release':
  if not a['cash'] and owner.exists():owner.unlink()
  return a
 if not re.fullmatch('Bet[1-8]|Left|Right|Low|High|Start|Coin|Bulk|Payout',key):raise ValueError('按键无效')
 if not owner.exists():
  if key not in ('Coin','Bulk') or a['cash']:raise ValueError('请先投币')
  owner.write_text(token)
 if key in ('Coin','Bulk','Payout') and any(a[k]!=j['expected'][k] for k in ('inc','out','cash','bets')):raise ValueError('余额已变化，请重新确认')
 if key=='Payout' and not a['ready']:raise ValueError('请先完成本局并收分')
 k=dict(Start='P1 Start',Left='Shift Left',Right='Shift Right',Coin='Coin 1').get(key,key.replace('Bet','Bet '))
 cmd=str(time.time_ns())+':'+k
 Path('cmd.txt').write_text(cmd+'\n')
 for _ in range(250):
  time.sleep(.012)
  s=read('state')
  if s.endswith(';'+cmd+'!'):raise ValueError('投币超出机台上限')
  if s.endswith(';'+cmd):break
 else:raise ValueError('请刷新核对机台')
 time.sleep(.175)
 return meter()
class H(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_POST(self):
  if self.headers.get('Origin')!='http://localhost:3000':return self.send_error(403)
  try:
   j=json.loads(self.rfile.read(min(2048,int(self.headers['Content-Length']))))
   with lock:result=perform(j)
  except Exception as e:result={'error':str(e)}
  self.send_response(200);self.send_header('Access-Control-Allow-Origin','http://localhost:3000');self.end_headers()
  self.wfile.write(json.dumps(result).encode())
 def do_GET(self):
  if self.headers.get('Origin')!='http://localhost:3000':return self.send_error(403)
  self.send_response(200);self.send_header('Access-Control-Allow-Origin','http://localhost:3000');self.send_header('Content-Type','text/event-stream');self.end_headers()
  last=''
  try:
   while True:
    v=read('state').split(';')[0]
    if v!=last or time.time()-tick>1:
     self.wfile.write(('data: '+v+'\n\n').encode());last=v;tick=time.time()
    time.sleep(.018)
  except (OSError,ValueError):pass
ThreadingHTTPServer(('127.0.0.1',3200),H).serve_forever()
