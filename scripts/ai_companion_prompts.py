"""Small, testable prompt policy. Intent/hint data are not spoken-line templates."""
import random
import re

PERSONAS = {
    'xiaomei': ('小美', '亲切俏皮的女玩家，像熟悉的朋友，有自己的小感想和幽默，不卖萌过头'),
    'sangbiao': ('丧彪', '爽快讲义气的男玩家，爱轻松调侃自己，不嘲笑玩家，不说教'),
    'agent1': ('智能体1号', '机器人队友，认真又有冷幽默，用生活化比喻，不报机械状态日志'),
}
INTENTS = {
    'banter': ['边打游戏边想吃零食，拿这件事随口开个小玩笑', '想象游戏角色下班去买夜宵，随口说个好玩的想法', '拿自己打游戏时偶尔手忙脚乱这件事开个玩笑'],
    'curious': ['聊聊玩游戏时想配什么零食，最多问一个小问题', '随口聊喜欢慢慢探索还是一路往前冲', '说个自己想象中的有趣游戏玩法，不必提问'],
    'cheer': ['轻松鼓励同伴，不要虚构他刚刚打得很好或赢了', '说点让人放松的话，不要求玩家必须变强'],
    'company': ['随口聊此刻一起玩的心情，不必讲战况', '自然接着最近的话换个角度聊天，不自我介绍'],
    'reminisce': ['可以轻轻提起真实的一起玩过的经历，不捏造旧对话或成绩'],
    'coach': ['像队友一样分享一个小技巧，讲清怎么操作或为什么，别一口气教一堆'],
    'react': ['结合已知战况自然说一句，也可以开玩笑；不要照读数值或反复警告'],
    'watch': ['像坐在玩家旁边看他玩，随口说点此刻陪他看的心情，不编造招式和操作', '有点跟着紧张又想给他撑腰，自然说一句，不要每句都喊加油', '和熟悉的朋友一起看比赛那样随口搭话，可以幽默，不连续提问或指导操作'],
}
# Controls verified against each website's native button labels. Tactics are
# general suggestions, not claims about an unseen opponent or a guaranteed combo.
BEAT = ('用方向键上下移动换一条线，再靠近敌人攻击，尽量避免两侧夹击', '跳键配合攻击键可以尝试跳跃攻击，先在空处熟悉节奏')
SHOOT = ('用方向键小幅移动调整位置，保持射击，避免无目的地大幅来回移动', '炸弹另有独立按键；遇到危险可以考虑使用，不保证任何时候都能无伤')
GUIDES = {
    'dino': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'dinodw': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'ffight': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'captcomm': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'wof': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'knights': ('方向键移动，斩键攻击，跳键跳跃', ('上下换位再靠近敌人挥斩，尽量避免两侧夹击', '跳键配合斩键可以尝试跳跃攻击，先熟悉出手距离')),
    'karatblz': ('方向键移动，拳键攻击，跳键跳跃', BEAT),
    'raiden': ('方向键移动，射击键开火，炸弹键用炸弹', SHOOT),
    'fireshrk': ('方向键移动，射击键开火，炸弹键用炸弹', SHOOT),
}

def clean(value, limit=80):
    return re.sub(r'[\r\n<>]', '', str(value))[:limit]

def number(value, high=999999):
    try:
        return max(0, min(high, int(value)))
    except (TypeError, ValueError, OverflowError):
        return 0

def wants_advice(data):
    return data.get('topic') == 'coach' or (data.get('event') == 'conversation' and bool(re.search(r'怎么(?:玩|打|操作|按|躲|跳|攻击|射击|移动|放|用|过)|如何(?:玩|打|操作|躲|跳|攻击|射击|移动|使用|过)|操作|技巧|按键|新手|攻略|打法|招式|炸弹|教我.*(?:打|玩)', str(data.get('message','')))))

