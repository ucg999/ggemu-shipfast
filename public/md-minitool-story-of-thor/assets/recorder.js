(function () {
  "use strict";
  // Composite the live game and controls without screen-capture permissions.
  window.createConsoleRecording = function (audio) {
    var audioDestination = null;
    if (audio && audio.context && audio.jsAudio && audio.context.createMediaStreamDestination) {
      audioDestination = audio.context.createMediaStreamDestination();
      audio.jsAudio.connect(audioDestination);
    }
    var shell = document.querySelector('.console-shell');
    var canvas = document.createElement('canvas');
    var bounds = shell.getBoundingClientRect();
    var scale = Math.min(1, 720 / shell.offsetWidth);
    canvas.width = Math.round(shell.offsetWidth * scale);
    canvas.height = Math.round(shell.offsetHeight * scale);
    var ctx = canvas.getContext('2d');
    var timer;
    function draw() {
      var origin = shell.getBoundingClientRect();
      var rotated = document.body.classList.contains('md-rotated');
      function rectFor(element) {
        var rect = element.getBoundingClientRect();
        if (!rotated) return rect;
        return {
          left: origin.left + rect.top-origin.top,
          top: origin.top + origin.right-rect.right,
          width: rect.height,
          height: rect.width
        };
      }
      if (rotated) {
        origin = { left: origin.left, top: origin.top, right: origin.right, width: shell.offsetWidth, height: shell.offsetHeight };
      }
      var sx = canvas.width / origin.width;
      var sy = canvas.height / origin.height;
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      ctx.fillStyle = '#c8c8cd';
      ctx.fillRect(0, 0, origin.width, origin.height);
      var screen = document.getElementById('screen');
      var r = rectFor(screen);
      ctx.fillStyle = '#080808';
      var frame = rectFor(document.querySelector('.screen-frame'));
      ctx.fillRect(frame.left-origin.left, frame.top-origin.top, frame.width, frame.height);
      ctx.drawImage(screen, r.left-origin.left, r.top-origin.top, r.width, r.height);
      var wide = document.body.classList.contains('md-wide');
      var brand = document.querySelector('.screen-bottom-band');
      var br = rectFor(brand);
      ctx.fillStyle = '#eee';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      if(!wide)ctx.fillText('ucg999游戏历险记', br.left-origin.left+br.width/2, br.top-origin.top+br.height/2+4);
      Array.prototype.forEach.call(shell.querySelectorAll('button, .dpad i'), function (el) {
        var rect = rectFor(el);
        if (!rect.width || !rect.height) return;
        var style = getComputedStyle(el);
        var x = rect.left-origin.left;
        var y = rect.top-origin.top;
        var pressed = el.classList.contains('pressed');
        ctx.fillStyle = style.backgroundColor;
        ctx.shadowColor = pressed ? 'transparent' : 'rgba(0,0,0,.4)';
        ctx.shadowBlur = 2;
        ctx.shadowOffsetY = pressed ? 0 : 4;
        ctx.beginPath();
        if (el.classList.contains('action')) {
          ctx.ellipse(x+rect.width/2, y+rect.height/2, rect.width/2, rect.height/2, 0, 0, Math.PI*2);
          ctx.fill();
        } else {
          var ratio = rect.width / el.offsetWidth;
          var corners = ['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(function (key) { return Math.min((parseFloat(style[key]) || 0)*ratio, rect.width/2, rect.height/2); });
          var radius = corners[0];
          ctx.moveTo(x+radius,y);
          ctx.arcTo(x+rect.width,y,x+rect.width,y+rect.height,corners[1]);
          ctx.arcTo(x+rect.width,y+rect.height,x,y+rect.height,corners[2]);
          ctx.arcTo(x,y+rect.height,x,y,corners[3]);
          ctx.arcTo(x,y,x+rect.width,y,corners[0]);
          ctx.closePath();
          ctx.fill();
        }
        ctx.shadowColor = 'transparent';
        ctx.shadowOffsetY = 0;
        if (pressed) {
          ctx.fillStyle = 'rgba(0,0,0,.22)';
          ctx.fill();
        }
        var label = el.textContent.trim();
        if (el.classList.contains('direction')) {
          ctx.fillStyle = 'rgba(170,170,170,.38)';
          var cx=x+rect.width/2, cy=y+rect.height/2, size=6*rect.width/el.offsetWidth;
          ctx.save(); ctx.translate(cx,cy);
          ctx.rotate(el.classList.contains('down') ? Math.PI : el.classList.contains('left') ? -Math.PI/2 : el.classList.contains('right') ? Math.PI/2 : 0);
          ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size,size);ctx.lineTo(-size,size);ctx.closePath();ctx.fill();ctx.restore();
        }
        if (el.tagName === 'I') {
          ctx.beginPath();ctx.arc(x+rect.width/2,y+rect.height/2,14*rect.width/el.offsetWidth,0,Math.PI*2);
          ctx.fillStyle='#202025';ctx.fill();ctx.strokeStyle='rgba(255,255,255,.09)';ctx.stroke();
        }
        var span = el.querySelector('span');
        var textStyle = span ? getComputedStyle(span) : style;
        ctx.fillStyle = textStyle.color;
        ctx.font = textStyle.fontWeight + ' ' + (parseFloat(textStyle.fontSize)*rect.width/el.offsetWidth) + 'px ' + textStyle.fontFamily;
        ctx.fillText(label, x+rect.width/2, y+rect.height/2+4);
      });
    }
    canvas.className='md-visible-recording';canvas.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none';shell.appendChild(canvas);
    draw();
    timer = window.setInterval(draw, 1000/30);
    return { canvas: canvas, audioTracks: audioDestination ? audioDestination.stream.getAudioTracks() : [], stop: function () {
      window.clearInterval(timer);canvas.remove();
      if (audioDestination) { try { audio.jsAudio.disconnect(audioDestination); } catch (error) {} }
    } };
  };
})();
