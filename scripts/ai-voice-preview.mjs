import {readFile} from 'node:fs/promises';

// Only Vite development serves this lab. The HTML is never a public asset.
export function aiVoicePreviewPlugin(){
 return {name:'local-ai-voice-preview',apply:'serve',configureServer(server){
  server.middlewares.use(async(request,response,next)=>{
   if(request.url?.split('?')[0]!=='/dev/ai-voice')return next();
   if(request.method!=='GET'&&request.method!=='HEAD'){response.writeHead(405,{Allow:'GET, HEAD'});response.end();return;}
   try{
    const html=await readFile(new URL('./previews/ai-voice.html',import.meta.url),'utf8');
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(), camera=()','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'self'"});
    response.end(request.method==='HEAD'?'':html);
   }catch{response.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'});response.end('本地试听页面尚未就绪。');}
  });
 }};
}