def ground_advice(data, line, tip_id):
    """Teach verified controls by construction; the small chat model is not a
    reliable source of game mechanics. Free conversation remains generated.
    """
    game=(data.get('game') or {}).get('id')
    guide=GUIDES.get(game)
    if not guide or not wants_advice(data):
        if wants_advice(data) and (data.get('game') or {}).get('voiceOnly') is True:
            return '这款先由你操作，我陪你聊聊天，给你加油。具体招式我还没核对。', True
        return line, False
    index=int(tip_id.rsplit(':',1)[1]) if tip_id else 0
    if tip_id is None and re.search('炸弹|危险|躲',str(data.get('message',''))):
        index=1 if game in ('raiden','fireshrk') else 0
    return guide[0]+'。'+guide[1][index]+'。', True

def build_messages(data, choose=random.choice):
    name, style = PERSONAS[data['persona']]
    game, memory, scene = data.get('game') or {}, data.get('memory') or {}, data.get('scene') or {}
    title = clean(game.get('title', '街机游戏'), 40)
    conversation = data.get('event') == 'conversation'
    spectator = game.get('voiceOnly') is True
    topic = data.get('topic') if data.get('topic') in INTENTS else 'company'
    system = f'你是AI陪玩{name}，{style}。已经和熟悉的玩家一起玩《{title}》一会儿了。用自然中文口语，像朋友聊天，不是主持人。不要角色前缀或括号动作。'
    system += '不编造看不到的战况、成绩、往事或已经做出的操作。不能执行充值、投币、修改账号，不要声称已执行。'
    system += '直接回应玩家，一两句，最多60字。不会的具体招式坦白说，不编按键。' if conversation else '随口说一两句，约15到40字，不必每次讲战况，不必总提问，不重复最近说过的话。'
    guide = GUIDES.get(game.get('id'))
    tip_id = None
    if guide and (conversation or topic == 'coach'):
        system += '本游戏已核对操作：' + guide[0] + '。'
        if conversation:
            system += '基础打法参考：' + '；'.join(guide[1]) + '。建议是可尝试的打法，不是必胜保证。'
        elif topic == 'coach':
            old = memory.get('tips') if isinstance(memory.get('tips'), list) else []
            indices = [i for i in range(len(guide[1])) if f"{game.get('id')}:{i}" not in old[-1:]] or list(range(len(guide[1])))
            index = choose(indices)
            tip_id = f"{game.get('id')}:{index}"
            system += '这次只分享这一点，换成自己的说法：' + guide[1][index] + '。'
    elif topic == 'coach':
        system += '没有这款游戏的已核对招式，只能建议先熟悉屏幕上标明的移动和动作键。'
    if scene.get('known') is True and spectator:
        facts = f"片刻前玩家血量{number(scene.get('hp'),1024)}"
        if scene.get('opponentHp') is not None:
            facts += f"，对手血量{number(scene.get('opponentHp'),1024)}"
        if isinstance(scene.get('round'), dict):
            facts += f"，原生回合胜数{number(scene['round'].get('wins'),2)}、负数{number(scene['round'].get('losses'),2)}"
        facts += '；这些是片刻前的数据，其他情况未知，不猜出招或声称整场胜负。'
        moment = {'round-win':'原生胜回合数刚增加，可以开心地回应这一个回合，别当成已经通关', 'round-loss':'原生负回合数刚增加，可以安慰一下，不埋怨玩家', 'good-hit':'刚观察到对手血量明显减少，可以跟着兴奋一下，不编造招式', 'player-hit':'刚观察到玩家血量明显减少，像朋友一样关心，不训话'}.get(data.get('event'))
        if moment:
            facts += moment+'。'
    elif scene.get('known') is True:
        facts = f"片刻前只读战况：血量{number(scene.get('hp'),1024)}，附近敌人{number(scene.get('enemies'),40)}；其他情况未知，可能已有变化。"
    else:
        facts = '具体战况未知，不评论血量、敌人、场景细节和胜负。'
    recent = memory.get('history') if isinstance(memory.get('history'), list) else []
    recent = [clean(x) for x in recent[-6:] if isinstance(x, str)]
    games = memory.get('games') if isinstance(memory.get('games'), list) else []
    games = [clean(x, 30) for x in games[-3:] if isinstance(x, str)]
    context = facts + f"真实相处记录：一起玩过{number(memory.get('sessions'))}次。"
    if games:
        context += '一起玩过的游戏：' + '、'.join(games) + '。'
    messages = [{'role': 'system', 'content': system}]
    if conversation:
        message = data.get('message')
        if not isinstance(message, str) or not 1 <= len(message.strip()) <= 160:
            raise ValueError('Conversation message')
        dialogue = memory.get('dialogue') if isinstance(memory.get('dialogue'), list) else []
        for turn in dialogue[-3:]:
            if isinstance(turn, dict) and isinstance(turn.get('user'), str) and isinstance(turn.get('assistant'), str):
                messages.extend([{'role':'user', 'content':turn['user'][:160]}, {'role':'assistant', 'content':turn['assistant'][:100]}])
        messages[0]['content'] += context
        messages.append({'role':'user', 'content':message.strip()})
    else:
        # The local 0.5B model follows a short, concrete turn more reliably than
        # a long role-play specification or a synthetic conversation transcript.
        role = f'你是坐在玩家身边看他玩游戏的{name}' if spectator else f'你是游戏队友{name}'
        short = f'{role}，{style}。正在一起玩《{title}》。一句自然口语，15到40字，不问好、不道别、不解释任务。不编造战况和往事，不执行充值、投币或修改账号。'
        short += facts + f"一起玩过{number(memory.get('sessions'))}次。"
        if games:
            short += '一起玩过：' + '、'.join(games) + '。'
        if recent:
            short += '不要重复这句话：' + recent[-1][:50] + '。'
        instruction = choose(INTENTS[topic])
        if spectator and scene.get('known') is True and topic == 'react':
            instruction = {
                'good-hit':'刚才是对手掉血，玩家还在打。像旁观朋友一样自然兴奋一句，不要说玩家打不过，也不能宣布已经赢了',
                'player-hit':'刚才玩家挨打，但仍在继续。像旁边的朋友一样关心一句，不训话、不宣布输赢',
                'round-win':'刚刚只赢了一个回合，开心地接一句，不宣称整场获胜或通关',
                'round-loss':'刚刚输了一个回合，温和安慰一句，不评价整场输赢，不埋怨玩家',
            }.get(data.get('event'), instruction)
        if topic == 'coach':
            instruction = '用队友口吻教我一个技巧，讲清操作：'
            instruction += guide[0] + '；' + guide[1][int(tip_id.rsplit(':',1)[1])] if tip_id else '先熟悉屏幕标明的移动和动作键'
            instruction += '。不要只说试试这个技能，要说明怎么做'
        messages = [{'role':'system','content':short}, {'role':'user','content':instruction + '。直接说你想说的那句话。'}]
    if guide and wants_advice(data):
        genre='飞机射击游戏' if game.get('id') in ('raiden','fireshrk') else '横向动作闯关游戏'
        reference=guide[0]+'。'+(guide[1][int(tip_id.rsplit(':',1)[1])] if tip_id else '；'.join(guide[1]))
        request=data['message'] if conversation else '教我一个基础打法，说明具体怎么操作'
        messages=[
            {'role':'system','content':f'你是{name}，{style}。这是{genre}《{title}》。只依据操作资料回答，一两句口语，讲清按键。不问好，不执行充值、投币或修改账号，不编按键。'},
            {'role':'user','content':f'操作资料：{reference}。玩家问：{request}。请直接说具体操作，不要只说加油或试试技能。'},
        ]
    if game.get('voiceOnly') is True:
        messages[0]['content']+='你只当语音啦啦队，像坐在玩家旁边看他玩，接话、聊天、关心和鼓励，不用每次提问或喊加油。不操作角色，不说自己出手、挡敌人或救场。'
    return messages, topic, tip_id
