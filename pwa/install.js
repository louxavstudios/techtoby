(()=>{
'use strict';
const script=document.currentScript;if(!script)return;
const app_name=script.dataset.appName,worker=script.dataset.worker;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const buttons=[...document.querySelectorAll('[data-pwa-install]')];let install_prompt=null,installed=false;
if(window.top!==window){for(const b of buttons){b.hidden=app_name!=='Techtoby Mail';b.addEventListener('click',()=>window.open('/mail/','_blank','noopener'));}return;}
function refresh(){for(const b of buttons)b.hidden=standalone()||installed;}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install_prompt=e;refresh();});
window.addEventListener('appinstalled',()=>{installed=true;install_prompt=null;refresh();});
matchMedia('(display-mode: standalone)').addEventListener?.('change',refresh);
for(const b of buttons)b.addEventListener('click',async()=>{
 if(standalone()||installed)return;
 if(install_prompt){const prompt=install_prompt;install_prompt=null;try{await prompt.prompt();await prompt.userChoice;}catch{}}
 else await window.alert('Install '+app_name+' using your browser menu. On iPhone or iPad, use Safari’s Share menu and Add to Home Screen. On Android or desktop, choose Install app or Add to Home Screen if available.');
});
refresh();if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register(worker,{scope:worker==='/mail/sw.js'?'/mail/':'/'}).catch(error=>console.warn('PWA registration failed:',error));
})();