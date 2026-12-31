import qianddEncoded from '#/lib/private/qiandd.encrypted.base64?raw'
let qianddBytes:Promise<Uint8Array>|undefined
const loadQianddRom=()=>qianddBytes??=decryptRom(qianddEncoded,import.meta.env.DEV?process.env.XYDN_ROM_KEY:(env as unknown as {XYDN_ROM_KEY?:string}).XYDN_ROM_KEY,'qiandd').catch(error=>{qianddBytes=undefined;throw error})
import meirenxjEncoded from '#/lib/private/meirenxj.encrypted.base64?raw'
let meirenxjBytes:Promise<Uint8Array>|undefined
const loadMeirenxjRom=()=>meirenxjBytes??=decryptRom(meirenxjEncoded,import.meta.env.DEV?process.env.XYDN_ROM_KEY:(env as unknown as {XYDN_ROM_KEY?:string}).XYDN_ROM_KEY,'meirenxj').catch(error=>{meirenxjBytes=undefined;throw error})
import baowangEncoded from '#/lib/private/baowang.encrypted.base64?raw'
let baowangBytes:Promise<Uint8Array>|undefined
const loadBaowangRom=()=>baowangBytes??=decryptRom(baowangEncoded,import.meta.env.DEV?process.env.XYDN_ROM_KEY:(env as unknown as {XYDN_ROM_KEY?:string}).XYDN_ROM_KEY,'baowang').catch(error=>{baowangBytes=undefined;throw error})
import cjbqEncoded from '#/lib/private/cjbq.encrypted.base64?raw'
let cjbqBytes:Promise<Uint8Array>|undefined
const loadCjbqRom=()=>cjbqBytes??=decryptRom(cjbqEncoded,import.meta.env.DEV?process.env.CJBQ_ROM_KEY:(env as unknown as {CJBQ_ROM_KEY?:string}).CJBQ_ROM_KEY,'cjbq').catch(error=>{cjbqBytes=undefined;throw error})
import xydnEncoded from '#/lib/private/xydn.encrypted.base64?raw'
import { decryptRom } from '#/lib/encrypted-rom'
let xydnBytes:Promise<Uint8Array>|undefined
const loadXydnRom=()=>xydnBytes??=decryptRom(xydnEncoded,import.meta.env.DEV?process.env.XYDN_ROM_KEY:(env as unknown as {XYDN_ROM_KEY?:string}).XYDN_ROM_KEY).catch(error=>{xydnBytes=undefined;throw error})
import sdmg2641cEncoded from '#/lib/private/sdmg2641c.base64?raw'
let sdmg2641cBytes: Uint8Array | undefined
import ougonhaib1Encoded from '#/lib/private/ougonhaib1.base64?raw'
let ougonhaib1Bytes: Uint8Array | undefined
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
import xfkddzEncoded from '#/lib/private/xfkddz.encrypted.base64?raw'
let xfkddzBytes:Promise<Uint8Array>|undefined
const loadXfkddzRom=()=>xfkddzBytes??=decryptRom(xfkddzEncoded,import.meta.env.DEV?process.env.XYDN_ROM_KEY:(env as unknown as {XYDN_ROM_KEY?:string}).XYDN_ROM_KEY,'xfkddz').catch(error=>{xfkddzBytes=undefined;throw error})
const activeHandle=({request}:{request:Request})=>new URL(request.url).searchParams.get('game')==='xfkddz'
 ? protectedRom(request,configuration() as unknown as RomEnvironment,loadXfkddzRom,Date.now(),'xfkddz')
 : new URL(request.url).searchParams.get('game')==='qiandd'?protectedRom(request,configuration() as unknown as RomEnvironment,loadQianddRom,Date.now(),'qiandd'):
new URL(request.url).searchParams.get('game')==='meirenxj'?protectedRom(request,configuration() as unknown as RomEnvironment,loadMeirenxjRom,Date.now(),'meirenxj'):
new URL(request.url).searchParams.get('game')==='baowang'?protectedRom(request,configuration() as unknown as RomEnvironment,loadBaowangRom,Date.now(),'baowang'):
 new URL(request.url).searchParams.get('game')==='cjbq'?protectedRom(request,configuration() as unknown as RomEnvironment,loadCjbqRom,Date.now(),'cjbq'):new URL(request.url).searchParams.get('game')==='xydn'?protectedRom(request,configuration() as unknown as RomEnvironment,loadXydnRom,Date.now(),'xydn'):new URL(request.url).searchParams.get('game')==='sdmg2641c' ? protectedRom(request, configuration() as unknown as RomEnvironment, ()=>sdmg2641cBytes??=Uint8Array.from(atob(sdmg2641cEncoded),c=>c.charCodeAt(0)),Date.now(),'sdmg2641c') : new URL(request.url).searchParams.get('game')==='ougonhaib1' ? protectedRom(request, configuration() as unknown as RomEnvironment, ()=>ougonhaib1Bytes??=Uint8Array.from(atob(ougonhaib1Encoded),c=>c.charCodeAt(0)),Date.now(),'ougonhaib1') : new URL(request.url).searchParams.get('game')==='tenkaibb'
 ? protectedRom(request,configuration() as unknown as RomEnvironment,loadTenkaibbRom,Date.now(),'tenkaibb')
 : new URL(request.url).searchParams.get('game')==='cjddzsp'?protectedRom(request,configuration() as unknown as RomEnvironment,loadCjddzspRom,Date.now(),'cjddzsp'):new URL(request.url).searchParams.get('game')==='jzcf'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>jzcfRom??=Uint8Array.from(atob(jzcfEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'jzcf'):new URL(request.url).searchParams.get('game')==='msaiche'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>msaicheRom??=Uint8Array.from(atob(msaicheEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'msaiche'):new URL(request.url).searchParams.get('game')==='dahuaxy'?protectedRom(request,configuration() as unknown as RomEnvironment,()=>dahuaxyRom??=Uint8Array.from(atob(dahuaxyEncoded.trim()),c=>c.charCodeAt(0)),Date.now(),'dahuaxy'):protectedRom(request,configuration() as unknown as RomEnvironment,load)
const handle=activeHandle
export const Route=createFileRoute('/api/arcade-rom')({server:{handlers:{GET:handle,POST:handle,HEAD:handle}}})
