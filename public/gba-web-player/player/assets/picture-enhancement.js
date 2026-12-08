window.createGbaPictureEnhancement = function () {
  const width = 240;
  const height = 160;
  const output = document.createElement('canvas');
  output.width = width * 2;
  output.height = height * 2;
  const gl = output.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  const source = window.gbaPictureShaders?.['2xScaleHQ'];
  if (!gl || !source) return null;

  function compile(type, stage) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#define ${stage}\n${source}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  const vertex = compile(gl.VERTEX_SHADER, 'VERTEX');
  const fragment = compile(gl.FRAGMENT_SHADER, 'FRAGMENT');
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,0,1, 1,-1,1,1, -1,1,0,0, 1,1,1,0]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'VertexCoord');
  const uv = gl.getAttribLocation(program, 'TexCoord');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(uv);
  gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 16, 8);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, 'MVPMatrix'), false, new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]));
  gl.uniform2f(gl.getUniformLocation(program, 'TextureSize'), width, height);
  gl.uniform1i(gl.getUniformLocation(program, 'Texture'), 0);
  gl.viewport(0, 0, output.width, output.height);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  return function enhance(frame) {
    if (gl.isContextLost()) return null;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, frame.data);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return output;
  };
};
