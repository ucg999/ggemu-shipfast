window.createGgemuCrt = function (context) {
  const crtScanlineTile = document.createElement('canvas');
  crtScanlineTile.width = 2;
  crtScanlineTile.height = 2;
  const crtScanlineCtx = crtScanlineTile.getContext('2d');
  crtScanlineCtx.clearRect(0, 0, 2, 2);
  crtScanlineCtx.fillStyle = 'rgba(255, 255, 255, 0.015)';
  crtScanlineCtx.fillRect(0, 0, 2, 1);
  crtScanlineCtx.fillStyle = 'rgba(14, 18, 20, 0.075)';
  crtScanlineCtx.fillRect(0, 1, 2, 1);
  const crtScanlinePattern = context.createPattern(crtScanlineTile, 'repeat');
  return function drawGgemuCrt(x, y, width, height) {
    if (!crtScanlinePattern) return;
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = crtScanlinePattern;
    context.fillRect(x, y, width, height);
    const vignette = context.createRadialGradient(
      x + width / 2, y + height / 2, Math.min(width, height) * 0.3,
      x + width / 2, y + height / 2, Math.max(width, height) * 0.72
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(8, 12, 14, 0.08)');
    context.fillStyle = vignette;
    context.fillRect(x, y, width, height);
    context.restore();
  };
};
