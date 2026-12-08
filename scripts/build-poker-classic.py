"""Build the complete classic four-color Poker King deck with vector pips and framed courts."""
import copy
from pathlib import Path
import xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
NS='http://www.w3.org/2000/svg'
XLINK='http://www.w3.org/1999/xlink'
ET.register_namespace('',NS)
ET.register_namespace('xlink',XLINK)
source=ET.parse(ROOT/'public/poker-king/source.svg').getroot()
lookup={e.get('id'):e for e in source.iter() if e.get('id')}
out=ROOT/'public/poker-king/classic'
out.mkdir(exist_ok=True)
colors={'spade':'#17202b','heart':'#c72e42','diamond':'#d97317','club':'#135b47'}
positions={
2:[(84,65),(84,180)],3:[(84,65),(84,122),(84,180)],
4:[(60,67),(108,67),(60,178),(108,178)],
5:[(60,67),(108,67),(84,122),(60,178),(108,178)],
6:[(60,67),(108,67),(60,122),(108,122),(60,178),(108,178)],
7:[(60,67),(108,67),(84,94),(60,122),(108,122),(60,178),(108,178)],
8:[(60,67),(108,67),(84,94),(60,122),(108,122),(84,150),(60,178),(108,178)],
9:[(60,62),(108,62),(60,102),(108,102),(84,122),(60,142),(108,142),(60,182),(108,182)],
10:[(60,62),(108,62),(84,82),(60,102),(108,102),(60,142),(108,142),(84,162),(60,182),(108,182)]}
def add(parent,name,attrs=None,text=None):
 e=ET.SubElement(parent,f'{{{NS}}}{name}',attrs or {})
 if text:e.text=text
 return e
for suit,color in colors.items():
 for rank in list(range(1,11))+['jack','queen','king']:
  face=str(rank) if isinstance(rank,int) and rank!=1 else 'A' if rank==1 else {'jack':'J','queen':'Q','king':'K'}[rank]
  root=ET.Element(f'{{{NS}}}svg',{'viewBox':'0 0 169 245','width':'169','height':'245'})
  root.append(ET.Comment('Classic layout derived from SVG-cards; David Bellot and Huub de Beer; LGPL-2.1.'))
  defs=add(root,'defs')
  symbol=copy.deepcopy(lookup[suit]);symbol.set('id','classic-pip')
  for child in symbol.iter():
   child.set('fill',color)
   if 'style' in child.attrib: child.set('style',child.get('style').replace('#e6180a',color))
  defs.append(symbol)
  add(root,'rect',{'x':'1','y':'1','width':'167','height':'243','rx':'11','fill':'#fffefa','stroke':'#d1cec4','stroke-width':'1.4'})
  add(root,'rect',{'x':'6','y':'6','width':'157','height':'233','rx':'7','fill':'none','stroke':color,'stroke-opacity':'.19','stroke-width':'.65'})
  def pip(parent,x,y,scale=1,rotation=180):
   group=add(parent,'g',{'data-pip':'true','transform':f'translate({x},{y}) rotate({rotation}) scale({scale})'})
   for shape in symbol:
    item=copy.deepcopy(shape)
    for element in item.iter(): element.attrib.pop('id',None)
    group.append(item)
  for transform in ['', 'rotate(180 84.5 122.5)']:
   corner=add(root,'g',{'transform':transform} if transform else {})
   add(corner,'text',{'x':'22','y':'37','text-anchor':'middle','font-family':'Georgia, Times New Roman, serif','font-size':'25' if face=='10' else '29','font-weight':'600','fill':color},face)
   pip(corner,22,53,.8)
  if rank in ['jack','queen','king']:
   original=ET.parse(ROOT/f'public/poker-king/four-color/{suit}_{rank}.svg').getroot()
   for definition in original.find(f'{{{NS}}}defs'):defs.append(copy.deepcopy(definition))
   add(root,'rect',{'x':'35','y':'38','width':'99','height':'169','rx':'3','fill':color,'fill-opacity':'.045','stroke':color,'stroke-width':'1'})
   art=add(root,'svg',{'x':'37','y':'40','width':'95','height':'165','viewBox':'28 28 113 188','preserveAspectRatio':'xMidYMid meet','overflow':'hidden'})
   add(art,'use',{f'{{{XLINK}}}href':f'#{suit}_{rank}'})
  elif rank==1:
   pip(root,84.5,120,4.25)
   add(root,'text',{'x':'84.5','y':'179','text-anchor':'middle','font-family':'Arial, sans-serif','font-size':'8','letter-spacing':'2','fill':color},'ACE')
  else:
   for x,y in positions[rank]:pip(root,x,y,1.4 if rank<9 else 1.23,0 if y>123 else 180)
  ET.ElementTree(root).write(out/f'{suit}_{rank}.svg',encoding='utf-8',xml_declaration=True)
# A matching joker face and back complete the new deck.
joker=f'''<svg xmlns="{NS}" viewBox="0 0 169 245"><rect x="1" y="1" width="167" height="243" rx="11" fill="#fffefa" stroke="#d1cec4"/><rect x="7" y="7" width="155" height="231" rx="7" fill="none" stroke="#e6cc9c"/><g fill="#8e6030" font-family="Georgia,serif" text-anchor="middle"><text x="24" y="37" font-size="25">★</text><text x="145" y="228" font-size="25">★</text><text x="85" y="151" font-size="94">♛</text><text x="85" y="184" font-size="15" letter-spacing="3">JOKER</text><text x="85" y="202" font-size="9" letter-spacing="2">WILD CARD</text></g><path d="M 51 93 Q 85 44 118 93 L 106 74 L 85 86 L 65 74 Z" fill="#c72e42"/></svg>'''
(out/'joker.svg').write_text(joker,encoding='utf8')
back=f'''<svg xmlns="{NS}" viewBox="0 0 169 245"><defs><pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M 6 0 L 12 6 L 6 12 L 0 6 Z" fill="none" stroke="#b8a379" stroke-opacity=".28" stroke-width=".8"/></pattern></defs><rect x="1" y="1" width="167" height="243" rx="11" fill="#fffefa" stroke="#d1cec4"/><rect x="7" y="7" width="155" height="231" rx="7" fill="#742232"/><rect x="11" y="11" width="147" height="223" rx="4" fill="url(#grid)" stroke="#c7a66b"/><path d="M 84.5 57 L 132 122.5 L 84.5 188 L 37 122.5 Z" fill="#142c34" stroke="#c7a66b"/><g fill="#d7bd88" text-anchor="middle"><text x="84.5" y="128" font-size="44">♛</text><text x="84.5" y="149" font-family="Arial" font-size="9" letter-spacing="2">POKER KING</text></g></svg>'''
(out/'back.svg').write_text(back,encoding='utf8')
print('Generated classic deck: 52 cards, joker and back')
