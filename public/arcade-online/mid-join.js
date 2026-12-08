(function () {
  'use strict';
  var button = document.querySelector('[data-action="mid-join"]');
  var status = document.getElementById('status');
  var gameId = document.documentElement.dataset.arcadeGame;
  var requiresSingleCredit = gameId === 'captcomm' || gameId === 'knights';
  var openingCount = gameId === 'ffight' ? 6 : gameId === 'knights' ? 7 : (gameId === 'wof' || gameId === 'captcomm' ? 9 : 0);
  var last = -1;
  var visited = new Set();
  var busy = false;
  var timer;
  function notice(message) {
    clearTimeout(timer);
    status.textContent = message;
    status.style.display = 'block';
    timer = setTimeout(function () { status.style.display = 'none'; }, 3500);
  }
  function availableCredits(game) {
    return game.getMidJoinCredits ? game.getMidJoinCredits() : game.getJoinCredits();
  }
  async function join() {
    if (busy) return;
    var game = window.__arcadeGame;
    if (!game || !game.loaded) return notice('请先进入游戏机');
    if (!window.raidenCoinTicket || availableCredits(game) < 1) return notice('请先投币，再中途加入');
    busy = true;
    button.disabled = true;
    try {
      notice('正在寻找游戏局…');
      var response = await fetch(openingCount ? './join-scenes.json?v=stage-openings'+(gameId==='knights'?3:2) : gameId === 'dino' ? './join-scenes.json?v=midjoin8' : './join-scenes.json');
      if (!response.ok) throw Error('关卡暂时无法加载');
      var scenes = await response.json();
      if (!Array.isArray(scenes) || !scenes.length || document.hidden || game !== window.__arcadeGame) throw Error('请返回游戏后重试');
      var choices = scenes.map(function (_, index) { return index; }).filter(function (index) { return scenes.length === 1 || index !== last; });
      if (openingCount && (scenes.length !== openingCount || scenes.some(function (scene, index) { return !scene || scene.stage !== index + 1; }))) throw Error('关卡场景尚未准备好');
      if (openingCount) {
        var unseen = choices.filter(function (index) { return !visited.has(index); });
        if (!unseen.length) visited.clear();
        else choices = unseen;
      }
      var selected = choices[Math.floor(Math.random() * choices.length)];
      var credits = game.getJoinCredits();
      if (availableCredits(game) < 1 || game.paidCoinActive) throw Error('请等待投币完成后再加入');
      if (requiresSingleCredit && credits > 1) throw Error('请先使用多余的币，剩 1 币时再中途加入');
      var backup = game.captureJoinBackup ? game.captureJoinBackup() : game.freeze();
      var running = !game.paused;
      game.pause();
      try {
        var scene = JSON.parse(JSON.stringify(scenes[selected]), function (_, value) {
          return value && Array.isArray(value._ab) ? Uint8Array.from(value._ab).buffer : value;
        });
        if (game.restoreJoinScene) game.restoreJoinScene(scene);
        else game.defrost(scene);
        if (!game.getLeaderboardSnapshot().playing) throw Error('关卡尚未准备好');
        if (game.finishMidJoin) game.finishMidJoin(credits);
        else game.setJoinCredits(credits - 1);
        last = selected;
        if (openingCount) visited.add(selected);
        window.dispatchEvent(new CustomEvent('raiden-round-start'));
      } catch (error) {
        if (game.restoreJoinBackup) game.restoreJoinBackup(backup);
        else game.defrost(backup);
        game.setJoinCredits(credits);
        throw error;
      } finally {
        if (running && !document.hidden) game.runStable();
      }
      notice('你已加入游戏');
    } catch (error) {
      notice(error.message || '加入失败，请重试');
    } finally {
      busy = false;
      button.disabled = false;
    }
  }
  button.addEventListener('pointerup', function (event) {
    event.preventDefault();
    join();
  });
  button.addEventListener('click', function (event) {
    if (event.detail === 0) join();
  });
})();
