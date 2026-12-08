import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const root=new URL('../../public/65/',import.meta.url);
const config=JSON.parse(fs.readFileSync(new URL('assets/resources/config.9a3e8.json',root),'utf8'));
const texturePack='03cc0e065',packVersion=config.versions.import[config.versions.import.indexOf(texturePack)+1];
const pack=JSON.parse(fs.readFileSync(new URL(`assets/resources/import/03/${texturePack}.${packVersion}.json`,root),'utf8'));
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function uuid(value){let hex=value.slice(0,2);for(let i=2;i<22;i+=2)hex+=((alphabet.indexOf(value[i])<<6)|alphabet.indexOf(value[i+1])).toString(16).padStart(3,'0');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');}
for(const label of ['texture/bonus_loading/zh/bonus_loading','texture/free_spins/zh/free_spins','texture/big_win/zh/big_win'])test(`native Chinese scene atlas is packaged: ${label}`,()=>{
 const entry=Object.entries(config.paths).find(([id,value])=>value[0]===label&&config.types[value[1]]==='cc.Texture2D');assert.ok(entry,'locale texture is declared');
 const id=Number(entry[0]),index=config.packs[texturePack].indexOf(id);assert.ok(index>=0,'texture belongs to the declared packed metadata');
 const suffix=pack.data.split('|')[index].startsWith('1,')?'.jpg':'.png';const version=config.versions.native[config.versions.native.indexOf(id)+1];const value=uuid(config.uuids[id]);
 const file=new URL(`assets/resources/native/${value.slice(0,2)}/${value}.${version}${suffix}`,root);const bytes=fs.readFileSync(file);
 assert.ok(bytes.length>1000,'the resource contains real image data');if(suffix==='.png'){assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.ok(bytes.readUInt32BE(16)>0);assert.ok(bytes.readUInt32BE(20)>0);}else{assert.equal(bytes.readUInt16BE(0),0xffd8);}
});
