const start = document.querySelector('#start');
const status = document.querySelector('#status');
const canvas = document.querySelector('#canvas');

start.onclick = () => {
  start.disabled = true;
  start.hidden = true;
  status.textContent = '正在下载模拟器核心…';
  window.Module = {
    canvas, locateFile: path => path.endsWith(".wasm") ? "./wlcc-green.wasm" : path,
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
        Module.callMain(['wlcc', '-rompath', '/', '-window', '-resolution', '640x480', '-video', 'soft', '-skip_gameinfo', '-noplugins', '-keyboardprovider', 'sdl']);
        status.textContent = '';
        canvas.focus();
      } catch (error) {
        status.textContent = '游戏加载失败，请刷新重试。';
        console.error(error);
      }
    },
  };
  const loader = document.createElement('script');
  loader.src = './wlcc-green.js';
  loader.onerror = () => {
    status.textContent = '核心下载失败，请重试。';
    start.disabled = false;
    start.hidden = false;
  };
  document.head.append(loader);
};





document.querySelectorAll('[data-code]').forEach(button => {
  button.addEventListener('click', () => {
    if (!window.Module?.callMain || status.textContent) return;
    canvas.focus();
    const code = button.dataset.code;
    const key = button.dataset.key;
    const options = {code, key, bubbles: true, cancelable: true};
    canvas.dispatchEvent(new KeyboardEvent('keydown', options));
    setTimeout(() => canvas.dispatchEvent(new KeyboardEvent('keyup', options)), 120);
  });
});


start.click();
