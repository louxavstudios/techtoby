(() => {
    'use strict';
    const wallpaper_key='ttcWallpaper';
    const default_wallpaper='https://cdn.dummtoby.network/assets/100001.png';
    function validWallpaper(value){try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='cdn.dummtoby.network'&&url.pathname.startsWith('/assets/')&&/\.(png|jpg|jpeg|webp)$/i.test(url.pathname);}catch{return false;}}
    function currentWallpaper(){try{const value=localStorage.getItem(wallpaper_key);return validWallpaper(value)?value:null;}catch{return null;}}
    function applyWallpaper(){const url=currentWallpaper();document.documentElement.classList.toggle('ttc-custom-wallpaper',!!url);if(url)document.documentElement.style.setProperty('--ttc-wallpaper','url('+JSON.stringify(url)+')');else document.documentElement.style.removeProperty('--ttc-wallpaper');}
    async function uploadWallpaper(file){
        if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG or WebP image.');
        if(file.size>8*1024*1024)throw Error('Wallpaper must be 8 MB or smaller.');
        if(typeof createImageBitmap==='function'){const bitmap=await createImageBitmap(file);bitmap.close();}
        else{const preview=new Image(),url=URL.createObjectURL(file);try{preview.src=url;await preview.decode();}finally{URL.revokeObjectURL(url);}}
        const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];
        const response=await fetch('https://api.louxav.com/assets?cdn=techtoby&extension='+extension,{method:'POST',body:file,headers:{'Content-Type':file.type},signal:AbortSignal.timeout(60000)});
        const result=await response.json().catch(()=>({}));if(!response.ok||!validWallpaper(result.url))throw Error(result.error||'Wallpaper upload failed.');
        localStorage.setItem(wallpaper_key,result.url);applyWallpaper();window.dispatchEvent(new Event('techtoby-wallpaper-change'));return result.url;
    }
    function resetWallpaper(){localStorage.removeItem(wallpaper_key);applyWallpaper();window.dispatchEvent(new Event('techtoby-wallpaper-change'));}
    function normalizeIcons(){
        const names={back:'arrow_back_ios_new',home:'home',apps:'select_window',settings:'settings'};
        document.querySelectorAll('.MobileSystemNav button[data-mobile-nav]').forEach(button=>{const name=names[button.dataset.mobileNav];if(!name)return;const svg=button.querySelector('svg');if(svg){const icon=document.createElement('span');icon.className='material-symbols-outlined';icon.setAttribute('aria-hidden','true');icon.textContent=name;svg.replaceWith(icon);}});
    }
    if(document.documentElement.classList.contains('ttc-embedded')){
        document.addEventListener('pointerdown',()=>{try{window.parent.TechtobyWindows?.focusFrame(window.frameElement);}catch{}},true);
        document.addEventListener('click',event=>{
            if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.defaultPrevented)return;
            const link=event.target.closest('a[href]');if(!link||link.target==='_blank'||link.hasAttribute('download'))return;
            try{
                const url=new URL(link.href),root=new URL('../',location.href);
                if(url.origin!==root.origin)return;
                if(url.pathname===root.pathname||url.pathname===root.pathname+'index.html'){
                    event.preventDefault();window.parent.TechtobyWindows?.minimizeFrame(window.frameElement);
                    if(url.hash==='#getting-started')window.parent.openGettingStarted?.();
                    else if(url.hash==='#opened-apps')window.parent.TechtobyMobileApps?.recent();
                }else if(url.pathname!==location.pathname&&window.parent.TechtobyOpenAppPath?.(url.href))event.preventDefault();
            }catch{}
        },true);
    }
    if(window.top===window&&!document.documentElement.classList.contains('mobile-home')&&!document.documentElement.classList.contains('desktop-home')){
        document.addEventListener('click',event=>{
            const target=event.target.closest('.MobileSystemNav [data-mobile-nav=apps],.MobileSystemNav a[href*="#opened-apps"],.MobileNav [aria-label="Opened apps"],.MailSystemNav a[href*="#opened-apps"]');
            if(!target||!matchMedia('(max-width:768px)').matches)return;
            const id=location.pathname.split('/').filter(Boolean)[0];if(!id)return;
            event.preventDefault();event.stopImmediatePropagation();location.assign('/?open='+encodeURIComponent(id)+'#opened-apps');
        },true);
    }
    applyWallpaper();
    window.TechtobySystem={currentWallpaper,defaultWallpaper:default_wallpaper,uploadWallpaper,resetWallpaper,applyWallpaper};
    window.addEventListener('storage',event=>{if(event.key===wallpaper_key||event.key===null)applyWallpaper();});
    window.addEventListener('techtoby-shell-refresh',()=>{applyWallpaper();window.dispatchEvent(new Event('techtoby-wallpaper-change'));});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',normalizeIcons,{once:true});else normalizeIcons();
})();