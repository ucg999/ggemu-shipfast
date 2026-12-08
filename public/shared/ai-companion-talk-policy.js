// Choose an intention, never a prerecorded line. Generation stays off the game loop.
export function createTalkDirector(random = Math.random) {
 let recent = [], lastAdvice = -Infinity, lastNotice = -Infinity;
 const weights = { banter: 3, curious: 2, cheer: 2, company: 2, reminisce: 1, coach: 2 };
 return {
  next(scene, previous, now, visits = 1, allowAdvice = true, style = 'standard') {
   const spectator = style === 'spectator';
   const known = !!scene.players?.length;
   let moment;
   if(spectator && known && previous?.round && scene.round){
    if(scene.round.wins>previous.round.wins)moment='round-win';
    else if(scene.round.losses>previous.round.losses)moment='round-loss';
    else if(scene.round.phase===10&&previous.round.phase===10&&scene.round.wins===previous.round.wins&&scene.round.losses===previous.round.losses){
     if(previous.opponent?.hp-scene.opponent?.hp>=12)moment='good-hit';
     else if(previous.players?.[0]?.hp-scene.players[0].hp>=12)moment='player-hit';
    }
   }
   const event = moment || (known ? scene.players[0].hp < (spectator?25:15) ? 'low' : scene.enemies >= 4 ? 'crowd' : previous?.enemies > 0 && scene.enemies === 0 ? 'clear' : 'chat' : 'company');
   const stage = !spectator && known && previous?.stage != null && scene.stage !== previous.stage;
   let topic;
   if ((stage || moment || event === 'low' || event === 'crowd') && now - lastNotice >= (spectator?16000:65000)) {
    topic = 'react'; lastNotice = now;
   } else {
    const choices = spectator ? { watch:4, cheer:3, company:3, banter:2, curious:1, reminisce:1 } : weights;
    const pool = Object.entries(choices).filter(([key]) => !recent.includes(key) && (key !== 'coach' || allowAdvice && now - lastAdvice >= 75000) && (key !== 'reminisce' || visits > 1));
    let pick = random() * pool.reduce((sum, [, weight]) => sum + weight, 0);
    topic = pool.find(([, weight]) => (pick -= weight) < 0)?.[0] || pool[0][0];
   }
   recent = [...recent.slice(-1), topic];
   if (topic === 'coach') lastAdvice = now;
   return { topic, event: stage ? 'stage' : event, delay: spectator ? 6000 + Math.floor(random() * 5000) : 14000 + Math.floor(random() * 16000) };
  },
 };
}
