(function () {
  var button = document.createElement('button');
  button.className = 'orientation-toggle';
  button.textContent = '云端检测';
  document.querySelector('.screen-bottom-band').appendChild(button);
  async function check(label, method, args, field) {
    var mini = window.xhs && window.xhs.miniTool;
    if (!mini || typeof mini[method] !== 'function') return label + '：接口不可用，请在支持内测的小红书端打开';
    try {
      var result = await mini[method](args);
      if (!result || !Array.isArray(result[field])) return label + '：返回格式异常';
      return label + '：查询成功，返回 ' + result[field].length + ' 条';
    } catch (error) {
      var code = error && error.errCode;
      if (code === 1005 || code === 1006 || code === 10003) return label + '：未授权（' + code + '）';
      return label + '：查询失败' + (code ? '（' + code + '）' : '');
    }
  }
  button.addEventListener('click', async function () {
    button.disabled = true;
    try {
      var results = await Promise.all([
        check('云存档','queryCloudStorage',{collection:'gba_saves',limit:1},'items'),
        check('排行榜','getRankList',{board:1,period:'all'},'data')
      ]);
      alert(results.join('\n'));
    } finally { button.disabled = false; }
  });
})();
