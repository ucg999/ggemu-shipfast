(function () {
  'use strict';
  window.gbaDownload = function (data, filename) {
    var objectUrl = data instanceof Blob ? URL.createObjectURL(data) : null;
    var link = document.createElement('a');
    link.href = objectUrl || data;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (objectUrl) window.setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 60000);
  };
})();
