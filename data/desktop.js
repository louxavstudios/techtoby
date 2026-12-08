(() => {
    'use strict';
    const desktop = document.getElementById('winDesktop');
    const start_button = document.getElementById('winStartButton');
    const menu = document.getElementById('winStartMenu');
    const list = document.getElementById('winAppList');
    const search = document.getElementById('winSearchInput');
    const pins = document.getElementById('winPinned');
    const announcement = document.getElementById('winAnnouncement');
    const key = 'ttcDesktopHiddenApps';
    const order_key = 'ttcDesktopShortcutOrder';
    const position_key = 'ttcDesktopShortcutPositions';
    const pinned_ids = ['mail','stockmarket','settings'];
    const names = {floorplanner:'Floorplanner',bbcomputer:'Computer Decal Designer',bbfamtree:'Family Tree Generator',bbmural:'Mural Generator',bbbusinessman:'Business Manager',bbwhiteboard:'Whiteboard',bsecsign:'BS.EC Sign Generator',stockmarket:'Stock Market',mail:'Mail',settings:'Settings'};
    let apps = [], hidden = new Set(), order = [], positions = {}, dragging = null, opening = false;
    const cell_width = 104, cell_height = 99, padding = 12;
    const freeLayout = () => localStorage.getItem('placeAnywhere') === 'true';
    const readPositions = () => { try { const value = JSON.parse(localStorage.getItem(position_key)||'{}'); return value && typeof value==='object' && !Array.isArray(value)?value:{}; } catch { return {}; } };
    const read = name => { try { const value = JSON.parse(localStorage.getItem(name) || '[]'); return Array.isArray(value) ? value.filter(id=>typeof id==='string') : []; } catch { return []; } };
    const save = (name,value) => { try { localStorage.setItem(name,JSON.stringify(value)); } catch { announcement.textContent='Unable to save desktop preferences on this device.'; } };
    const appName = app => app.display_name || names[app.name] || app.long_name || app.name;
    const mobile = document.documentElement.classList.contains('mobile-home');
    function guide() { closeStart(); window.openGettingStarted?.(); }
    if (mobile) {
        document.getElementById('mobileGuideButton').addEventListener('click',guide);
        return;
    }
    function icon(app) {
        const holder=document.createElement('span'); holder.className='icon-img';
        const image=document.createElement('img'); image.alt=''; image.src=app.icon||'https://cdn.dummtoby.network/assets/100005.png';
        image.onerror=()=>{image.remove();holder.textContent=appName(app).slice(0,1);};
        holder.appendChild(image); return holder;
    }
    function launch(event,app) {
        if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        if(opening)return; opening=true; closeStart();
        const loading=document.getElementById('loadingScreen');
        loading.querySelector('.loading-text').textContent='Opening '+appName(app)+'...'; loading.classList.add('show');
        try{localStorage.setItem('techtobyLastOpenedApp',JSON.stringify({name:app.long_name||appName(app),path:app.path,icon:app.icon||'',openedAt:Date.now()}));}catch{}
        setTimeout(()=>location.href=app.path,180);
    }
    function link(app,class_name,with_label=true) {
        const a=document.createElement('a');a.className=class_name;a.href=app.path;a.dataset.appId=app.name;a.title=appName(app);a.setAttribute('aria-label',appName(app));a.appendChild(icon(app));
        if(with_label){const label=document.createElement('span');label.className='WinShortcutLabel';label.textContent=appName(app);a.appendChild(label);}
        a.addEventListener('click',event=>launch(event,app));return a;
    }
    function renderDesktop() {
        desktop.replaceChildren();
        const free = freeLayout(); desktop.classList.toggle('WinFreeLayout',free);
        const by_id=new Map(apps.map(app=>[app.name,app]));
        for(const id of [...new Set([...order,...apps.map(app=>app.name)])]){
            const app=by_id.get(id);if(!app||hidden.has(id))continue;
            const a=link(app,'WinShortcut');a.draggable=true;
            a.addEventListener('dragstart',event=>{dragging=id;event.dataTransfer.setData('text/plain',id);event.dataTransfer.effectAllowed='move';});
            a.addEventListener('dragend',()=>{dragging=null;});
            a.addEventListener('dragover',event=>{if(dragging){event.preventDefault();event.dataTransfer.dropEffect='move';}});
            a.addEventListener('drop',event=>{if(freeLayout())return;event.preventDefault();if(!dragging||dragging===id)return;const ids=[...desktop.querySelectorAll('[data-app-id]')].map(el=>el.dataset.appId).filter(item=>item!==dragging);ids.splice(ids.indexOf(id),0,dragging);order=ids;save(order_key,order);dragging=null;renderDesktop();});
            desktop.appendChild(a);
        }
        if(free) arrangeFree();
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
        if(preferred&&preferred_cell)place(preferred,clamp(preferred_cell));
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
        save(position_key,positions);dragging=null;
    });
    window.addEventListener('resize',()=>{if(freeLayout())arrangeFree();});
    function renderStart(focus_id=null) {
        const query=search.value.trim().toLowerCase();list.replaceChildren();
        const matches=apps.filter(app=>[appName(app),app.long_name,app.name].join(' ').toLowerCase().includes(query)).sort((a,b)=>appName(a).localeCompare(appName(b)));
        for(const app of matches){
            const row=document.createElement('div');row.className='WinAppRow';
            const a=link(app,'',true);a.lastChild.className='WinAppLabel';
            const toggle=document.createElement('button');toggle.type='button';toggle.dataset.shortcutId=app.name;const present=!hidden.has(app.name);
            toggle.textContent=present?'✓':'+';toggle.title=present?'Remove from desktop':'Add to desktop';toggle.setAttribute('aria-label',toggle.title+': '+appName(app));toggle.setAttribute('aria-pressed',String(present));
            toggle.addEventListener('click',()=>toggleShortcut(app,!present,true));
            row.append(a,toggle);list.appendChild(row);
            if(app.name===focus_id)toggle.focus({preventScroll:true});
        }
        if(!matches.length){const empty=document.createElement('p');empty.className='WinNoApps';empty.textContent='No apps found.';list.appendChild(empty);}
    }
    function toggleShortcut(app,visible,focus=false) {
        if(visible)hidden.delete(app.name);else hidden.add(app.name);
        save(key,[...hidden]);renderDesktop();renderStart(focus?app.name:null);announcement.textContent=appName(app)+(visible?' added to desktop.':' removed from desktop.');
    }
    function renderPins(){pins.replaceChildren();for(const id of pinned_ids){const app=apps.find(item=>item.name===id);if(app)pins.appendChild(link(app,'WinTaskbarApp',false));}}
    function closeStart(restore=false){menu.hidden=true;start_button.setAttribute('aria-expanded','false');if(restore)start_button.focus();}
    function openStart(){menu.hidden=false;start_button.setAttribute('aria-expanded','true');search.value='';renderStart();search.focus();}
    start_button.addEventListener('click',()=>menu.hidden?openStart():closeStart(true));
    search.addEventListener('input',()=>renderStart());
    search.addEventListener('keydown',event=>{if(event.key==='Enter'){const first=list.querySelector('a');if(first){event.preventDefault();first.click();}}});
    document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target)&&!start_button.contains(event.target))closeStart();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!menu.hidden){closeStart(true);event.preventDefault();}});
    document.getElementById('winRestoreApps').onclick=()=>{hidden.clear();order=[];positions={};save(key,[]);save(order_key,[]);save(position_key,{});renderDesktop();renderStart();announcement.textContent='All shortcuts restored.';};
    document.getElementById('winGuideButton').onclick=guide;document.getElementById('winStartGuide').onclick=guide;
    function updateClock(){const now=new Date();document.getElementById('winTime').textContent=now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});document.getElementById('winDate').textContent=now.toLocaleDateString();}
    updateClock();setInterval(updateClock,15000);
    window.addEventListener('storage',event=>{if(event.key===key||event.key===order_key||event.key===position_key||event.key==='placeAnywhere'){hidden=new Set(read(key));order=read(order_key);positions=readPositions();renderDesktop();renderStart();}});
    async function init(){try{const response=await fetch('manifest.json');if(!response.ok)throw Error('Apps unavailable');const data=await response.json();apps=data.apps||[];hidden=new Set(read(key));order=read(order_key);positions=readPositions();renderDesktop();renderStart();renderPins();}catch{desktop.textContent='Unable to load apps. Refresh to try again.';}}
    init();
})();