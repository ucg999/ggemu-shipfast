'use strict';
// 常量、全局状态与本地存档
const canvas=document.querySelector('#stage');
const ctx=canvas.getContext('2d');
const cache=new Map(), sounds=new Set();
const bets=[1,2,5,10,20,50,100];
const initial=[7,5,3,4,8, 6,2,9,1,5, 1,4,8,6,2];
const winFrames=[0,42,44,30,54,33,35,47,47,54];
const sample=[7,5,3,4,8, 9,9,9,1,5, 1,4,8,6,2];
const random=n=>Math.floor(Math.random()*n);
const icon=(n,b='a')=>'Ha_0'+n+'_'+b;
const now=()=>performance.now();
const empty=()=>({win:0,bonus:0,hits:[]});
let board=initial.slice(), credit=0,bank=0,bet=1,score=0,auto=false,mute=false;
let state='idle', since=now(), due=0, outcome=empty(), demo=null;
let dice=null, history=[], bonus=null, line=-1, lineEnd=0, page=1;
let edit,paint=9, selectedHit=-1, menuStart=0, paused=[], spinAudio;
let panel='', resetArmed=false, amount='1000', amountFresh=true, walletError='';
const total=()=>bet*9;
const showScore=()=>Number.isInteger(score)?score:Number(score.toFixed(2));
function save() {}
