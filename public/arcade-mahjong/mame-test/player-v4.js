const start = document.querySelector('#start');
const status = document.querySelector('#status');
const canvas = document.querySelector('#screen');

start.onclick = () => {
  start.disabled = true;
  status.textContent = '正在下载模拟器核心…';
  window.Module = {
    canvas,
    noInitialRun: true,
    onAbort() {
      status.textContent = '模拟器启动失败，请刷新重试。';
    },
    async onRuntimeInitialized() {
      try {
        status.textContent = '正在下载游戏…';
        const response = await fetch('./wlcc.zip');
        if (!response.ok) throw new Error('ROM HTTP ' + response.status);
        const rom = new Uint8Array(await response.arrayBuffer());
        Module.FS.writeFile('/wlcc.zip', rom);
        Module.callMain(['wlcc', '-rompath', '/', '-video', 'bgfx', '-verbose', '-skip_gameinfo', '-noplugins', '-keyboardprovider', 'sdl', '-bgfx_backend', 'gles', '-nomouse']);
        status.textContent = '';
        canvas.focus();
      } catch (error) {
        status.textContent = '游戏加载失败，请刷新重试。';
        console.error(error);
      }
    },
  };
  const loader = document.createElement('script');
  loader.src = './wlcc-compat.js';
  loader.onerror = () => {
    status.textContent = '核心下载失败，请重试。';
    start.disabled = false;
  };
  document.head.append(loader);
};



