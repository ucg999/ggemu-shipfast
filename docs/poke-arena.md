# 宝可梦竞技台

## Entry and assets

- Website route: `/zh-CN/poke-arena`; entry card is in Original Games.
- Authoritative desktop project: `E:\Godot\PokeArena`. Its application identity
  remains unchanged to preserve `user://` saves; the visible title is 宝可梦竞技台.
- `export_site_data.py` synchronizes roster, evolution, catch rates and pixel
  sprites. `export_presets.cfg` exports the Godot battle renderer as a single-thread
  WebAssembly game. `prepare_web_export.py` adds a same-origin message bridge and
  compresses the 39 MB engine to about 10 MB. Modern browsers stream-decompress it;
  five raw parts below Cloudflare's per-asset size limit remain as a compatibility fallback.
  The battle-only renderer uses the built-in font, so its game pack is about 0.55 MB.
- Exports are staged inside Godot's `.godot/web-export` and final resources are
  copied atomically to the website. Vite ignores the binary game directory to
  avoid Windows EBUSY watcher crashes during subsequent exports.
- Run `E:\Godot\PokeArena\build_web.ps1` after updating the desktop project. This
  updates website files locally and does not deploy or increment package versions.
- Data, art and renderer changes synchronize through that script. Combat-rule changes
  must also be reflected in the authoritative `planBattle` server model and tested;
  arbitrary new GDScript gameplay logic does not automatically change wallet rules.
- Desktop and landscape put the allied team on the left, the large arena in the
  center and the opponent team on the right. Portrait keeps the arena full width,
  then shows the two teams side by side below it. Touch users can reorder their
  three fighters with arrow buttons. Both panels show current forms, HP, evolution
  hits, types and the original simplified matchup indicators. Nine shortcuts are removed.

## Accounts and coins

- Members use the existing authenticated session and `members.coin_balance`.
  A desktop save is retained separately; it is not implicitly awarded to an account.
- `/api/poke-arena` accepts actions, never a client balance, claimed win or profile.
  The server creates the battle plan, opponents, hit/evolution events and payouts.
  Godot plays the plan and retains terrain movement, flight, swimming and effects.
  Coin battles commit their three stakes on start and cannot be cancelled for a refund.
- Each stake is an integer from 0 to 100. A fighter's first bout can settle once,
  only after its server timestamp. Overall completion credits only unpaid winnings.
- Ball purchases debit the same account wallet. Only the first three balls are
  purchasable; Master Balls are event-only. No event currently grants Master Balls.
- Wallet transactions use `member_coin_transactions` with an operation receipt.
  The wallet row lock, receipt and balance update commit together. D1 reservations
  retain a planned mutation until wallet acknowledgement and profile commit finish.
  Retries recover an acknowledged or uncertain debit without spending twice.
- Account balances keep the site's 99,999 cap. A winning credit is capped at the
  available capacity without blocking game progress.
- Without member database bindings, local development uses
  `tmp/poke-arena-preview.sqlite`, clearly labelled 本地联调账户. It never mutates
  a production member account. Tests use separate in-memory databases.

## Progress and rankings

`poke_arena_profiles`, `poke_arena_operations` and `poke_arena_rankings` are on
the existing Cloudflare D1 original-game database. Wallet and ledger remain on
the existing member database. No environment variables or storage selectors change.
Migration: `migrations/0035_poke_arena.sql`; the API also initializes missing tables.

Guests keep a separate browser-only save, with zero coins and zero stakes. Guest
actions never call member mutation APIs and cannot write rankings. Guest progress
is never imported into member accounts. Every ranking is limited to ten entries.

Only three public ranking metrics exist: owned species count, cumulative wins,
and highest win streak, all descending. Production ranking reads retain the
existing one-hour public ranking cache. Member progress is never publicly cached.

Initial selection is any three distinct starters and can be claimed once.
Unknown species stay hidden until encountered. Every third consecutive full win
creates a base-form encounter; capture rolls and inventory changes are server-owned.
Ordinary Master Ball captures are 100%; legendary Master Ball captures range from 1% to 15% as HP falls.

## Validation and release

- `node --test src/lib/poke-arena.test.ts` checks roster, ownership, wallet/receipt
  idempotency, interrupted cross-database commits, first-bout payouts, capture and ranks.
- Run Godot `qa.gd`, `qa-progression.gd`, `qa-loadout.gd` and `qa_collision.gd`.
- Website combat uses a 1.2 time scale in server event timestamps, shortening
  matches by 20% from the previous 1.5 scale. Server payout eligibility follows
  those same timestamps. Godot native combat retains its existing timing.
  Circular bodies separate each movement step, including shore/wall constraints;
  melee and Ditto contact thresholds still reach the other body.
