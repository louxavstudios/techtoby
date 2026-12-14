/* Site-wide Mail unread indicator; private messages never enter localStorage. */
(() => {
    if (window.TechtobyMail) return;
    const icon_url = 'https://cdn.dummtoby.network/dump/mail.webp';
    const sound_url = 'https://cdn.dummtoby.network/dump/notification.mp3';
    const preference_key = '__ttcAccountMailSound';
    let title = document.title;
    const audio = new Audio(sound_url);
    audio.preload = 'none';
    let summary = {unread:0,latest:0};
    let running = null;
    let identity = null;
    let favicon = null;
    const account = () => window.TechtobyAccount?.current();
    function readLocal(key) { try {return localStorage.getItem(key);} catch {return null;} }
    function writeLocal(key,value) { try {localStorage.setItem(key,value);} catch {} }
    function soundEnabled() { return readLocal(preference_key)==='1'; }
    function updateIndicators() {
        document.title = (summary.unread ? '● ('+summary.unread+') ' : '') + title;
        if (!favicon) {
            favicon = document.createElement('link');
            favicon.rel = 'icon'; favicon.type = 'image/svg+xml';
            favicon.href = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="13" width="56" height="42" rx="8" fill="#354b83"/><path d="m7 18 25 20 25-20" fill="none" stroke="white" stroke-width="4"/><circle cx="53" cy="11" r="10" fill="#dc2626" stroke="white" stroke-width="2"/></svg>');
        }
        if (summary.unread && !favicon.isConnected) document.head.append(favicon);
        else if (!summary.unread) favicon.remove();
        document.querySelectorAll('[data-app-id="mail"]').forEach(el => {
            el.classList.toggle('MailUnread',summary.unread>0);
            if(summary.unread)el.setAttribute('data-mail-unread',String(summary.unread));
            else el.removeAttribute('data-mail-unread');
        });
        try {
            const promise = summary.unread ? navigator.setAppBadge?.(summary.unread) : navigator.clearAppBadge?.();
            promise?.catch(()=>{});
        } catch {}
        window.dispatchEvent(new CustomEvent('techtoby-mail-summary',{detail:{...summary}}));
    }
    async function claimArrival(id, latest, unread) {
        const key = '__ttcAccountMailLatest_'+id;
        const work = () => {
            if(String(account()?.id)!==id)return false;
            const previous = readLocal(key);
            const seen = Number(previous)||0;
            if(previous===null || latest>seen)writeLocal(key,String(Math.max(seen,latest)));
            return previous!==null && latest>seen && unread>0;
        };
        if(navigator.locks) return navigator.locks.request('techtoby-mail-notify-'+id,work);
        return work();
    }
    function announce() {
        if(soundEnabled()){audio.currentTime=0;audio.play().catch(()=>{});}
        if(document.hidden && typeof Notification!=='undefined' && Notification.permission==='granted'){
            try {
                const notice=new Notification('Techtoby Mail',{body:'You have new mail.',icon:icon_url,tag:'techtoby-mail'});
                notice.onclick=()=>{window.focus();location.href=new URL('mail/',window.TechtobyMail.base).href;notice.close();};
            } catch {}
        }
    }
    async function refresh() {
        const current=account();
        if(!current){summary={unread:0,latest:0};identity=null;updateIndicators();return summary;}
        const id=String(current.id);
        if(running)return running;
        if(identity!==id){identity=id;summary={unread:0,latest:0};}
        running=(async()=>{
            try {
                const result=await window.TechtobyAccount.mailRequest('summary');
                if(String(account()?.id)!==id)return summary;
                summary={unread:Math.max(0,Number(result.unread)||0),latest:Math.max(0,Number(result.latest)||0)};
                updateIndicators();
                if(await claimArrival(id,summary.latest,summary.unread))announce();
            } catch { /* API unavailable or not deployed: never announce a fabricated count. */ }
            return summary;
        })();
        try{return await running;}finally{running=null;}
    }
    async function enableAlerts() {
        writeLocal(preference_key,'1');
        audio.currentTime=0;
        const sound_test=audio.play().then(()=>true).catch(()=>false);
        let permission='unsupported';
        if(typeof Notification!=='undefined'){
            try{permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;}catch{}
        }
        return {sound:await sound_test,permission};
    }
    function disableSound(){writeLocal(preference_key,'0');audio.pause();}
    const base=new URL('../',document.currentScript.src).href;
    window.TechtobyMail={refresh,enableAlerts,disableSound,soundEnabled,current:()=>({...summary}),base};
    function start(){
        title = document.title;
        const style=document.createElement('style');
        style.textContent="[data-app-id=\"mail\"].MailUnread .icon-img{\n    position:relative;\n    overflow:visible;\n}\n[data-app-id=\"mail\"].MailUnread .icon-img img{\n    border-radius:inherit;\n}\n[data-app-id=\"mail\"].MailUnread .icon-img::after{\n    content:\"\";\n    position:absolute;\n    box-sizing:border-box;\n    top:0;\n    right:0;\n    width:14px;\n    height:14px;\n    transform:translate(35%,-35%);\n    border:2px solid white;\n    border-radius:50%;\n    background:#dc2626;\n    z-index:4;\n    pointer-events:none;\n}\n.WinPinned [data-app-id=\"mail\"].MailUnread .icon-img::after,\n.WinAppRow [data-app-id=\"mail\"].MailUnread .icon-img::after{\n    width:10px;\n    height:10px;\n    border-width:1.5px;\n}\n.mobile-home [data-app-id=\"mail\"].MailUnread .icon-img::after{\n    width:16px;\n    height:16px;\n}";
        document.head.append(style);
        // The home screen loads its icons asynchronously.
        new MutationObserver(records=>{
            if(records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches?.('[data-app-id="mail"]')||node.querySelector?.('[data-app-id="mail"]')))))updateIndicators();
        }).observe(document.body,{childList:true,subtree:true});
        refresh();
        setInterval(refresh,15000);
        document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
        window.addEventListener('online',refresh);
        window.addEventListener('focus',refresh);
        window.addEventListener('storage',event=>{if(event.key==='__ttcAccount')refresh();});
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();