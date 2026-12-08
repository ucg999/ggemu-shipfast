(() => {
 const dialog=document.querySelector('#paytable');
 document.querySelector('#open-paytable').onclick=()=>dialog.showModal();
 document.querySelector('#close-paytable').onclick=()=>dialog.close();
 const select=document.querySelector('#coin-count-select');
 function render(){
  const saved=Number(localStorage.getItem('tarzanc-coin-count-v2')),amount=[1,10,100,1000].includes(saved)?saved:1;
  if(select.value!==String(amount))select.value=String(amount);
  select.disabled=!!window.tarzanWalletBusy;
 }
 select.onchange=()=>{
  if(window.tarzanWalletBusy){render();return;}
  localStorage.setItem('tarzanc-coin-count-v2',select.value);
  void window.tarzanWallet?.prepareCount().catch(()=>{});
 };
 render();setInterval(render,500);
})();