- Eevee branches are always random in website battles; no branch selector is shown.
- Verify portrait 390×844 and landscape 844×390, ball purchases, live team statuses,
  battle playback, reload/resume and member actions using local test accounts.
- Local Vite preview: `http://localhost:3000/zh-CN/poke-arena`.
- The Original Games and Coin Mode entries are saved locally. Deployment is
  deferred at the user's request. The failed upload did not publish; package
  version is restored to 1.0.31. Future deployment must preserve remote variables
  and the resolved referral parameter.

On phones, the start-battle button and wager total appear above the arena; the
desktop start button remains in the allied team panel.

Aquatic-only species: #0072, #0073, #0090, #0091, #0116, #0117, #0118,
#0119, #0120, #0121 and existing #0129. Their current form determines the water
constraint, so evolution and Ditto transformation also obey it. Gyarados and
other shore-capable water types retain their previous movement rules.

The local roster now has 272 forms. The game intentionally lets the existing #0083
Farfetch'd evolve into #0865 Sirfetch'd after three hits (the official evolution
belongs to its Galarian form). #0095 Onix evolves into #0208 Steelix after three hits.
#0446 Munchlax evolves into #0143 Snorlax after three hits; only Munchlax is a new
catchable base form. Legacy Snorlax catches become the owned Munchlax lineage,
retaining the seen Snorlax entry, team order, coin balance and other progress.
Existing paid rounds finish with their original units before the lineup is migrated.

