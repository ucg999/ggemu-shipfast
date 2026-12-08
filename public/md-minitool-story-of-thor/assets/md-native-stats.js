(function(){'use strict';var checked=false,RAM=61256;
function ready(){if(checked)return true;if(!window.GENESIS_GAME_BOOTED||!window.MD_CHEAT_BACKEND)return false;var heap=window.GENESIS.HEAPU8,rom=window.MD_ROM_POINTER;var signatures=[[0xf68c,[0x52,0x79,0x00,0xff,0x1a,0x7c]],[0x7bdc,[0x41,0xf9,0x00,0xff,0x0d,0xb6]],[0x3dd06,[0x4d,0xf9,0x00,0xff,0x0d,0xb6]]];if(!rom||signatures.some(function(s){return s[1].some(function(v,i){return heap[rom+s[0]+i]!==v;});}))return false;try{window.MD_CHEAT_BACKEND.validateRam();checked=true;}catch(error){return false;}return true;}
function b(a){return window.GENESIS.HEAPU8[RAM+(a^1)];}function w(a){return b(a)*256+b(a+1);}function l(a){return w(a)*65536+w(a+2);}
function read(){if(!ready())return null;var gems=[b(0xdb6),b(0xdb7),b(0xdb8),b(0xdb9)],player=w(0x19e8),hp=w(0x1a72),maxHp=w(0x1a70),ticks=l(0xd76);if(gems.some(function(n){return n>15;}))return null;return {ticks:ticks,kills:w(0x1a7c),gems:gems.reduce(function(a,n){return a+n;},0),gemTypes:gems,active:player===2&&hp>0&&hp<=maxHp&&maxHp<=1000&&(b(0x173d)&1)!==0&&ticks>0};}
window.MD_NATIVE_STATS={read:read};
})();
