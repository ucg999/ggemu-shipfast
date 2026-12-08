import { useRef,useState } from 'react'
import type { PointerEvent,ReactNode } from 'react'

export function PokeTeamDragCard({slot,name,locked,onReorder,children}:{slot:number;name:string;locked:boolean;onReorder:(from:number,to:number)=>void;children:ReactNode}){
 const origin=useRef<{id:number;x:number;y:number;dragging:boolean}|null>(null)
 const [offset,setOffset]=useState<{x:number;y:number}|null>(null)
 const finish=(event:PointerEvent<HTMLElement>,cancel=false)=>{
  const start=origin.current
  if(!start||start.id!==event.pointerId)return
  let target=slot
  if(start.dragging&&!cancel&&!locked){
   const cards=event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[data-challenge-slot]')??[]
   for(const card of cards){
    if(Number(card.dataset.challengeSlot)===slot)continue
    const rect=card.getBoundingClientRect()
    if(event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom)target=Number(card.dataset.challengeSlot)
   }
  }
  origin.current=null;setOffset(null)
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)
  if(target!==slot)onReorder(slot,target)
 }
 return <article data-challenge-slot={slot} className={'pc-drag-card'+(offset?' is-dragging':'')} tabIndex={locked?-1:0} aria-disabled={locked} aria-label={`${name}，第${slot+1}位，可拖动换位或使用方向键`} style={offset?{transform:`translate(${offset.x}px,${offset.y}px)`}:undefined}
  onPointerDown={event=>{
   if(locked||event.button!==0||(event.target as HTMLElement).closest('input,select,button,label,a'))return
   origin.current={id:event.pointerId,x:event.clientX,y:event.clientY,dragging:false}
   event.currentTarget.setPointerCapture(event.pointerId)
  }}
  onPointerMove={event=>{
   const start=origin.current;if(!start||start.id!==event.pointerId||locked)return
   const x=event.clientX-start.x,y=event.clientY-start.y
   if(!start.dragging&&Math.max(Math.abs(x),Math.abs(y))<8)return
   start.dragging=true;setOffset({x,y})
  }}
  onPointerUp={event=>finish(event)} onPointerCancel={event=>finish(event,true)}
  onLostPointerCapture={()=>{origin.current=null;setOffset(null)}}
  onKeyDown={event=>{
   if(locked||(event.target as HTMLElement).closest('input,select,button,label,a'))return
   const delta=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0
   if(!delta)return;event.preventDefault();const target=slot+delta
   const count=event.currentTarget.parentElement?.querySelectorAll('[data-challenge-slot]').length??0
   if(target>=0&&target<count)onReorder(slot,target)
  }}>{children}</article>
}