All later species descending from Kanto's 151 are now included: #0169, #0182,
#0186, #0199, #0212, #0230, #0233, #0242, #0462–#0467, #0474, #0863,
#0866, #0900 and #0979 (19 additions). Existing indices remain unchanged;
new forms are appended and cannot be selected directly. Second forms can now
appear in wild encounters; third forms remain excluded. Split
evolutions choose randomly in combat, including Gloom, Poliwhirl, Slowpoke,
Scyther and Meowth. As with the existing Farfetch'd shortcut, Meowth and Mr. Mime
can reach their regional descendants without requiring separate regional forms.
The complete baby lines are included too: #0173 Cleffa, #0174 Igglybuff,
#0236 Tyrogue, #0238 Smoochum, #0239 Elekid, #0240 Magby, #0439 Mime Jr.
and #0440 Happiny, plus Tyrogue's third branch #0237 Hitmontop (9 additions).
Existing Pichu and Munchlax remain. Legacy catches of the corresponding parents
become the owned baby lineage, retaining the maximum level, seen forms, injuries
and squad positions. In-progress rounds retain their original units until finished.
Mega/Gigantamax forms are not separate evolutions in this roster.
Lugia (#0249), Ho-Oh (#0250) and Celebi (#0251) are included as catchable
legends, with the existing one-legend team cap, Master-Ball-only low capture
chance and five-failure escape rule. All three can fly and land; their size
uses their individual species heights rather than one shared legendary size.
Thundurus (#0642, default Incarnate Forme) and Reshiram (#0643) also follow these
legend rules, with bundled sprites, typing, height and melee/charged skills.
Both can fly and land; Reshiram keeps Dragon/Fire typing while using its wings.
Pancham (#0674) is a catchable base form and evolves into Pangoro (#0675)
after three hits at level 20. Pangoro has Fighting/Dark typing and can also
appear as a second-form wild encounter;
neither belongs to the legendary pool. There is no earlier baby stage.
Riolu (#0447) similarly evolves into Lucario (#0448) after three combat hits
at level 20, starting each match as Riolu. Riolu is catchable and non-legendary;
Lucario has Fighting/Steel typing and Aura Sphere/Meteor Mash, and can also
appear as a second-form wild encounter.

Pichu's early-game balance uses 118 HP / 23 attack (previously 104 / 22), and
Pikachu has 124 HP (previously 110). Raichu, speed and type rules are unchanged.
Pichu evolves after two hits; Pikachu now needs three additional hits instead
of four, totaling five hits when both stages are unlocked. Level 36 is still
required for Raichu, and every match starts at Pichu again. An equal-level
640-duel sample against sixteen representative base species improved Pichu's
level-one win rate from 25.2% to 46.4%; this is a simulation sample, not live
player win-rate data. Level 16/36 samples were 57.2%/51.1% with the previous
four-hit Pikachu trigger.

## Wild battle levels and capture ratings

Wild encounters roll 85% first forms and 15% second forms, never third forms.
Within each stage pool, each species has a rarity weight: Common 100,
Uncommon 40, Rare 12, Divine Beast 2, Legendary 1. These are per-species weights,
not aggregate category probabilities. Pools are precomputed in memory and
rolled once after a third consecutive victory, without extra database queries.
Sending a healthy owned partner sets the wild level to the partner's level.
Wild opponents retain exactly their encountered form, including no Ditto
transformation. The player's ordinary evolution ceiling follows the encounter:
first-form wild means no evolution, second-form wild permits up to the second
form, and Divine Beast/Legendary wild permits the third form. The existing
level gates and hit counters still apply; every battle begins from the owned
base form. The player's Ditto retains its existing transformation exception.
Normal league and trainer opponents still evolve normally. If the wild survives,
its encountered form, actual
remaining HP, encounter level and failed-throw count persist after battle and
reload. Existing saved battle plans finish with their already-recorded events.
Without a preliminary battle, an encounter remains level 1.

The Pokédex shows a game-specific capture rating: Common (150–255), Uncommon
(100–149), Rare (1–99), Divine Beast and Legendary. The last two are identity
groups, not thresholds on the raw capture value: the birds, beasts and Thundurus
use Divine Beast; Mewtwo, Mew, Lugia, Ho-Oh, Celebi and Reshiram use Legendary.
Both retain Master-Ball-only capture, starting at 1% at full health. Divine
Beast capture caps at 20%; Legendary capture caps at 10%. Each rises linearly
to its cap when remaining HP reaches 10% or less. These values remain internal
and are not shown in the game UI.
Unseen entries keep their question marks and conceal the rating.

For ordinary ball types, the current species capture value sets the continuous
base probability; labels do not apply a second difficulty multiplier. Each
evolution stage multiplies the chance by 0.8 (two stages: 0.64), in addition to
ball strength and remaining HP. A Master Ball still catches non-legends at 100%.
Five failed throws end the encounter even after evolution. Catching an evolved
wild adds its base lineage, retains the encounter level (never lowers an already
owned level), and records the evolved form as seen. Each new match still starts
from that base form. Capture fights grant no league win, coin or level rewards.

An encounter allows up to three different healthy owned partners, sent one at
a time. The next battle starts with the wild's remaining HP and retains the
same encounter form and failed-throw count. The wild level matches the newly
selected partner. Used partners cannot be sent again; legacy fought encounters
without a battle counter consume one slot. Throwing remains available between
battles and after all three partners have fought. The five-failure escape count
does not reset after switching partners. Ordinary fights retain full-health starts.

The UI keeps coins, HP, levels, inventory and remaining action counts. Capture
probabilities, rating cutoffs and evolution formulas are hidden. Pokédex species
rating badges remain visible for seen entries; evolution hints show concise
statuses instead of numeric unlock/hit formulas.
Porygon now has a complete 16/36-level chain. All sprites, crop bounds, heights,
types and skills are bundled locally. Kingdra remains water-only; Scizor's wings
allow flight and landing. Rebuild assets with `scripts/extend-kanto-evolutions.py`;
its source is the PokeAPI species/typing CSV data and sprites repositories.

## Individual levels

New and legacy partners start at level 1. Each won individual bout grants its
winning base species one level, including repeat deployments in the same team
match. Benched and defeated partners gain no level. Guest levels stay local;
member levels use the existing idempotent progress operations. Due bout event
indices are recorded independently of first-bout coin receipts, so retries and
final settlement cannot award levels twice. Legacy in-progress plans can finish.

Levels change no base HP, damage, timing, defense or movement values. A two-step
evolution chain unlocks its second form at level 16 and third form at level 36;
a one-step chain unlocks at level 20. The existing hit triggers still apply after
unlocking, and fighters start each match in their owned base form. Opponent slots
start at the matching allied slot's level. Ditto transformations remain unrestricted.

All aquatic-only species now leap for basic, charged and melee attacks, including
Web hit/miss playback. The existing half-submerged idle pose and water-only ground
position remain. The leap arc ends on landing and uses the existing splash sound;
shore-capable water species keep their prior animation rules.

Desktop uses the native Godot layout: one shared battle panel with compact team
rows on both sides, a centered arena, top utility buttons, a left-side clock and
rankings shortcut, and the start-battle button below the panel at the right.
Phone start controls remain above the arena. Nine shortcuts and the Eevee branch
selector remain removed from the website.
