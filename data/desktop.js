(() => {
    'use strict';
    const desktop = document.getElementById('winDesktop');
    const start_button = document.getElementById('winStartButton');
    const menu = document.getElementById('winStartMenu');
    const list = document.getElementById('winAppList');
    const search = document.getElementById('winSearchInput');
    const pins = document.getElementById('winPinned');
    const running=document.getElementById('winRunning'), context=document.getElementById('winContext'), selection=document.getElementById('winSelection');
    const announcement = document.getElementById('winAnnouncement');
    const key = 'ttcDesktopHiddenApps';
    const order_key = 'ttcDesktopShortcutOrder';
    const position_key = 'ttcDesktopShortcutPositions';
    const pinned_ids = ['mail','stockmarket','settings'];
    const names = {floorplanner:'Floorplanner',bbcomputer:'Computer Decal Designer',bbfamtree:'Family Tree Generator',bbmural:'Mural Generator',bbbusinessman:'Business Manager',bbwhiteboard:'Whiteboard',bsecsign:'BS.EC Sign Generator',stockmarket:'Stock Market',mail:'Mail',settings:'Settings'};
    let apps = [], hidden = new Set(), order = [], positions = {}, dragging = null;
    const selected=new Set();let selection_drag=null,suppress_click_until=0;
    const cell_width = 104, cell_height = 99, padding = 12;
    const freeLayout = () => localStorage.getItem('placeAnywhere') !== 'false';
    const readPositions = () => { try { const value = JSON.parse(localStorage.getItem(position_key)||'{}'); return value && typeof value==='object' && !Array.isArray(value)?value:{}; } catch { return {}; } };
    const read = name => { try { const value = JSON.parse(localStorage.getItem(name) || '[]'); return Array.isArray(value) ? value.filter(id=>typeof id==='string') : []; } catch { return []; } };
    const save = (name,value) => { try { localStorage.setItem(name,JSON.stringify(value)); } catch { announcement.textContent='Unable to save desktop preferences on this device.'; } };
    const appName = app => app.display_name || names[app.name] || app.long_name || app.name;
    const mobile = document.documentElement.classList.contains('mobile-home');
    function guide() { closeStart(); window.openGettingStarted?.(); }
    if (mobile) {
        document.getElementById('mobileGuideButton').addEventListener('click',()=>window.openGettingStarted?.());
        return;
    }
    function icon(app) {
        const holder=document.createElement('span'); holder.className='icon-img';
        const image=document.createElement('img'); image.alt=''; image.src=app.icon||'https://cdn.dummtoby.network/assets/100005.png';
        image.onerror=()=>{image.remove();holder.textContent=appName(app).slice(0,1);};
        holder.appendChild(image); return holder;
    }
    function launch(event,app){
        if(event.metaKey||event.altKey)return;
        event.preventDefault();if(Date.now()<suppress_click_until)return;
        closeStart();closeContext();
        try{localStorage.setItem('techtobyLastOpenedApp',JSON.stringify({name:app.long_name||appName(app),path:app.path,icon:app.icon||'',openedAt:Date.now()}));}catch{}
        if(event.currentTarget.classList.contains('WinTaskbarApp'))window.TechtobyWindows.taskClick(app,appName(app));
        else window.TechtobyWindows.open(app,appName(app));
    }
    function link(app,class_name,with_label=true) {
        const a=document.createElement('a');a.className=class_name;a.href=app.path;a.dataset.appId=app.name;a.title=appName(app);a.setAttribute('aria-label',appName(app));a.appendChild(icon(app));
        if(with_label){const label=document.createElement('span');label.className='WinShortcutLabel';label.textContent=appName(app);a.appendChild(label);}
        if(class_name!=='WinShortcut')a.addEventListener('click',event=>launch(event,app));return a;
    }
    function renderDesktop() {
        desktop.replaceChildren();
        const free = freeLayout(); desktop.classList.toggle('WinFreeLayout',free);
        const by_id=new Map(apps.map(app=>[app.name,app]));
        for(const id of [...new Set([...order,...apps.map(app=>app.name)])]){
            const app=by_id.get(id);if(!app||hidden.has(id))continue;
            const a=link(app,'WinShortcut');a.draggable=true;a.classList.toggle('selected',selected.has(id));
            a.addEventListener('click',event=>{event.preventDefault();if(Date.now()<suppress_click_until)return;if(event.ctrlKey||event.metaKey||event.shiftKey){if(selected.has(id))selected.delete(id);else selected.add(id);}else{selected.clear();selected.add(id);}paintSelection();});
            a.addEventListener('dblclick',event=>launch(event,app));
            a.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();launch(event,app);}});
            a.addEventListener('dragstart',event=>{dragging=id;if(!selected.has(id)){selected.clear();selected.add(id);paintSelection();}event.dataTransfer.setData('text/plain',id);event.dataTransfer.effectAllowed='move';});
            a.addEventListener('dragend',()=>{dragging=null;suppress_click_until=Date.now()+250;});
            a.addEventListener('dragover',event=>{if(dragging){event.preventDefault();event.dataTransfer.dropEffect='move';}});
            a.addEventListener('drop',event=>{if(freeLayout())return;event.preventDefault();if(!dragging||dragging===id)return;const ids=[...desktop.querySelectorAll('[data-app-id]')].map(el=>el.dataset.appId).filter(item=>item!==dragging);ids.splice(ids.indexOf(id),0,dragging);order=ids;save(order_key,order);dragging=null;renderDesktop();});
            desktop.appendChild(a);
        }
        if(free) positions={...positions,...arrangeFree()};
    }
    function arrangeFree(preferred_id=null, preferred_cell=null) {
        const cols=Math.max(1,Math.floor((desktop.clientWidth-padding*2)/cell_width));
        const rows=Math.max(1,Math.floor((desktop.clientHeight-padding*2)/cell_height));
        const icons=[...desktop.querySelectorAll('.WinShortcut')];
        const max_cols=Math.max(cols,Math.ceil(icons.length/rows));
        const occupied=new Set(), placed={};
        const clamp=(cell)=>({col:Math.max(0,Math.min(max_cols-1,Number.isInteger(cell?.col)?cell.col:0)),row:Math.max(0,Math.min(rows-1,Number.isInteger(cell?.row)?cell.row:0))});
        const valid=cell=>Number.isInteger(cell?.col)&&Number.isInteger(cell?.row);
        const place=(icon,cell)=>{
            const key=cell.col+':'+cell.row;occupied.add(key);placed[icon.dataset.appId]=cell;
            icon.style.left=(padding+cell.col*cell_width)+'px';icon.style.top=(padding+cell.row*cell_height)+'px';
        };
        const preferred=icons.find(icon=>icon.dataset.appId===preferred_id);
        if(preferred&&preferred_cell){
            const origin={col:Math.round((parseFloat(preferred.style.left)-padding)/cell_width)||0,row:Math.round((parseFloat(preferred.style.top)-padding)/cell_height)||0};
            const target=clamp(preferred_cell);place(preferred,target);
            for(const item of icons.filter(item=>item!==preferred&&selected.has(item.dataset.appId))){const cell=clamp({col:Math.round((parseFloat(item.style.left)-padding)/cell_width)+target.col-origin.col,row:Math.round((parseFloat(item.style.top)-padding)/cell_height)+target.row-origin.row});if(!occupied.has(cell.col+':'+cell.row))place(item,cell);}
        }
        for(const icon of icons){
            const id=icon.dataset.appId;if(placed[id]||!valid(positions[id]))continue;
            const cell=clamp(positions[id]);if(!occupied.has(cell.col+':'+cell.row))place(icon,cell);
        }
        for(const icon of icons){
            if(placed[icon.dataset.appId])continue;
            let index=0;while(occupied.has(Math.floor(index/rows)+':'+index%rows))index++;
            place(icon,{col:Math.floor(index/rows),row:index%rows});
        }
        return placed;
    }
    desktop.addEventListener('dragover',event=>{if(dragging&&freeLayout()){event.preventDefault();event.dataTransfer.dropEffect='move';}});
    desktop.addEventListener('drop',event=>{
        if(!dragging||!freeLayout())return;
        event.preventDefault();
        const rect=desktop.getBoundingClientRect();
        positions={...positions,...arrangeFree(dragging,{col:Math.floor((event.clientX-rect.left+desktop.scrollLeft-padding)/cell_width),row:Math.floor((event.clientY-rect.top-padding)/cell_height)})};
        save(position_key,positions);dragging=null;suppress_click_until=Date.now()+250;
    });
    window.addEventListener('resize',()=>{if(freeLayout())arrangeFree();});
    function paintSelection(){desktop.querySelectorAll('.WinShortcut').forEach(a=>a.classList.toggle('selected',selected.has(a.dataset.appId)));}
    desktop.addEventListener('pointerdown',event=>{
        if(event.button!==0||event.target.closest('.WinShortcut'))return;
        closeContext();if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey)selected.clear();paintSelection();
        selection_drag={x:event.clientX,y:event.clientY,base:new Set(selected),pointer:event.pointerId};
        desktop.setPointerCapture(event.pointerId);selection.hidden=false;Object.assign(selection.style,{left:event.clientX+'px',top:event.clientY+'px',width:'0px',height:'0px'});
    });
    desktop.addEventListener('pointermove',event=>{
        if(!selection_drag||event.pointerId!==selection_drag.pointer)return;
        const rect=desktop.getBoundingClientRect(),x=Math.max(rect.left,Math.min(rect.right,event.clientX)),y=Math.max(rect.top,Math.min(rect.bottom,event.clientY));
        const left=Math.min(selection_drag.x,x),top=Math.min(selection_drag.y,y),right=Math.max(selection_drag.x,x),bottom=Math.max(selection_drag.y,y);
        Object.assign(selection.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
        selected.clear();selection_drag.base.forEach(id=>selected.add(id));
        if(right-left>3||bottom-top>3)for(const a of desktop.querySelectorAll('.WinShortcut')){const b=a.getBoundingClientRect();if(b.right>=left&&b.left<=right&&b.bottom>=top&&b.top<=bottom)selected.add(a.dataset.appId);}
        paintSelection();
    });
    function endSelection(){if(selection_drag){selection_drag=null;selection.hidden=true;}}
    desktop.addEventListener('pointerup',endSelection);desktop.addEventListener('pointercancel',endSelection);desktop.addEventListener('lostpointercapture',endSelection);
    function menuIcon(name){const span=document.createElement('span');span.className='material-symbols-outlined';span.setAttribute('aria-hidden','true');span.textContent=name;return span;}
    let context_origin=null;
    function closeContext(restore=false){const origin=context_origin;context.hidden=true;context_origin=null;if(restore&&origin?.isConnected)origin.focus({preventScroll:true});}
    context.addEventListener('keydown',event=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;const items=[...context.querySelectorAll('button')];if(!items.length)return;event.preventDefault();const i=items.indexOf(document.activeElement);items[event.key==='Home'?0:event.key==='End'?items.length-1:(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();});
    function showContext(event,actions,origin=null){
        context_origin=origin;context.replaceChildren();for(const [name,label,action] of actions){const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.append(menuIcon(name),document.createTextNode(label));button.onclick=()=>{closeContext();action();};context.appendChild(button);}
        context.hidden=false;context.style.left=Math.max(0,Math.min(event.clientX,innerWidth-context.offsetWidth-4))+'px';context.style.top=Math.max(0,Math.min(event.clientY,innerHeight-48-context.offsetHeight-4))+'px';context.querySelector('button')?.focus({preventScroll:true});
    }
    function restoreShortcuts(){hidden.clear();selected.clear();order=[];positions={};save(key,[]);save(order_key,[]);save(position_key,{});renderDesktop();renderStart();announcement.textContent='All shortcuts restored.';}
    function openSettings(){const app=apps.find(a=>a.name==='settings');if(!app)return;const record=window.TechtobyWindows.open(app,appName(app));try{if(record.frame.contentWindow.switchPage)record.frame.contentWindow.switchPage('os');else record.frame.addEventListener('load',()=>record.frame.contentWindow.switchPage?.('os'),{once:true});}catch{}}
    desktop.addEventListener('contextmenu',event=>{
        event.preventDefault();closeStart();const shortcut=event.target.closest('.WinShortcut');
        if(shortcut){const app=apps.find(a=>a.name===shortcut.dataset.appId);if(!app)return;if(!selected.has(app.name)){selected.clear();selected.add(app.name);paintSelection();}showContext(event,[['open_in_new','Open',()=>window.TechtobyWindows.open(app,appName(app))],['delete','Remove selected shortcuts',()=>{selected.forEach(id=>hidden.add(id));selected.clear();save(key,[...hidden]);renderDesktop();renderStart();}]]);}
        else showContext(event,[['refresh','Restore desktop shortcuts',restoreShortcuts],['wallpaper','Operating System settings',openSettings],['help','Getting Started',guide]]);
    });
    function renderStart(focus_id=null) {
        const query=search.value.trim().toLowerCase();list.replaceChildren();
        const matches=apps.filter(app=>[appName(app),app.long_name,app.name].join(' ').toLowerCase().includes(query)).sort((a,b)=>appName(a).localeCompare(appName(b)));
        for(const app of matches){
            const row=document.createElement('div');row.className='WinAppRow';
            const a=link(app,'',true);a.lastChild.className='WinAppLabel';
            a.setAttribute('aria-haspopup','menu');
            a.setAttribute('aria-keyshortcuts','Shift+F10 ContextMenu');
            const openAppContext=event=>{
                event.preventDefault();event.stopPropagation();
                const present=!hidden.has(app.name);
                const rect=a.getBoundingClientRect();
                const point=event.type==='keydown'||(event.clientX===0&&event.clientY===0)?{clientX:rect.left+16,clientY:rect.bottom}:event;
                showContext(point,[
                    ['open_in_new','Open',()=>a.click()],
                    [present?'remove_circle_outline':'add_to_home_screen',present?'Remove from desktop':'Add to desktop',()=>toggleShortcut(app,!present,true)]
                ],a);
            };
            a.addEventListener('contextmenu',openAppContext);
            a.addEventListener('keydown',event=>{if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10'))openAppContext(event);});
            row.appendChild(a);list.appendChild(row);
            if(app.name===focus_id)a.focus({preventScroll:true});
        }
        if(!matches.length){const empty=document.createElement('p');empty.className='WinNoApps';empty.textContent='No apps found.';list.appendChild(empty);}
    }
    function toggleShortcut(app,visible,focus=false) {
        if(visible)hidden.delete(app.name);else{hidden.add(app.name);selected.delete(app.name);}
        save(key,[...hidden]);renderDesktop();renderStart(focus?app.name:null);announcement.textContent=appName(app)+(visible?' added to desktop.':' removed from desktop.');
    }
    // Narrow, local-only helpers used to restore the tutorial's practice shortcut.
    window.TechtobyDesktopTutorial={
        ready:()=>apps.some(app=>app.name==='mail'),
        shortcutVisible:id=>apps.some(app=>app.name===id)&&!hidden.has(id),
        restoreShortcut:id=>{const app=apps.find(item=>item.name===id);if(app&&hidden.has(id))toggleShortcut(app,true);},
        closeMenus:()=>{closeContext();closeStart();}
    };
    window.TechtobyOpenAppPath=path=>{const url=new URL(path,location.href);if(url.origin!==location.origin)return false;const app=apps.find(a=>{const target=new URL(a.path,location.href);return target.pathname===url.pathname||target.pathname+'index.html'===url.pathname;});if(!app)return false;window.TechtobyWindows.open(app,appName(app));return true;};
    function renderPins(){
        const windows=window.TechtobyWindows.list();pins.replaceChildren();running.replaceChildren();
        for(const id of [...pinned_ids,...windows.map(w=>w.id).filter(id=>!pinned_ids.includes(id))]){
            const app=apps.find(item=>item.name===id);if(!app)continue;const a=link(app,'WinTaskbarApp',false),record=windows.find(w=>w.id===id);
            a.classList.toggle('WinRunningApp',!!record);a.classList.toggle('WinActiveApp',!!record?.active);a.classList.toggle('WinMinimizedApp',!!record?.minimized);
            if(record){a.setAttribute('aria-label',appName(app)+(record.minimized?' (minimized)':' (open)'));a.addEventListener('contextmenu',event=>{event.preventDefault();showContext(event,[['open_in_new','Show / minimize window',()=>window.TechtobyWindows.taskClick(app,appName(app))],['close','Close window',()=>window.TechtobyWindows.closeApp(id)]]);});}
            (pinned_ids.includes(id)?pins:running).appendChild(a);
        }
    }
    window.addEventListener('techtoby-windows-change',renderPins);
    function closeStart(restore=false){if(context_origin&&menu.contains(context_origin))closeContext();menu.hidden=true;start_button.setAttribute('aria-expanded','false');if(restore)start_button.focus();}
    function openStart(){closeContext();menu.hidden=false;start_button.setAttribute('aria-expanded','true');search.value='';renderStart();search.focus();}
    start_button.addEventListener('click',()=>menu.hidden?openStart():closeStart(true));
    search.addEventListener('input',()=>{closeContext();renderStart();});
    search.addEventListener('keydown',event=>{if(event.key==='Enter'){const first=list.querySelector('a');if(first){event.preventDefault();first.click();}}});
    document.addEventListener('pointerdown',event=>{if(event.target.closest?.('[data-onboarding-ui]'))return;if(!menu.contains(event.target)&&!start_button.contains(event.target)&&!context.contains(event.target))closeStart();if(!context.contains(event.target))closeContext();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(!context.hidden){closeContext(true);event.preventDefault();}else if(!menu.hidden)closeStart(true);else{selected.clear();paintSelection();}}});
    document.getElementById('winRestoreApps').onclick=restoreShortcuts;
    document.getElementById('winStartGuide').onclick=guide;
    function updateClock(){const now=new Date();document.getElementById('winTime').textContent=now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});document.getElementById('winDate').textContent=now.toLocaleDateString();}
    updateClock();setInterval(updateClock,15000);
    function refreshPreferences(){closeContext();hidden=new Set(read(key));order=read(order_key);positions=readPositions();renderDesktop();renderStart();}
    window.addEventListener('storage',event=>{if(event.key===key||event.key===order_key||event.key===position_key||event.key==='placeAnywhere')refreshPreferences();});
    window.addEventListener('techtoby-shell-refresh',refreshPreferences);
    async function init(){try{const response=await fetch('manifest.json?v=2.0');if(!response.ok)throw Error('Apps unavailable');const data=await response.json();apps=data.apps||[];if(apps.some(a=>a.admin)){let allowed=false;try{allowed=!!(await window.TechtobyAccount.adminRequest('status')).admin;}catch{}apps=apps.filter(a=>!a.admin||allowed);}hidden=new Set(read(key));order=read(order_key);positions=readPositions();renderDesktop();renderStart();renderPins();}catch{desktop.textContent='Unable to load apps. Refresh to try again.';}}
    init();
})();