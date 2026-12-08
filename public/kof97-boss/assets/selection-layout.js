(function(){
 const status=document.getElementById('status'),picker=document.querySelector('.fighter-picker');
 function sync(){const selecting=!status.hidden&&!picker.hidden;if(document.body.classList.contains('kof97-selecting')!==selecting)document.body.classList.toggle('kof97-selecting',selecting);}
 const observer=new MutationObserver(sync);observer.observe(status,{attributes:true,attributeFilter:['hidden']});observer.observe(picker,{attributes:true,attributeFilter:['hidden']});sync();
})();
