(function () {
  'use strict';
  var wide = window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)');
  var orientation = document.querySelector('[data-action="orientation"]');
  var menu = document.querySelector('#utility-menu .utility-options');
  var back = document.createElement('a');
  back.href = '/zh-CN/multiplayer';
  back.textContent = '返回游戏厅';
  back.className = 'arcade-back';
  menu.insertBefore(back, document.querySelector('[data-action="close-menu"]'));

  function layout() {
    document.body.classList.toggle('web-desktop', wide.matches);
    if (wide.matches) {
      document.body.classList.remove('manual-landscape');
      orientation.textContent = document.fullscreenElement ? '退出全屏' : '大屏';
    }
    if (window.paintWholeConsole) window.paintWholeConsole(true);
  }
  orientation.addEventListener('click', function (event) {
    if (!wide.matches) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    var toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (toggle) toggle.catch(function () {});
  }, true);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', layout);
  window.addEventListener('load', layout);
  layout();

  var companionDialog = document.getElementById('cheats-dialog');
  var rows = Array.from(companionDialog.querySelectorAll('.companion-row'));
  if (rows.length && !['dino', 'dinodw', 'dino-shooting'].includes(document.documentElement.dataset.arcadeGame)) {
    var options = document.createElement('div');
    options.className = 'companion-choices';
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', '玩家乱入');
    options.innerHTML = '<label><input type="radio" name="website-companions" value="random"><span>允许联机</span></label><label><input type="radio" name="website-companions" value="off"><span>不联机</span></label>';
    rows[0].before(options);
    rows.forEach(function (row) { row.hidden = true; });
    function syncCompanionOptions() {
      var enabled = rows.some(function (row) {
        var selected = row.querySelector('input:checked');
        return selected && selected.value !== 'off';
      });
      options.querySelector('[value="' + (enabled ? 'random' : 'off') + '"]').checked = true;
    }
    options.addEventListener('change', function (event) {
      var mode = event.target.value;
      rows.forEach(function (row) {
        var choice = row.querySelector('input[value="' + mode + '"]');
        if (choice && !choice.checked) {
          choice.checked = true;
          choice.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });
    new MutationObserver(syncCompanionOptions).observe(companionDialog, { attributes: true, attributeFilter: ['hidden'] });
    syncCompanionOptions();
  }

  var gameId = document.documentElement.dataset.arcadeGame;
  var scoreEdges = { 'dino-shooting': [128, 256, 384], dino: [128, 256, 384], dinodw: [128, 256, 384], ffight: [128, 384], captcomm: [96, 192, 288, 384], wof: [128, 256, 384], knights: [128, 256, 384] }[gameId];
  var labels = [];
  var nameBand = document.querySelector('.screen-top-band');
  var desktopBand = document.createElement('div');
  desktopBand.className = 'arcade-desktop-names';
  document.body.appendChild(desktopBand);
  var nameSlots = scoreEdges.map(function (edge, index) {
    var label = document.createElement('span');
    label.className = 'arcade-player-name';
    label.style.right = (100 - edge / 384 * 100) + '%';
    label.style.width = ((edge - (scoreEdges[index - 1] || 0)) / 384 * 100) + '%';
    nameBand.appendChild(label);
    var desktopLabel = label.cloneNode(false);
    desktopBand.appendChild(desktopLabel);
    return [label, desktopLabel];
  });
  function updateNameBand() {
    desktopBand.hidden = !wide.matches || !labels.length;
    if (!desktopBand.hidden) {
      var bounds = document.getElementById('screen').getBoundingClientRect();
      desktopBand.style.left = bounds.left + 'px';
      desktopBand.style.top = (bounds.top - 20) + 'px';
      desktopBand.style.width = bounds.width + 'px';
    }
    nameSlots.forEach(function (elements, index) {
      var label = labels.find(function (item) { return item.slot === index + 1; });
      var text = label ? label.text : '';
      elements.forEach(function (element) {
        if (element.textContent !== text) element.textContent = text;
        var avatarUrl=window.UcgCompanionGate?.avatarFor(index+1);if(avatarUrl&&!element.querySelector('img')){var avatar=document.createElement('img');avatar.src=avatarUrl;avatar.alt='';avatar.width=avatar.height=14;element.prepend(avatar);}else if(!avatarUrl)element.querySelector('img')?.remove();
      });
    });
  }
  window.paintArcadePlayerNames = function (ctx, area) {
    if (!labels.length) return;
    var fontSize = Math.max(9, Math.min(14, area.w / 35));
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.font = '600 ' + fontSize + 'px sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'right';
    labels.forEach(function (label) {
      var edge = scoreEdges[label.slot - 1];
      if (edge) ctx.fillText(label.text, area.x + area.w * edge / 384 - 3, area.y + area.h * 16 / 256 - 1, area.w / scoreEdges.length - 8);
      var avatar=window.UcgCompanionGate?.imageFor(label.slot);if(edge&&avatar){var size=fontSize+2;ctx.drawImage(avatar,Math.max(area.x+area.w*(scoreEdges[label.slot-2]||0)/384,area.x+area.w*edge/384-7-ctx.measureText(label.text).width-size),area.y+area.h*16/256-2-size,size,size);}
    });
    ctx.restore();
  };
  var own = '游客', pool = [], identities = {}, identityTickets = {}, present = [], requested = false;
  var identityRounds = {}, roundNames = {};
  function requestNames() {
    if (requested) return;
    requested = true;
    window.arcadeNationalRanks.namesForCompanion().then(function (accounts) { pool = accounts; }).catch(function () {});
  }
  if (gameId === 'dinodw') requestNames();
  window.addEventListener('raiden-round-start', function () { present = []; });
  window.UcgArcadePlayerIdentity?.subscribe(function(name){own=name;});
  setInterval(function () {
    var game = window.__arcadeGame;
    var players = game && window.raidenCoinTicket && game.websitePlayers ? game.websitePlayers() : [];

    if (!players.length) {
      labels = [];
      present = [];
      updateNameBand();
      return;
    }
    requestNames();
    labels = players.map(function (player) {
      var human = game.getHumanSlot ? game.getHumanSlot() : 1;
      var slot = player === 1 ? human : gameId === 'captcomm' && player <= human ? player - 1 : player;
      if(player===1)return {slot:slot,text:'1P '+own};
      if(player>1&&window.UcgCompanionGate){var paidName=window.UcgCompanionGate.nameFor(player);return {slot:slot,text:paidName?player+'P '+paidName:''};}
      if (gameId === 'dinodw' && game.getPlayerIdentitySession) {
        var round = game.getPlayerIdentitySession(player);
        if (identityRounds[player] !== round) {
          identityRounds[player] = round;
          var candidates = pool.filter(function (name) { return name && name !== own && !Object.values(roundNames).includes(name); });
          roundNames[player] = player === 1 ? own : candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : '游客' + player;
        }
        return { slot: slot, text: player + 'P' + (roundNames[player] ? ' ' + roundNames[player] : '') };
      }
      if (player === 1) return { slot: slot, text: own ? '1P ' + own : '1P' };
      if(window.UcgCompanionGate){var companionName=window.UcgCompanionGate.nameFor(player);return {slot:slot,text:companionName?player+'P '+companionName:''};}
      if (!present.includes(player) && identityTickets[player] !== window.raidenCoinTicket) {
        identityTickets[player] = window.raidenCoinTicket;
        var available = pool.filter(function (name) { return name && name !== own && !Object.values(identities).includes(name); });
        identities[player] = available.length ? available[Math.floor(Math.random() * available.length)] : '游客';
      }
      return { slot: slot, text: player + 'P ' + identities[player] };
    });
    present = players;
    updateNameBand();
  }, 100);
})();
