import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTalkDirector } from '../public/shared/ai-companion-talk-policy.js';

function random(seed = 73) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
test('long sessions vary topics, limit advice and repeated danger reminders', () => {
 const director = createTalkDirector(random()), seen = new Set();
 let coach = -Infinity, notice = -Infinity, last = [], now = 0, count = 0;
 const scene = { players: [{ hp: 10 }], enemies: 6, stage: 1 };
 for (let i = 0; i < 1000; i++) {
  const plan = director.next(scene, scene, now, 3); seen.add(plan.topic);
  assert(plan.delay >= 14000 && plan.delay < 30000);
  assert.equal(plan.event, 'low');
  if (plan.topic === 'react') { assert(now - notice >= 65000); notice = now; }
  else assert(!last.includes(plan.topic));
  if (plan.topic === 'coach') { assert(now - coach >= 75000); coach = now; count++; }
  last = [...last.slice(-1), plan.topic]; now += plan.delay;
 }
 assert.equal(seen.size, 7); assert(count > 50 && count < 250);
});
test('unknown scenes never claim battle events or invented shared memories', () => {
 const director = createTalkDirector(random());
 for (let i = 0; i < 200; i++) {
  const plan = director.next({ players: [], enemies: null, stage: null }, null, i * 25000, 1);
  assert.equal(plan.event, 'company'); assert(!['react','reminisce'].includes(plan.topic));
 }
});
test('a real new stage can prompt a reaction without forcing every line to react', () => {
 const director = createTalkDirector(random());
 assert.equal(director.next({ players:[{hp:30}], stage:2 }, {stage:1}, 0, 2).event, 'stage');
 assert.notEqual(director.next({ players:[{hp:30}], stage:3 }, {stage:2}, 20000, 2).topic, 'react');
});
test('voice-only cheerleaders never schedule teammate coaching',()=>{
 const director=createTalkDirector(random());
 for(let i=0;i<200;i++)assert.notEqual(director.next({players:[],stage:null},null,i*25000,3,false).topic,'coach');
});
test('Street Fighter spectators chat more often with varied watching topics',()=>{
 const spectator=createTalkDirector(random()),normal=createTalkDirector(random()),topics=new Set();
 let fast=0,slow=0;for(let i=0;i<200;i++){
  const scene={players:[{hp:100}],opponent:{hp:100},round:{phase:10,wins:0,losses:0},stage:0};
  const plan=spectator.next(scene,scene,i*11000,2,false,'spectator');topics.add(plan.topic);
  assert(plan.delay>=6000&&plan.delay<11000);assert.notEqual(plan.topic,'coach');fast+=plan.delay;
  slow+=normal.next(scene,scene,i*25000,2,false).delay;
 }assert(topics.has('watch'));assert(topics.size>=5);assert(fast<slow*.5);
});
test('spectator reactions follow native round counters and actual life deltas',()=>{
 const scene={players:[{hp:100}],opponent:{hp:100},round:{phase:10,wins:0,losses:0},stage:0};
 for(const [patch,event]of [[{round:{phase:12,wins:1,losses:0}},'round-win'],[{round:{phase:12,wins:0,losses:1}},'round-loss'],[{opponent:{hp:80}},'good-hit'],[{players:[{hp:80}]},'player-hit']]){
  const plan=createTalkDirector(random()).next({...scene,...patch},scene,0,1,false,'spectator');assert.equal(plan.event,event);assert.equal(plan.topic,'react');
 }
 const plan=createTalkDirector(random()).next({...scene,opponent:{hp:80},round:{phase:8,wins:0,losses:0}},scene,0,1,false,'spectator');assert.notEqual(plan.event,'good-hit');
});
