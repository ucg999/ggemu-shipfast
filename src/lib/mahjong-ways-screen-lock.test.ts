import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
test('double clicks cannot propagate into fullscreen handlers; normal taps and single-touch movement are preserved',()=>{
 const listeners=new Map();vm.runInNewContext(fs.readFileSync(new URL('../../public/mahjong-ways/screen-lock.js',import.meta.url),'utf8'),{document:{addEventListener(type,handler){listeners.set(type,handler);}}});
 const event=(extra={})=>({cancelable:true,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...extra});
 const double=event();listeners.get('dblclick')(double);assert.equal(double.prevented,true);assert.equal(double.stopped,true);assert.equal(listeners.has('click'),false);
 const one=event({touches:[{}]});listeners.get('touchmove')(one);assert.equal(one.prevented,false);const two=event({touches:[{},{}]});listeners.get('touchmove')(two);assert.equal(two.prevented,true);
 const scroll=event({ctrlKey:false});listeners.get('wheel')(scroll);assert.equal(scroll.prevented,false);const zoom=event({ctrlKey:true});listeners.get('wheel')(zoom);assert.equal(zoom.prevented,true);
});
