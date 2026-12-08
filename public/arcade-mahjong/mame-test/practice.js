const practice = document.querySelector('#practice');
const controls = document.querySelector('#practice-controls');
const checkpoint = document.querySelector('#checkpoint');
const retryHand = document.querySelector('#retry-hand');
const notice = document.querySelector('#practice-status');
const practicePath = '/practice.sta';

practice.addEventListener('change', () => {
  controls.hidden = !practice.checked;
});

checkpoint.addEventListener('click', async () => {
  if (!start.disabled || status.textContent || !window.JSMAME?.save) return;
  const fs = Module.FS;
  if (fs.analyzePath(practicePath).exists) fs.unlink(practicePath);
  checkpoint.disabled = true;
  retryHand.disabled = true;
  notice.textContent = '正在记录…';
  JSMAME.save(practicePath);
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    if (fs.analyzePath(practicePath).exists && fs.stat(practicePath).size > 0) {
      retryHand.disabled = false;
      break;
    }
  }
  checkpoint.disabled = false;
  notice.textContent = retryHand.disabled ? '记录失败，请重试。' : '已记录，可以回到此处重打。';
  canvas.focus();
});

retryHand.addEventListener('click', () => {
  JSMAME.load(practicePath);
  canvas.focus();
});
