(function () {
  'use strict';

  var anchor = document.getElementById('screen');
  var source = document.createElement('canvas'); source.width=document.documentElement.dataset.arcadeGame?384:224; source.height=256;
  var sourceContext=source.getContext('2d'); var transfer=document.createElement('canvas'); var transferContext=transfer.getContext('2d');
  var output = document.createElement('canvas');
  output.className = 'picture-enhancement-screen';
  output.hidden = true;
  document.querySelector('.web-game-filter-layer').appendChild(output);

  var gl;
  var program;
  var buffer;
  var texture;
  var outputSize;
  var frameCount;
  var active = 'original';
  var lastFrame = 0;
  var slowFrames = 0;
  var lowResolution = false;
  var buttons = document.querySelectorAll('[data-picture-filter]');

  function original(message) {
    active = 'original';
    output.hidden = true;
    source.style.visibility = '';
    source.classList.remove('picture-enhanced');
    document.querySelector('.gb-video-mask').hidden = true;
    document.getElementById('crt-video-mask').hidden = true;
    Array.prototype.forEach.call(buttons, function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-picture-filter') === 'original'));
    });
    if (message) {
      document.getElementById('crt-video-mask').hidden = false;
      document.getElementById('status').textContent = message.replace('原画', 'CRT');
    }
  }

  function compile(type, stage, code) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, '#define ' + stage + '\n#define PARAMETER_UNIFORM\n' + code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function prepare(code) {
    if (!gl) {
      gl = output.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
      if (!gl) throw new Error('WebGL is unavailable');
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,0,1, 1,-1,1,1, -1,1,0,0, 1,1,1,0]), gl.STATIC_DRAW);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (program) gl.deleteProgram(program);
    program = gl.createProgram();
    var vertex = compile(gl.VERTEX_SHADER, 'VERTEX', code);
    var fragment = compile(gl.FRAGMENT_SHADER, 'FRAGMENT', code);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    var position = gl.getAttribLocation(program, 'VertexCoord');
    var uv = gl.getAttribLocation(program, 'TexCoord');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(uv);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 16, 8);
    var color = gl.getAttribLocation(program, 'COLOR');
    if (color >= 0) gl.vertexAttrib4f(color, 1, 1, 1, 1);
    function uniform(name) { return gl.getUniformLocation(program, name); }
    gl.uniformMatrix4fv(uniform('MVPMatrix'), false, new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]));
    gl.uniform2f(uniform('InputSize'), source.width, source.height);
    gl.uniform2f(uniform('TextureSize'), source.width, source.height);
    gl.uniform1i(uniform('Texture'), 0);
    gl.uniform1i(uniform('FrameDirection'), 1);
    outputSize = uniform('OutputSize');
    frameCount = uniform('FrameCount');
    var parameters = /^#pragma parameter (\w+) "[^"]+"\s+([-\d.]+)/gm;
    var match;
    while ((match = parameters.exec(code))) gl.uniform1f(uniform(match[1]), Number(match[2]));
  }

  function resize() {
    if (active === 'original') return;
    var scale = lowResolution ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5);
    var width = Math.max(240, Math.round(anchor.clientWidth * scale));
    var height = Math.max(160, Math.round(anchor.clientHeight * scale));
    var limit = Math.min(1, Math.sqrt(1000000 / (width * height)));
    output.width = Math.round(width * limit);
    output.height = Math.round(height * limit);
    gl.viewport(0, 0, output.width, output.height);
    gl.uniform2f(outputSize, output.width, output.height);
  }

  function draw() {
    if (active === 'original' || document.hidden || gl.isContextLost()) return;
    try {
      var now = performance.now();
      if (lastFrame && now - lastFrame > 75) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      lastFrame = now;
      if (slowFrames >= 30) {
        slowFrames = 0;
        if (lowResolution) {
          original('设备渲染较慢，已恢复原画');
          return;
        }
        lowResolution = true;
        resize();
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.uniform1i(frameCount, Math.floor(now / 16.74));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } catch (error) {
      console.error(error);
      original('滤镜暂不可用，已恢复原画');
    }
  }

  document.querySelector('.picture-filter-options').addEventListener('click', function (event) {
    var button = event.target.closest('[data-picture-filter]');
    if (!button) return;
    var mode = button.getAttribute('data-picture-filter');
    original();
    Array.prototype.forEach.call(buttons, function (option) {
      option.setAttribute('aria-pressed', String(option === button));
    });
    if (mode !== 'enhanced' && mode !== 'crt-aperture') {
      document.querySelector('.gb-video-mask').hidden = mode !== 'gb';
      document.getElementById('crt-video-mask').hidden = mode !== 'crt';
      return;
    }
    try {
      prepare(mode === 'crt-aperture' ? window.arcadeCrtApertureShader : window.gbaPictureShaders['2xScaleHQ']);
      active = mode;
      lastFrame = 0;
      slowFrames = 0;
      lowResolution = false;
      resize();
      output.hidden = false;
      source.style.visibility = 'hidden';
      draw();
    } catch (error) {
      console.error(error);
      original('此设备暂不支持该滤镜，已恢复原画');
    }
  });

  // Redraw only after the emulator has delivered a frame to its existing canvas.
  var context=document.getElementById('main-canvas').getContext('2d');
  var nativeWrite=context.putImageData;
  context.putImageData=function(image){var result=nativeWrite.apply(this,arguments);if(active!=='original'){if(transfer.width!==image.width||transfer.height!==image.height){transfer.width=image.width;transfer.height=image.height;}transferContext.putImageData(image,0,0);sourceContext.imageSmoothingEnabled=false;sourceContext.drawImage(transfer,0,0,source.width,source.height);draw();}return result;};
  window.addEventListener('resize', function () { resize(); draw(); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(function () { resize(); draw(); }).observe(anchor);
  document.addEventListener('visibilitychange', function () { lastFrame = 0; slowFrames = 0; });
  output.addEventListener('webglcontextlost', function (event) {
    event.preventDefault();
    original('滤镜渲染已中断，已恢复原画');
  });
  output.addEventListener('webglcontextrestored', function () {
    gl = null;
    program = null;
  });
})();
