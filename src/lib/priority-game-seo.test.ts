import test from 'node:test'
import assert from 'node:assert/strict'
import { PRIORITY_GAME_SEO, getPriorityGameSeo } from './priority-game-seo.ts'

test('priority SEO preserves exact version identity and has distinct descriptions and visible-ready FAQs',()=>{
 assert.equal(Object.keys(PRIORITY_GAME_SEO).length,6)
 assert.match(PRIORITY_GAME_SEO['kartrider-html5-2026'].title,/跑跑卡丁车网页版/)
 const titles=new Set(),descriptions=new Set()
 for(const [id,profile] of Object.entries(PRIORITY_GAME_SEO)){
  assert.equal(getPriorityGameSeo({url_slug:id}),profile)
  titles.add(profile.title);descriptions.add(profile.description)
  assert(profile.title.length<65);assert(profile.description.length<160)
  assert(profile.intro.length>50);assert.equal(profile.faqs.length,3)
  for(const faq of profile.faqs){assert(faq.question);assert(faq.answer)}
 }
 assert.equal(titles.size,6);assert.equal(descriptions.size,6)
 assert.match(PRIORITY_GAME_SEO['vice-city-html5-2002'].title,/GTA罪恶都市网页版/)
 assert.match(PRIORITY_GAME_SEO['the-king-of-fighters-97-plus-arcade-1997'].title,/大蛇版/)
 assert.equal(getPriorityGameSeo({url_slug:'unrelated-game'}),undefined)
})

test('KartRider provides an English guide only for its own route', () => {
 const game = {url_slug:'kartrider-html5-2026'}
 const profile = getPriorityGameSeo(game, 'en')
 assert.match(profile.title, /Play KartRider Online/)
 assert(profile.description.length <= 160)
 assert.equal(profile.faqs.length, 3)
 assert.equal(getPriorityGameSeo(game, 'ja'), undefined)
 assert.equal(getPriorityGameSeo({url_slug:'vice-city-html5-2002'}, 'en'), undefined)
})
