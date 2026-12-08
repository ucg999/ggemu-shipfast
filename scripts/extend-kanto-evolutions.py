"""Append complete Kanto families and requested legends from PokeAPI data."""
import csv
import io
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/poke-evolution-source'
CACHE.mkdir(parents=True, exist_ok=True)

def rows(name):
    path = CACHE / (name + '.csv')
    if not path.exists():
        path.write_bytes(urllib.request.urlopen('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/' + name + '.csv', timeout=30).read())
    return list(csv.DictReader(path.open(encoding='utf-8')))

species = rows('pokemon_species')
LEGEND_DEX = [249,250,251,642,643]
descendants = set(range(1, 152)) | set(LEGEND_DEX) | {447,448,674,675}
while True:
    expanded = descendants | {int(p['id']) for p in species if p['evolves_from_species_id'] and int(p['evolves_from_species_id']) in descendants}
    expanded |= {int(p['evolves_from_species_id']) for p in species if int(p['id']) in descendants and p['evolves_from_species_id']}
    if expanded == descendants:
        break
    descendants = expanded
names = {int(p['pokemon_species_id']): p['name'] for p in rows('pokemon_species_names') if p['local_language_id'] == '12'}
pokemon = {int(p['id']): p for p in rows('pokemon') if p['is_default'] == '1'}
stats = {}
for p in rows('pokemon_stats'):
    stats.setdefault(int(p['pokemon_id']), {})[int(p['stat_id'])] = int(p['base_stat'])
type_names = {1:'一般',2:'格斗',3:'飞行',4:'毒',5:'地面',6:'岩石',7:'虫',8:'幽灵',9:'钢',10:'火',11:'水',12:'草',13:'电',14:'超能',15:'冰',16:'龙',17:'恶',18:'妖精'}
types = {}
for p in rows('pokemon_types'):
    types.setdefault(int(p['pokemon_id']), []).append((int(p['slot']), type_names[int(p['type_id'])]))
skills = {
    169:('空气利刃','咬住'),182:('日光束','藤鞭'),186:('水炮','连环巴掌'),199:('精神强念','意念头锤'),
    212:('加农光炮','子弹拳'),230:('龙之波动','撞击'),233:('三重攻击','撞击'),242:('破坏光线','连环巴掌'),
    462:('电磁炮','撞击'),463:('破坏光线','舌舔'),464:('岩石炮','角撞'),465:('日光束','藤鞭'),
    466:('打雷','雷电拳'),467:('大字爆炎','火焰拳'),474:('破坏光线','撞击'),863:('铁蹄光线','金属爪'),
    866:('冰冻光束','连环巴掌'),900:('尖石攻击','劈开'),979:('暗影球','愤怒之拳'),
    173:('魅惑之声','拍击'),174:('魅惑之声','拍击'),236:('真空波','碎岩'),237:('真空波','三连踢'),
    238:('冰冻之风','拍击'),239:('电击','雷电拳'),240:('火花','火焰拳'),439:('幻象光线','拍击'),440:('魅惑之声','拍击'),
    249:('空气爆破','神鸟猛击'),250:('神圣之火','啄击'),251:('精神强念','拍击'),
    642:('打雷','雷电拳'),643:('青焰','龙爪'),
    674:('真气弹','空手劈'),675:('真气弹','咬碎'),
    447:('真空波','碎岩'),448:('波导弹','彗星拳'),
}
path = ROOT / 'src/lib/poke-arena-data.json'
data = json.loads(path.read_text(encoding='utf-8'))
lite_path = ROOT / 'public/poke-arena/lite/data.json'
lite = json.loads(lite_path.read_text(encoding='utf-8'))
bounds_path = ROOT / 'src/lib/poke-arena-sprite-bounds.json'
bounds = json.loads(bounds_path.read_text(encoding='utf-8'))
indices = {p[0]: i for i, p in enumerate(data['roster'])}
missing = sorted(descendants - indices.keys())

def asset(dex):
    path = ROOT / f'public/poke-arena/sprites/{dex}.png'
    if not path.exists():
        path.write_bytes(urllib.request.urlopen(f'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/{dex}.png', timeout=30).read())
    image = Image.open(io.BytesIO(path.read_bytes())).convert('RGBA')
    box = image.getbbox()
    if box is None:
        raise ValueError(f'Empty sprite: {dex}')
    x,y,right,bottom = box
    return dex,[x,y,right-x,bottom-y,*image.size]

with ThreadPoolExecutor(max_workers=4) as pool:
    assets = dict(pool.map(asset, missing))
for dex in missing:
    s = stats[dex]
    species_row = next(p for p in species if int(p['id']) == dex)
    indices[dex] = len(data['roster'])
    primary = sorted(types[dex])[0][1]
    skill,melee = skills[dex]
    data['roster'].append([dex,names[dex],primary,min(280,round(100+s[1]*1.15)),min(38,round(18+max(s[2],s[4])*.12)),round(max(.78,min(1.3,1.3-s[6]*.004)),2),skill])
    data['melee'].append(melee)
    data['types'][str(dex)] = [name for _,name in sorted(types[dex])]
    data['rates'][str(dex)] = int(species_row['capture_rate'])
    if '飞行' in data['types'][str(dex)]:
        data['flying'].append(indices[dex])
    bounds[str(dex)] = assets[dex]
    lite['bounds'][str(dex)] = assets[dex]
    lite['footprints'][str(dex)] = round(assets[dex][2]*.65,2)
    lite['heights'][str(dex)] = int(pokemon[dex]['height'])/10

branches = {'6': list(range(20,28))}
for parent in sorted(descendants):
    children = sorted(int(p['id']) for p in species if p['evolves_from_species_id'] == str(parent) and int(p['id']) in descendants)
    if not children:
        continue
    index = str(indices[parent])
    existing = data['evolutions'].get(index)
    targets = [indices[child] for child in children]
    if existing:
        targets = [existing[0]] + [child for child in targets if child != existing[0]]
        if data['roster'][existing[0]][0] in skills:
            incoming = any(p['id'] == str(parent) and int(p['evolves_from_species_id'] or 0) in indices for p in species)
            existing[1] = 7 if incoming else 3
    else:
        incoming = any(p['id'] == str(parent) and int(p['evolves_from_species_id'] or 0) in indices for p in species)
        data['evolutions'][index] = [targets[0],7 if incoming else 3]
    if len(targets)>1:
        branches[index] = targets
data['evolutionBranches'] = branches
replacement_dex = {35:173,39:174,106:236,107:236,124:238,125:239,126:240,122:439,113:440}
data['babyBases'] = {str(indices[parent]):indices[baby] for parent,baby in replacement_dex.items()}
data['selectable'] = list(dict.fromkeys(data['babyBases'].get(str(index),index) for index in data['selectable']))
for dex in [447,674]:
    if indices[dex] not in data['selectable']:
        data['selectable'].append(indices[dex])
for dex in LEGEND_DEX:
    if indices[dex] not in data['selectable']:
        data['selectable'].append(indices[dex])
    if indices[dex] not in data['legendaries']:
        data['legendaries'].append(indices[dex])
for parent in replacement_dex:
    evolution = data['evolutions'].get(str(indices[parent]))
    if evolution:
        evolution[1] = 7
data['waterOnlyDex'] = sorted(set(data['waterOnlyDex']) | {230})
for key in ['roster','melee','types','flying','waterOnlyDex','legendaries']:
    lite[key] = data[key]
for target,value in [(path,data),(lite_path,lite),(bounds_path,bounds)]:
    target.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print(json.dumps({'added':missing,'total':len(data['roster']),'branches':branches},ensure_ascii=False))
