(() => {
    'use strict';
    if(!document.documentElement.classList.contains('desktop-home'))return;
    const host=document.getElementById('winWindows'), taskbar=document.getElementById('winTaskbar');
    const records=new Map();let active=null,stack=10;
    const bounds=()=>({width:window.innerWidth,height:Math.max(1,taskbar.getBoundingClientRect().top)});
    const icon=(name)=>{const span=document.createElement('span');span.className='material-symbols-outlined';span.setAttribute('aria-hidden','true');span.textContent=name;return span;};
    function notify(){window.dispatchEvent(new Event('techtoby-windows-change'));}
    function focus(record){
        if(!record)return;record.element.hidden=false;record.minimized=false;
        if(stack>10000){[...records.values()].sort((a,b)=>Number(a.element.style.zIndex)-Number(b.element.style.zIndex)).forEach((item,index)=>item.element.style.zIndex=10+index);stack=10+records.size;}
        record.element.style.zIndex=String(++stack);active=record.id;
        for(const item of records.values())item.element.classList.toggle('WinWindowActive',item===record);
        notify();
    }
    function pickActive(){const visible=[...records.values()].filter(r=>!r.minimized).sort((a,b)=>Number(b.element.style.zIndex)-Number(a.element.style.zIndex));active=null;if(visible.length)focus(visible[0]);else notify();}
    function fit(rect){
        const b=bounds(),min_w=Math.min(360,b.width),min_h=Math.min(240,b.height);
        const width=Math.max(min_w,Math.min(rect.width,b.width)),height=Math.max(min_h,Math.min(rect.height,b.height));
        return {x:Math.max(0,Math.min(rect.x,b.width-width)),y:Math.max(0,Math.min(rect.y,b.height-height)),width,height};
    }
    function place(record,rect){record.rect=fit(rect);const r=record.rect;Object.assign(record.element.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});}
    function maximize(record){
        if(record.maximized){record.maximized=false;record.element.classList.remove('WinMaximized');place(record,record.restore||record.rect);}
        else{record.restore={...record.rect};record.maximized=true;record.element.classList.add('WinMaximized');const b=bounds();place(record,{x:0,y:0,width:b.width,height:b.height});}
        record.max_button.replaceChildren(icon(record.maximized?'filter_none':'crop_square'));record.max_button.title=record.maximized?'Restore window':'Maximize window';record.max_button.setAttribute('aria-label',record.max_button.title);focus(record);
    }
    function minimize(record){if(document.fullscreenElement===record.element)document.exitFullscreen?.().catch(()=>{});record.minimized=true;record.element.hidden=true;record.element.classList.remove('WinWindowActive');if(active===record.id)pickActive();else notify();}
    function close(record){if(document.fullscreenElement===record.element)document.exitFullscreen?.().catch(()=>{});record.element.remove();records.delete(record.id);if(active===record.id)pickActive();else notify();}
    function fullscreen(record){if(document.fullscreenElement===record.element){document.exitFullscreen?.().catch(()=>{});return;}if(record.element.requestFullscreen)record.element.requestFullscreen().catch(()=>{if(!record.maximized)maximize(record);});else if(!record.maximized)maximize(record);}
    function button(label,name,handler){const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.appendChild(icon(name));b.addEventListener('click',handler);return b;}
    function pointerOperation(event,record,edge){
        if(event.button!==0||record.maximized||document.fullscreenElement===record.element)return;
        event.preventDefault();focus(record);
        const target=event.currentTarget,start_x=event.clientX,start_y=event.clientY,initial={...record.rect};
        target.setPointerCapture(event.pointerId);host.classList.add('WinInteracting');
        const move=e=>{
            const dx=e.clientX-start_x,dy=e.clientY-start_y;let next={...initial};
            if(edge==='move'){next.x+=dx;next.y+=dy;}
            else{
                const b=bounds(),min_w=Math.min(360,b.width),min_h=Math.min(240,b.height);
                if(edge.includes('e'))next.width=Math.max(min_w,Math.min(initial.width+dx,b.width-initial.x));
                if(edge.includes('s'))next.height=Math.max(min_h,Math.min(initial.height+dy,b.height-initial.y));
                if(edge.includes('w')){next.x=Math.max(0,Math.min(initial.x+dx,initial.x+initial.width-min_w));next.width=initial.x+initial.width-next.x;}
                if(edge.includes('n')){next.y=Math.max(0,Math.min(initial.y+dy,initial.y+initial.height-min_h));next.height=initial.y+initial.height-next.y;}
            }
            place(record,next);
        };
        const finish=()=>{target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',finish);target.removeEventListener('pointercancel',finish);target.removeEventListener('lostpointercapture',finish);host.classList.remove('WinInteracting');};
        target.addEventListener('pointermove',move);target.addEventListener('pointerup',finish);target.addEventListener('pointercancel',finish);target.addEventListener('lostpointercapture',finish);
    }
    function open(app,title){
        let existing=records.get(app.name);if(existing){focus(existing);return existing;}
        const url=new URL(app.path,location.href);if(url.origin!==location.origin)throw Error('Only installed same-origin apps may open in windows.');
        const element=document.createElement('article');element.className='WinWindow';element.dataset.windowId=app.name;element.setAttribute('aria-label',title);
        const header=document.createElement('header');header.className='WinWindowHeader';
        const brand=document.createElement('img');brand.src=app.icon||'';brand.alt='';
        const caption=document.createElement('span');caption.className='WinWindowTitle';caption.textContent=title;
        const controls=document.createElement('div');controls.className='WinWindowControls';
        const frame=document.createElement('iframe');frame.className='WinFrame';frame.title=title;frame.allowFullscreen=true;
        const record={id:app.name,app,element,frame,minimized:false,maximized:false,rect:null,restore:null};
        const min_button=button('Minimize window','remove',()=>minimize(record)),max_button=button('Maximize window','crop_square',()=>maximize(record)),full_button=button('Fullscreen','fullscreen',()=>fullscreen(record)),close_button=button('Close window','close',()=>close(record));close_button.classList.add('WinCloseWindow');record.max_button=max_button;
        controls.append(min_button,max_button,full_button,close_button);header.append(brand,caption,controls);element.append(header,frame);
        header.addEventListener('pointerdown',event=>{if(!event.target.closest('button'))pointerOperation(event,record,'move');});
        header.addEventListener('dblclick',event=>{if(!event.target.closest('button'))maximize(record);});
        element.addEventListener('pointerdown',()=>focus(record));
        for(const edge of ['n','s','e','w','ne','nw','se','sw']){const handle=document.createElement('div');handle.className='WinResize WinResize-'+edge;handle.addEventListener('pointerdown',event=>pointerOperation(event,record,edge));element.append(handle);}
        frame.addEventListener('load',()=>{
            if(!records.has(record.id))return;
            try{
                const url=new URL(frame.contentWindow.location.href);
                if(url.origin!==location.origin)return;
                const root=new URL('./',location.href).pathname,own_path=new URL(record.app.path,location.href).pathname;
                if(url.pathname===root||url.pathname===root+'index.html'){const guide=url.hash==='#getting-started';minimize(record);frame.src=new URL(record.app.path,location.href).href;if(guide)window.openGettingStarted?.();}
                else if(url.pathname!==own_path&&url.pathname!==own_path+'index.html'&&window.TechtobyOpenAppPath?.(url.href))frame.src=new URL(record.app.path,location.href).href;
            }catch{}
        });
        records.set(record.id,record);host.appendChild(element);const b=bounds(),width=Math.min(1060,Math.max(360,b.width*.78)),height=Math.min(760,Math.max(240,b.height*.83)),offset=(records.size-1)%5*20;
        place(record,{x:(b.width-width)/2+offset,y:(b.height-height)/2+offset,width,height});focus(record);frame.src=url.href;return record;
    }
    function taskClick(app,title){const r=records.get(app.name);if(!r)return open(app,title);if(!r.minimized&&active===r.id)minimize(r);else focus(r);}
    window.TechtobyWindows={open,taskClick,closeApp:id=>{const r=records.get(id);if(r)close(r);},minimizeFrame:frame=>{const r=[...records.values()].find(item=>item.frame===frame);if(r)minimize(r);},focusFrame:frame=>{const r=[...records.values()].find(item=>item.frame===frame);if(r&&active!==r.id)focus(r);},list:()=>[...records.values()].map(r=>({id:r.id,app:r.app,minimized:r.minimized,active:active===r.id}))};
    window.addEventListener('resize',()=>{for(const r of records.values()){if(r.maximized){const b=bounds();place(r,{x:0,y:0,width:b.width,height:b.height});}else place(r,r.rect);}});
})();