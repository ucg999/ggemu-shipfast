(function () {
  'use strict';
  // Capture the existing visible game canvas directly; no second render loop.
  window.consoleRecordingIsDirect = true;
  window.createConsoleRecording = function (audio) {
    var game = document.getElementById('main-canvas');
    if(window.paintWholeConsole)window.paintWholeConsole(true);
    if (!game || typeof game.captureStream !== 'function') throw new Error('设备不支持画布录像');
    var destination = null, stopped = false;
    if (audio && audio.context && audio.jsAudio && audio.context.createMediaStreamDestination) {
      destination = audio.context.createMediaStreamDestination();
      audio.jsAudio.connect(destination);
    }
    if(window.setConsoleRecordingBrand)window.setConsoleRecordingBrand(true);
    return {
      canvas: game,
      audioTracks: destination ? destination.stream.getAudioTracks() : [],
      stop: function () {
        if (stopped) return; stopped = true;
        if(window.setConsoleRecordingBrand)window.setConsoleRecordingBrand(false);
        if (destination) {
          try { audio.jsAudio.disconnect(destination); } catch (error) {}
        }
      }
    };
  };
})();
