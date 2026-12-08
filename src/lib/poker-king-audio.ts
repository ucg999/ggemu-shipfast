import * as Tone from 'tone'
export class PokerAudio {
 private context: Tone.Context | null = null
 private synth: Tone.PolySynth | null = null
 private noise: Tone.NoiseSynth | null = null
 private muted=false
 setMuted(value:boolean){this.muted=value;if(value){this.synth?.releaseAll();if(this.context)this.context.destination.mute=true}else if(this.context)this.context.destination.mute=false}
 unlock(){
  try {
   if(!this.context){
    this.context=new Tone.Context({latencyHint:'interactive'})
    this.synth=new Tone.PolySynth({context:this.context,voice:Tone.Synth,options:{oscillator:{type:'triangle'},envelope:{attack:.005,decay:.08,sustain:.1,release:.2},volume:-12}}).connect(this.context.destination)
    this.noise=new Tone.NoiseSynth({context:this.context,volume:-12,noise:{type:'white'},envelope:{attack:.001,decay:.055,sustain:0,release:.04}}).connect(this.context.destination)
    this.context.destination.mute=this.muted
   }
   void this.context.resume().catch(()=>{})
  } catch { /* Audio failure must not interrupt gameplay. */ }
 }
 play(kind:'deal'|'flip'|'hold'|'release'|'bet'|'win'|'lose'|'jackpot') {
  if(this.muted||!this.context||this.context.state!=='running')return
  const time=this.context.now()+.01
  try {
   if(kind==='deal'||kind==='flip'){this.noise?.triggerAttackRelease(.055,time);return}
   const notes=kind==='jackpot'?['C5','E5','G5','C6','E6','G6','C7']:kind==='win'?['C5','E5','G5','C6']:kind==='lose'?['E3','C3']:kind==='release'?['G4']:kind==='hold'?['E5','A5']:['C5']
   notes.forEach((note,i)=>this.synth?.triggerAttackRelease(note,.10,time+i*.12))
  } catch { /* Rapid input should never interrupt the game. */ }
 }
 dispose(){this.synth?.dispose();this.noise?.dispose();void this.context?.close();this.context=null}
}
