(() => {
    'use strict';
    if(!document.documentElement.classList.contains('desktop-home'))return;
    const host=document.getElementById('winWindows'), taskbar=document.getElementById('winTaskbar');
    const records=new Map();let active=null,stack=10;
    const bounds=()=>({width:window.innerWidth,height:Math.max(1,taskbar.getBoundingClientRect().top)});
    const icon=(name)=>{const span=document.createElement('span');span.className='material-symbols-outlined';span.setAttribute('aria-hidden','true');span.textContent=name;return span;};
    const reduced_motion=matchMedia('(prefers-reduced-motion: reduce)');
    const preview=document.createElement('div');preview.className='WinSnapPreview';preview.hidden=true;host.appendChild(preview);
    let preview_animation=null,preview_mode=null;
    function snapRect(mode){const b=bounds();return mode==='max'?{x:0,y:0,width:b.width,height:b.height}:mode==='left'?{x:0,y:0,width:Math.floor(b.width/2),height:b.height}:{x:Math.floor(b.width/2),y:0,width:Math.ceil(b.width/2),height:b.height};}
    function snapMode(x,y){const b=bounds();if(y<=12&&y>=-8)return 'max';if(y<0||y>b.height)return null;if(x<=12&&b.width>=720)return 'left';if(x>=b.width-12&&b.width>=720)return 'right';return null;}
    function showPreview(mode,record){
        if(!mode){hidePreview();return;}if(preview_mode===mode)return;
        preview_mode=mode;preview_animation?.cancel();preview.hidden=false;
        const r=snapRect(mode);Object.assign(preview.style,{left:r.x+4+'px',top:r.y+4+'px',width:Math.max(0,r.width-8)+'px',height:Math.max(0,r.height-8)+'px'});
        preview.style.zIndex=String(Number(record.element.style.zIndex)-1);
        if(!reduced_motion.matches)preview_animation=preview.animate([{opacity:0,transform:'scale(.965)'},{opacity:1,transform:'scale(1)'}],{duration:160,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
    function hidePreview(){preview_animation?.cancel();preview_animation=null;preview_mode=null;preview.hidden=true;}
    function stopAnimation(record){record.animation?.cancel();record.animation=null;}
    function animate(record,frames,duration=210,done=null){
        stopAnimation(record);
        if(reduced_motion.matches||typeof record.element.animate!=='function'){done?.();return;}
        const animation=record.element.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});
        record.animation=animation;
        animation.onfinish=()=>{if(record.animation!==animation)return;record.animation=null;animation.cancel();done?.();};
    }
    function visualRect(record){const r=record.element.getBoundingClientRect();return {x:r.left,y:r.top,width:r.width,height:r.height};}
    function animatePlace(record,rect){
        const before=visualRect(record);stopAnimation(record);place(record,rect);const after=record.rect;
        if(before.width&&before.height)animate(record,[{transformOrigin:'top left',transform:'translate('+(before.x-after.x)+'px,'+(before.y-after.y)+'px) scale('+before.width/after.width+','+before.height/after.height+')'},{transformOrigin:'top left',transform:'none'}],230);
    }
    function taskTransform(record){
        const pin=[...taskbar.querySelectorAll('[data-app-id]')].find(a=>a.dataset.appId===record.id);
        const p=pin?.getBoundingClientRect(),r=record.rect;
        const x=(p?p.left+p.width/2:innerWidth/2)-(r.x+r.width/2),y=(p?p.top+p.height/2:bounds().height)-(r.y+r.height/2);
        return 'translate('+x+'px,'+y+'px) scale(.12)';
    }
    function notify(){window.dispatchEvent(new Event('techtoby-windows-change'));}
    function focus(record){
        if(!record||record.closing)return;const was_minimized=record.minimized;record.element.hidden=false;record.minimized=false;if(was_minimized){record.element.classList.remove('WinWindowLeaving');animate(record,[{opacity:.15,transform:taskTransform(record)},{opacity:1,transform:'none'}],210);}
        if(stack>10000){[...records.values()].sort((a,b)=>Number(a.element.style.zIndex)-Number(b.element.style.zIndex)).forEach((item,index)=>item.element.style.zIndex=10+index);stack=10+records.size;}
        record.element.style.zIndex=String(++stack);active=record.id;
        for(const item of records.values())item.element.classList.toggle('WinWindowActive',item===record);
        notify();
    }
    function pickActive(){const visible=[...records.values()].filter(r=>!r.minimized&&!r.closing).sort((a,b)=>Number(b.element.style.zIndex)-Number(a.element.style.zIndex));active=null;if(visible.length)focus(visible[0]);else notify();}
    function fit(rect){
        const b=bounds(),min_w=Math.min(360,b.width),min_h=Math.min(240,b.height);
        const width=Math.max(min_w,Math.min(rect.width,b.width)),height=Math.max(min_h,Math.min(rect.height,b.height));
        return {x:Math.max(0,Math.min(rect.x,b.width-width)),y:Math.max(0,Math.min(rect.y,b.height-height)),width,height};
    }
    function place(record,rect){record.rect=fit(rect);const r=record.rect;Object.assign(record.element.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});}
    function updateMode(record,mode){
        record.mode=mode;record.maximized=mode==='max';record.element.classList.toggle('WinMaximized',record.maximized);record.element.classList.toggle('WinSnapped',mode==='left'||mode==='right');
        record.max_button.replaceChildren(icon(mode?'filter_none':'crop_square'));record.max_button.title=mode?'Restore window':'Maximize window';record.max_button.setAttribute('aria-label',record.max_button.title);
    }
    function snap(record,mode){
        if(record.closing)return;if(!record.mode)record.restore={...record.rect};updateMode(record,mode);focus(record);animatePlace(record,snapRect(mode));
    }
    function maximize(record){
        if(record.closing)return;
        if(record.mode){const restore=record.restore||record.rect;updateMode(record,null);focus(record);animatePlace(record,restore);}
        else snap(record,'max');
    }
    function minimize(record){
        if(record.minimized||record.closing)return;
        record.minimized=true;record.element.classList.remove('WinWindowActive');record.element.classList.add('WinWindowLeaving');
        animate(record,[{opacity:1,transform:'none'},{opacity:0,transform:taskTransform(record)}],190,()=>{if(record.minimized){record.element.hidden=true;record.element.classList.remove('WinWindowLeaving');}});
        if(active===record.id)pickActive();else notify();
    }
    function close(record){
        if(record.closing)return;record.closing=true;record.element.classList.add('WinWindowLeaving');records.delete(record.id);
        if(active===record.id)pickActive();else notify();
        animate(record,[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.96) translateY(8px)'}],140,()=>record.element.remove());
    }
    function button(label,name,handler){const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.appendChild(icon(name));b.addEventListener('click',handler);return b;}
    function pointerOperation(event,record,edge){
        if(event.button!==0||record.closing||(record.mode&&edge!=='move'))return;
        event.preventDefault();focus(record);stopAnimation(record);
        const target=event.currentTarget;let start_x=event.clientX,start_y=event.clientY,initial={...record.rect},moved=false,pending_snap=null;
        const initial_mode=record.mode,grab_ratio=Math.max(.1,Math.min(.9,(event.clientX-initial.x)/initial.width)),grab_y=Math.max(0,Math.min(32,event.clientY-initial.y));
        target.setPointerCapture(event.pointerId);host.classList.add('WinInteracting');
        const move=e=>{
            let dx=e.clientX-start_x,dy=e.clientY-start_y;
            if(!moved&&Math.hypot(dx,dy)<5)return;
            if(!moved&&initial_mode){const restore=record.restore||{width:Math.min(900,bounds().width),height:Math.min(600,bounds().height)};updateMode(record,null);place(record,{...restore,x:e.clientX-restore.width*grab_ratio,y:e.clientY-grab_y});initial={...record.rect};start_x=e.clientX;start_y=e.clientY;dx=dy=0;}
            moved=true;let next={...initial};
            if(edge==='move'){next.x+=dx;next.y+=dy;pending_snap=snapMode(e.clientX,e.clientY);showPreview(pending_snap,record);}
            else{
                const b=bounds(),min_w=Math.min(360,b.width),min_h=Math.min(240,b.height);
                if(edge.includes('e'))next.width=Math.max(min_w,Math.min(initial.width+dx,b.width-initial.x));
                if(edge.includes('s'))next.height=Math.max(min_h,Math.min(initial.height+dy,b.height-initial.y));
                if(edge.includes('w')){next.x=Math.max(0,Math.min(initial.x+dx,initial.x+initial.width-min_w));next.width=initial.x+initial.width-next.x;}
                if(edge.includes('n')){next.y=Math.max(0,Math.min(initial.y+dy,initial.y+initial.height-min_h));next.height=initial.y+initial.height-next.y;}
            }
            place(record,next);
        };
        const finish=e=>{target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',finish);target.removeEventListener('pointercancel',finish);target.removeEventListener('lostpointercapture',finish);host.classList.remove('WinInteracting');hidePreview();if(e.type==='pointerup'&&moved&&pending_snap)snap(record,pending_snap);};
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
        const frame=document.createElement('iframe');frame.className='WinFrame';frame.title=title;
        const record={id:app.name,app,element,frame,minimized:false,maximized:false,mode:null,closing:false,animation:null,rect:null,restore:null};
        const min_button=button('Minimize window','remove',()=>minimize(record)),max_button=button('Maximize window','crop_square',()=>maximize(record)),close_button=button('Close window','close',()=>close(record));close_button.classList.add('WinCloseWindow');record.max_button=max_button;
        controls.append(min_button,max_button,close_button);header.append(brand,caption,controls);element.append(header,frame);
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
        place(record,{x:(b.width-width)/2+offset,y:(b.height-height)/2+offset,width,height});focus(record);animate(record,[{opacity:0,transform:'translateY(10px) scale(.96)'},{opacity:1,transform:'none'}],200);frame.src=url.href;return record;
    }
    function taskClick(app,title){const r=records.get(app.name);if(!r)return open(app,title);if(!r.minimized&&active===r.id)minimize(r);else focus(r);}
    window.TechtobyWindows={open,taskClick,closeApp:id=>{const r=records.get(id);if(r)close(r);},minimizeFrame:frame=>{const r=[...records.values()].find(item=>item.frame===frame);if(r)minimize(r);},focusFrame:frame=>{const r=[...records.values()].find(item=>item.frame===frame);if(r&&active!==r.id)focus(r);},list:()=>[...records.values()].map(r=>({id:r.id,app:r.app,minimized:r.minimized,active:active===r.id}))};
    window.addEventListener('resize',()=>{for(const r of records.values()){if(r.mode){if(r.mode!=='max'&&bounds().width<720){updateMode(r,null);place(r,r.restore||r.rect);}else place(r,snapRect(r.mode));}else place(r,r.rect);}});
})();