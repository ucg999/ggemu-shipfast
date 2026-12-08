(function () {
  'use strict';
  if (window.UcgMemberAccess) return;
  var member = null, checkedAt = 0, pending = null, prompting = null;
  function publish(value, updatedAt) {
    member = value && value.id ? value : null;
    checkedAt = updatedAt || Date.now();
    window.dispatchEvent(new CustomEvent('ucg-member-access-changed', { detail: member }));
  }
  function check(fresh) {
    if (pending) return pending;
    if (!fresh && checkedAt && Date.now() - checkedAt < 3600000) return Promise.resolve(member);
    pending = fetch(fresh ? '/api/member?refresh=1' : '/api/member', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10000) })
      .then(async function (response) { if (!response.ok) throw Error('账号验证失败，请重试'); var data = await response.json(); publish(data.member, Math.min(Date.now(), Number(response.headers.get('X-Data-Updated-At')) || Date.now())); return member; })
      .catch(function (error) { publish(null); throw error; })
      .finally(function () { pending = null; });
    return pending;
  }
  function required() { var error = Error('请先登录账号后保存存档'); error.code = 'MEMBER_REQUIRED'; return error; }
  function login() {
    if (prompting) return prompting;
    prompting = new Promise(function (resolve, reject) {
      var dialog = document.createElement('dialog');
      dialog.style.cssText = 'width:min(92vw,360px);margin:auto;border:1px solid #d5d8d4;border-radius:10px;padding:22px;background:#f0f0ed;color:#303236;font:14px system-ui';
      dialog.innerHTML = '<form><h2 style="margin:0 0 14px;font-size:19px">登录账号</h2><p style="font-size:12px;color:#777">登录后可保存存档或游玩游戏币游戏。</p><label style="display:block;margin:12px 0">账号<input name="username" autocomplete="username" required style="display:block;box-sizing:border-box;width:100%;padding:9px;margin-top:5px;border:1px solid #ccc;border-radius:5px;background:#fff;color:#222"></label><label style="display:block;margin:12px 0">密码<input name="password" type="password" autocomplete="current-password" required style="display:block;box-sizing:border-box;width:100%;padding:9px;margin-top:5px;border:1px solid #ccc;border-radius:5px;background:#fff;color:#222"></label><p role="status" style="font-size:12px;color:#ad3434"></p><div style="display:flex;justify-content:flex-end;gap:10px"><button type="button" data-cancel style="padding:8px 16px">取消</button><button type="submit" style="padding:8px 16px">登录</button></div><p style="font-size:11px;margin-bottom:0"><a href="/zh-CN?login=1" target="_blank" rel="noopener">注册账号／找回密码</a></p></form>';
      dialog.setAttribute('aria-label', '登录账号');
      document.body.appendChild(dialog);
      var settled = false;
      function finish(value) { if (settled) return; settled = true; dialog.close(); dialog.remove(); prompting = null; if (value) resolve(value); else reject(required()); }
      dialog.addEventListener('cancel', function (event) { event.preventDefault(); finish(null); });
      dialog.querySelector('[data-cancel]').onclick = function () { finish(null); };
      dialog.querySelector('form').onsubmit = async function (event) {
        event.preventDefault();
        var button = dialog.querySelector('[type="submit"]'), password = dialog.querySelector('[name="password"]');
        button.disabled = true;
        try {
          var response = await fetch('/api/member', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', username: dialog.querySelector('[name="username"]').value, password: password.value }) });
          var data = await response.json();
          if (!response.ok || !data.member || !data.member.id) throw Error(data.error || '登录失败，请重试');
          publish(data.member);
          try { localStorage.setItem('ucg-member-access-revision', JSON.stringify({ loggedIn: true, at: Date.now() })); } catch {}
          finish(member);
        } catch (error) { dialog.querySelector('[role="status"]').textContent = error.message || '登录失败'; }
        finally { password.value = ''; button.disabled = false; }
      };
      dialog.showModal();
    });
    return prompting;
  }
  window.UcgMemberAccess = {
    check: check, login: login,
    get member() { return member; },
    async requireSave(interactive) {
      var current = await check(true);
      if (current) return current;
      if (interactive === false) throw required();
      return login();
    }
  };
  window.addEventListener('storage', function (event) {
    if (event.key !== 'ucg-member-access-revision') return;
    member = null; checkedAt = 0;
    try {
      if (JSON.parse(event.newValue || 'null')?.loggedIn === false) window.dispatchEvent(new Event('ucg-member-logout'));
      else void check(true).catch(function () {});
    } catch {}
  });
}());
