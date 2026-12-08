import unittest
from ai_companion_prompts import build_messages, ground_advice, wants_advice, GUIDES, INTENTS


class PromptTests(unittest.TestCase):
    def data(self, **kwargs):
        return dict(persona='xiaomei', game={'id':'dino','title':'恐龙快打'}, **kwargs)

    def test_unknown_scene_does_not_become_fake_zero_hp(self):
        messages, _, _ = build_messages(self.data(scene={'known':False,'hp':0,'enemies':0}))
        self.assertIn('具体战况未知', messages[0]['content'])
        self.assertNotIn('血量0', messages[0]['content'])

    def test_all_personas_and_intents_preserve_context(self):
        for persona in ('xiaomei','sangbiao','agent1'):
            for topic in INTENTS:
                data=self.data(topic=topic, memory={'sessions':3,'history':['刚才说过的内容'],'games':['雷电']})
                data['persona']=persona
                messages, chosen, _ = build_messages(data)
                self.assertEqual(chosen,topic)
                context=''.join(m['content'] for m in messages)
                if topic!='coach':
                    self.assertIn('刚才说过的内容',context)
                    self.assertIn('雷电',context)
                self.assertIn('不执行充值',messages[0]['content'])

    def test_advice_is_bound_to_game_and_does_not_repeat_last_tip(self):
        for game in GUIDES:
            data=self.data(topic='coach',memory={'tips':[game+':0']})
            data['game']['id']=game
            messages, _, tip=build_messages(data,choose=lambda values:values[0])
            self.assertEqual(tip,game+':1')
            context=''.join(m['content'] for m in messages)
            self.assertIn(GUIDES[game][1][1],context)
            self.assertEqual('炸弹' in context,game in ('raiden','fireshrk'))

    def test_conversation_keeps_turns_and_can_explain_controls(self):
        messages, _, _=build_messages(self.data(event='conversation',message='陪我玩吧',memory={'dialogue':[{'user':'你好','assistant':'你好呀'}]}))
        self.assertEqual(messages[-1]['content'],'陪我玩吧')
        self.assertEqual(messages[1]['content'],'你好')
        self.assertIn('拳键攻击',messages[0]['content'])
        self.assertIn('基础打法参考',messages[0]['content'])
        self.assertIn('不编按键',messages[0]['content'])

    def test_teaching_rejects_vague_or_invented_advice(self):
        data=self.data(event='conversation',message='新手怎么操作？');data['game']['id']='raiden'
        line, used=ground_advice(data,'先找个地下室或者小巷躲着。',None)
        self.assertTrue(used);self.assertIn('射击键',line);self.assertNotIn('地下室',line)
        line,used=ground_advice(data,'方向键左右滑动手机，方向盘快速打小圈。',None)
        self.assertTrue(used);self.assertNotIn('方向盘',line);self.assertNotIn('滑动手机',line)
        line,used=ground_advice(self.data(topic='coach'),'加油，试试这个技能吧。','dino:1')
        self.assertTrue(used);self.assertIn('跳',line)
        self.assertFalse(wants_advice(self.data(event='conversation',message='你今天心情怎么样？')))

    def test_unknown_game_never_receives_another_games_moves(self):
        data=self.data(topic='coach'); data['game']['id']='unknown'
        messages, _, tip=build_messages(data)
        self.assertIsNone(tip)
        self.assertNotIn('拳键攻击',messages[0]['content'])
        with self.assertRaises(ValueError):
            build_messages(self.data(event='conversation',message=''))

    def test_voice_only_persona_does_not_claim_to_control_a_fighter(self):
        data=self.data(topic='cheer');data['game']={'id':'sf2cemtbd','title':'街头霸王','voiceOnly':True}
        messages,_,_=build_messages(data)
        self.assertIn('不操作角色',messages[0]['content'])
        data.update(event='conversation',message='这招怎么用？')
        answer,reference=ground_advice(data,'滑动方向盘就能无敌',None)
        self.assertTrue(reference);self.assertIn('还没核对',answer);self.assertNotIn('无敌',answer)

    def test_spectator_uses_native_round_facts_without_inventing_moves(self):
        data=self.data(topic='watch',event='round-win',scene={'known':True,'hp':80,'opponentHp':12,'round':{'wins':1,'losses':0}})
        data['game']={'id':'sf2cemtbd','title':'街头霸王','voiceOnly':True}
        messages,topic,_=build_messages(data)
        self.assertEqual(topic,'watch')
        for fact in ['坐在玩家身边','玩家血量80','对手血量12','原生回合胜数1','别当成已经通关','不操作角色']:
            self.assertIn(fact,messages[0]['content'])
        self.assertNotIn('附近敌人',messages[0]['content'])
        data['scene']={'known':False}
        messages,_,_=build_messages(data)
        self.assertIn('具体战况未知',messages[0]['content'])
        self.assertNotIn('刚增加',messages[0]['content'])


if __name__=='__main__':
    unittest.main()
