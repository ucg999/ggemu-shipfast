(() => {
  const notice = document.querySelector('#age-notice');
  notice.addEventListener('cancel', event => event.preventDefault());
  document.querySelector('#age-continue').addEventListener('click', () => notice.close());
  notice.showModal();
})();
