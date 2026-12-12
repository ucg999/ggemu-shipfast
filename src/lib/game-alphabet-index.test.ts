import {test} from 'node:test'
import assert from 'node:assert/strict'
import {getGameAlphabetIndex} from './game-alphabet-index.ts'

test('localized titles retain their original alphabetical index',()=>{
 assert.equal(getGameAlphabetIndex({name:'威虎战机',original_name:'Varth'}),'V')
 assert.equal(getGameAlphabetIndex({name:'鲛鲛鲛',original_name:'Fire Shark'}),'F')
})
test('every title has an index including numeric, Chinese, symbols and empty names',()=>{
 for(const name of ['1942','三国战纪','★ Star','',undefined])assert.equal(getGameAlphabetIndex({name}),'#')
 assert.equal(getGameAlphabetIndex({name:'  Ｆire Shark'}),'F')
 assert.equal(getGameAlphabetIndex({name:'alpha'}),'A')
})
