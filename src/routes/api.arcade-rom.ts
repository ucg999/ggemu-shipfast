import tenkaibbEncoded from '#/lib/private/tenkaibb.base64?raw'
let tenkaibbRom: Uint8Array | undefined
const loadTenkaibbRom = () => tenkaibbRom ??= Uint8Array.from(atob(tenkaibbEncoded), c => c.charCodeAt(0))
import cjddzspEncoded from '#/lib/private/cjddzsp.base64?raw'
let cjddzspRom:Uint8Array|undefined
function loadCjddzspRom(){if(cjddzspRom)return cjddzspRom;const binary=atob(cjddzspEncoded.trim());const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return cjddzspRom=bytes}
import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { protectedRom, type RomEnvironment } from '#/lib/protected-rom'
import encoded from '#/lib/private/tswxp.base64?raw'
import dahuaxyEncoded from '#/lib/private/dahuaxy.base64?raw'
import msaicheEncoded from '#/lib/private/msaiche.base64?raw'
import jzcfEncoded from '#/lib/private/jzcf.base64?raw'
let jzcfRom:Uint8Array|undefined
let msaicheRom:Uint8Array|undefined
let dahuaxyRom:Uint8Array|undefined
let rom:Uint8Array|undefined
const load=()=>rom??=(Uint8Array.from(atob(encoded.trim()),c=>c.charCodeAt(0)))
const configuration=()=>import.meta.env.DEV?{...env,ROM_ACCESS_SECRET:env.ROM_ACCESS_SECRET||process.env.ROM_ACCESS_SECRET}:env
const handle=({request}:{request:Request})=>new URL(request.url).searchParams.get('game')==='tenkaibb'
 ? protectedRom(request,configuration() as unknown as RomEnvironment,loadTenkaibbRom,Date.now(),'tenkaibb')
 : new URL(request.url).searchParams.get('game')==='cjddzsp'?protectedRom(request,configuration() as unknown as RomEnvironment,loadCjddzspRom,Date.now(),'cjddzsp'):new URL(request.url).searchParams.get('game')==='jzcf'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>jzcfRom??=Uint8Array.from(atob(jzcfEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'jzcf'):new URL(request.url).searchParams.get('game')==='msaiche'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>msaicheRom??=Uint8Array.from(atob(msaicheEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'msaiche'):new URL(request.url).searchParams.get('game')==='dahuaxy'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>dahuaxyRom??=Uint8Array.from(atob(dahuaxyEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'dahuaxy'):protectedRom(request,configuration() as unknown as RomEnvironment,load)
export const Route=createFileRoute('/api/arcade-rom')({server:{handlers:{GET:handle,POST:handle,HEAD:handle}}})
