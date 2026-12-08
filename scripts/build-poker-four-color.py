"""Build a local four-color vector deck from the licensed SVG-cards source."""
import copy
import pathlib
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
NS = 'http://www.w3.org/2000/svg'
XLINK = 'http://www.w3.org/1999/xlink'
ET.register_namespace('', NS)
ET.register_namespace('xlink', XLINK)
source = ET.parse(ROOT / 'public/poker-king/source.svg').getroot()
by_id = {node.get('id'): node for node in source.iter() if node.get('id')}
output = ROOT / 'public/poker-king/four-color'
output.mkdir(exist_ok=True)
colors = {'spade': '#17191c', 'heart': '#c82638', 'diamond': '#df740d', 'club': '#145340'}

def references(node):
    return {value[1:] for child in node.iter() for key, value in child.attrib.items() if key.endswith('href') and value.startswith('#')}

for suit, color in colors.items():
    for rank in [str(n) for n in range(1, 11)] + ['jack', 'queen', 'king']:
        card_id = f'{suit}_{rank}'
        selected = set()
        pending = [card_id]
        while pending:
            name = pending.pop()
            if name in selected:
                continue
            selected.add(name)
            pending.extend(references(by_id[name]) - selected)
        root = ET.Element(f'{{{NS}}}svg', {'viewBox': '0 0 169.075 244.640', 'width': '169.075', 'height': '244.640'})
        root.append(ET.Comment('Modified four-color deck; SVG-cards by David Bellot and Huub de Beer; LGPL-2.1. Source: ../source.svg'))
        defs = ET.SubElement(root, f'{{{NS}}}defs')
        for name in sorted(selected):
            node = copy.deepcopy(by_id[name])
            for child in node.iter():
                style = child.get('style', '')
                if suit in ['heart', 'diamond']:
                    style = style.replace('#e6180a', color)
                if name == suit:
                    child.set('fill', color)
                if child.tag.endswith('use') and (child.get(f'{{{XLINK}}}href', '').startswith('#n_') or child.get(f'{{{XLINK}}}href', '') in ['#jack', '#queen', '#king']):
                    child.set('fill', color)
                    if suit in ['spade', 'club']:
                        style = style.replace('#000000', color)
                if name == 'base':
                    style = style.replace('#FFFFFF', '#ffffff').replace('stroke:#000000', 'stroke:none').replace('stroke-width:2.5', 'stroke-width:0')
                if style:
                    child.set('style', style)
            defs.append(node)
        ET.SubElement(root, f'{{{NS}}}use', {f'{{{XLINK}}}href': f'#{card_id}'})
        ET.ElementTree(root).write(output / f'{card_id}.svg', encoding='utf-8', xml_declaration=True)
print('Generated 52 four-color SVG cards')
