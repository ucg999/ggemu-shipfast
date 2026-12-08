(function () {
 'use strict';
 const key = 'raiden-web-guest';
 let guest = localStorage.getItem(key);
 if (!guest) {
  guest = crypto.randomUUID();
  localStorage.setItem(key, guest);
 }
 const name = '游客' + guest.slice(0, 6).toUpperCase();
 // Existing game bridges still ask for a local player name and optional teammate names.
 window.arcadeNationalRanks = {
  nameForPlayer: async () => name,
  namesForCompanion: async () => [],
  open: () => {},
 };
})();
