(function() {
  "use strict";
  var pad = document.querySelector(".dpad"), thumb = pad.querySelector(".joystick-thumb"), pointer = null;
  var previous = 0, codes = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
  function update(value) {
    codes.forEach(function(code, i) {
      var bit = 1 << i;
      if (!!(value & bit) !== !!(previous & bit)) window.dispatchEvent(new KeyboardEvent(value & bit ? "keydown" : "keyup", { code, bubbles: true }));
    });
    previous = value;
  }
  function move(e) {
    var r = pad.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    var rotated = document.body.classList.contains('manual-landscape');
    var scale = (rotated ? r.height : r.width) / pad.offsetWidth;
    var x = (rotated ? dy : dx) / scale, y = (rotated ? -dx : dy) / scale, len = Math.hypot(x, y);
    var value = 0;
    if (len > pad.offsetWidth * 0.1) {
      var angle = Math.atan2(y, x), sector = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
      value = [2, 10, 8, 9, 1, 5, 4, 6][sector];
    }
    update(value);
    var ratio = Math.min(1, 25 / (len || 1));
    thumb.style.marginLeft = x * ratio + "px";
    thumb.style.marginTop = y * ratio + "px";
  }
  pad.querySelector(".joystick").addEventListener("pointerdown", function(e) {
    e.preventDefault();
    if (pointer !== null) return;
    pointer = e.pointerId;
    this.setPointerCapture(pointer);
    move(e);
  });
  pad.querySelector(".joystick").addEventListener("pointermove", function(e) {
    if (e.pointerId === pointer) move(e);
  });
  function release() {
    pointer = null;
    update(0);
    thumb.style.marginLeft = thumb.style.marginTop = "0px";
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function(type) {
    pad.querySelector(".joystick").addEventListener(type, release);
  });
  window.addEventListener("blur", release);
  document.addEventListener("visibilitychange", release);
  })();
