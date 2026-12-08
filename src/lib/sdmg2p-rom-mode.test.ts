import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateRawSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const root=new URL('../../public/arcade-sdmg2p/',import.meta.url)
test('the base ROM is the verified standard program so a missing cycle script cannot enable every hand',()=>{
 const zip=readFileSync(new URL('sdmg2p.zip',root));let program:Buffer|undefined
 for(let i=0;i<zip.length-46;i++)if(zip.readUInt32LE(i)===0x02014b50){
  const name=zip.subarray(i+46,i+46+zip.readUInt16LE(i+28)).toString()
  if(!name.endsWith('.u21'))continue
  const offset=zip.readUInt32LE(i+42),start=offset+30+zip.readUInt16LE(offset+26)+zip.readUInt16LE(offset+28)
  const data=zip.subarray(start,start+zip.readUInt32LE(i+20))
  program=zip.readUInt16LE(i+10)===8?inflateRawSync(data):data;break
 }
 assert.ok(program)
 assert.equal(createHash('sha1').update(program).digest('hex'),'8b55a80da30f4233c862bb5d8a79a76af634a296')
 assert.equal(program[0x38073],0x4a)
 assert.equal(program[0x34420],0x76)
})
test('page loads the restored ROM and uses the original ROM cycle while disabling the experimental draw mode',()=>{
 const html=readFileSync(new URL('index.html',root),'utf8'),player=readFileSync(new URL('player.js',root),'utf8')
 assert.equal(html.includes('chance-cycle.js?v=ordinary-reach-5-reward-1'),true)
 assert.equal(html.includes('winning-hand.js'),false)
 assert.equal(html.includes('guaranteed-win'),false)
 assert.equal(player.includes('onSdmg2pDraw'),false)
 assert.ok(player.includes('sdmg2p.zip?v=ordinary-reach-5-reward-1'))
})
