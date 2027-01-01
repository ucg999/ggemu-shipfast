const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const src=path.resolve(process.argv[2]),root=path.resolve(__dirname,'../../../game-packs/mu')
const key=fs.readFileSync(process.env.MU_PACK_KEY_PATH)
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const read=f=>fs.readFileSync(path.join(src,f))
const chunks=JSON.parse(read('mu-pack.js').toString().split('=')[1].split(';')[0]).map(c=>c[0])
const files={}
const list='index.html author-support.jpg master-icon.jpg master-back01.jpg master-back02.jpg profile.js vault.js room.js personal.js game.html pocket.js style.css touch.css touch-guard.js bg_timer.js touch.js trials.js zh-cn.js app.js mu-load.js mu-pack.js preloader.js preloader_screen_bg.jpg preloader_panel_bg.jpg shell_login.js shell_login-touch.wasm solo-gear.js mount.js gear/muserver.data gear/muserver.js gear/muserver.wasm favicon.ico favicon-16x16.png favicon-32x32.png apple-touch-icon.png favicon.png icon-192.png lobby.jpg'.split(' ')
const worlds=read('mu-load.js').toString().match(/mu-[a-f0-9]{24}\.data/g)||[]
for(const name of [...list,...chunks,...worlds]){
 let data=read(name)
 if(name==='index.html')data=Buffer.from(data.toString().replace('复制本机链接','复制邀请链接').replace('仅限本机不同浏览器测试。','建议在同一局域网使用，跨网络连接取决于双方网络环境。'))
 if(name==='personal.js')data=Buffer.from(data.toString().replace('已复制本机邀请链接','已复制邀请链接'))
 const digest=hash(data),file=path.join(root,digest+'.bin')
 files[name]={hash:digest}
 if(fs.existsSync(file))continue
 const iv=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',key,iv)
 enc.setAAD(Buffer.from(name))
 const ciphertext=Buffer.concat([enc.update(data),enc.final()])
 fs.writeFileSync(file,Buffer.concat([iv,enc.getAuthTag(),ciphertext]))
}
const data=read('shell_login.data')
fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({size:data.length,source:hash(data),files,chunks},null,2)+'\n')
