# PMD 动作接入（本地试玩）

来源：https://github.com/PMDCollab/SpriteCollab/tree/master/sprite
素材页：https://sprites.pmdcollab.org/

四只角色：0006、0009、0025、0094；每只 Idle/Walk/Attack/Shoot/Hurt 五组，保留各自 credits.txt；按素材站署名及非商业要求使用。

接入已有 lite 渲染器，已有战斗逻辑、技能特效与账户结算保持。未覆盖的角色继续原素材，图片失败回退原素材。
预览 /poke-arena/auto-preview.html 使用现有 planBattle + seededRandom 生成的两场零押注战斗回放，不调用账户或钱包；轮流自动播放。

验证：20图集尺寸与帧时长匹配；18项渲染测试、51项竞技台测试通过；浏览器两组画面与切换通过。版本保持1.3.82，未部署。
