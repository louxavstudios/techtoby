(()=>{
'use strict';
const html=document.documentElement;if(!html.classList.contains('mobile-home'))return;
const host=document.getElementById('winWindows'),nav=document.querySelector('.MobileSystemNav');
const records=new Map();let apps=[],active=null,last_active=null,view='home',before_recents='home',sequence=0,initial_handled=false;
const get=id=>document.getElementById(id),title=app=>app.display_name||app.long_name||app.name;
function icon(name){const n=document.createElement('span');n.className='material-symbols-outlined';n.setAttribute('aria-hidden','true');n.textContent=name;return n;}
function button(label,name,handler){const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',label);b.title=label;b.append(icon(name));b.addEventListener('click',handler);return b;}
function resize(){
 const w=Math.max(1,innerWidth),nav_top=nav.getBoundingClientRect().top;
 const h=Math.max(1,nav_top-(parseFloat(getComputedStyle(html).getPropertyValue('--mobile-app-top'))||0));
 const scale=Math.max(.05,Math.min(.79,420/w,(h-65-48-24)/h));
 for(const [key,value] of Object.entries({'--app-width':w+'px','--app-height':h+'px','--preview-scale':String(scale),'--preview-width':Math.floor(w*scale)+'px','--preview-height':Math.floor(h*scale)+'px'}))html.style.setProperty(key,value);
}
function render(){
 html.dataset.mobileView=view;
 get('mobile-recent-header').hidden=view!=='recents';get('mobile-recent-empty').hidden=view!=='recents'||records.size>0;
 get('mobile-recent-count').textContent=records.size+' open';get('mobile-close-all').hidden=!records.size;
 const badge=nav.querySelector('.MobileRecentBadge');badge.hidden=!records.size;badge.textContent=records.size;
 nav.querySelector('[data-mobile-nav=apps]').setAttribute('aria-pressed',String(view==='recents'));
 nav.querySelector('[data-mobile-nav=home]').setAttribute('aria-pressed',String(view==='home'));
 const has_settings=view==='app'&&active==='bbmural';nav.classList.toggle('has-settings',has_settings);nav.querySelector('[data-mobile-nav=settings]').hidden=!has_settings;
 for(const r of records.values()){
   r.element.hidden=view==='home'||(view==='app'&&r.id!==active);
   const interactive=view==='app'&&r.id===active;r.frame.inert=!interactive;r.frame.tabIndex=interactive?0:-1;r.header.hidden=interactive;r.resume.hidden=interactive;
 }
 resize();window.dispatchEvent(new Event('techtoby-windows-change'));
}
function focus(r){if(!r||!records.has(r.id))return;active=r.id;last_active=active;r.used=++sequence;view='app';render();}
function home(){active=null;view='home';render();}
function recent(){if(view==='recents'){back();return;}before_recents=view;view='recents';active=null;for(const r of records.values())r.element.style.order=String(-r.used);render();host.scrollLeft=0;}
function back(){if(view==='recents'&&before_recents==='app'&&records.has(last_active)){focus(records.get(last_active));return;}home();}
function close(id){const r=records.get(id);if(!r)return;records.delete(id);r.element.remove();if(active===id){active=null;view='home';}if(last_active===id)last_active=[...records.values()].sort((a,b)=>b.used-a.used)[0]?.id??null;render();}
function open(app){
 if(!app||app.mobile!==true)return null;
 const existing=records.get(app.name);if(existing){focus(existing);return existing;}
 const url=new URL(app.path,location.origin+'/');if(url.origin!==location.origin)return null;
 const element=document.createElement('article');element.className='MobileAppCard';element.dataset.windowId=app.name;element.setAttribute('aria-label',title(app));
 const header=document.createElement('header');header.className='MobileAppCardHeader';
 const image=document.createElement('img');image.src=app.icon||'';image.alt='';
 const name=document.createElement('strong');name.textContent=title(app);header.append(image,name,button('Close '+title(app),'close',()=>close(app.name)));
 const viewport=document.createElement('div');viewport.className='MobileAppViewport';
 const frame=document.createElement('iframe');frame.className='WinFrame';frame.title=title(app);viewport.append(frame);
 const resume=document.createElement('button');resume.type='button';resume.className='MobileAppResume';resume.setAttribute('aria-label','Resume '+title(app));resume.addEventListener('click',()=>focus(records.get(app.name)));
 element.append(header,viewport,resume);const r={id:app.name,app,element,frame,header,resume,used:++sequence};records.set(app.name,r);
 frame.addEventListener('load',()=>{
   if(!records.has(r.id))return;
   try{const current=new URL(frame.contentWindow.location.href);if(current.origin!==location.origin)return;
     if(current.pathname==='/'||current.pathname==='/index.html'){if(current.hash==='#opened-apps'){if(view!=='recents')recent();}else{home();if(current.hash==='#getting-started')window.openGettingStarted?.();}frame.src=url.href;}
     else if(current.pathname!==url.pathname&&current.pathname!==url.pathname+'index.html'&&openPath(current.href))frame.src=url.href;
   }catch{}
 });
 frame.src=url.href;host.append(element);focus(r);return r;
}
function openPath(path){let url;try{url=new URL(path,location.origin+'/');}catch{return false;}if(url.origin!==location.origin)return false;const app=apps.find(a=>{const t=new URL(a.path,location.origin+'/');return url.pathname===t.pathname||url.pathname===t.pathname+'index.html'||url.pathname+'/'===t.pathname;});return !!(app&&open(app));}
function setApps(catalog){
 apps=catalog.filter(a=>a.mobile===true);if(initial_handled)return;initial_handled=true;
 const params=new URLSearchParams(location.search),requested=params.get('open'),show_recent=location.hash==='#opened-apps';
 if(requested){const app=apps.find(a=>a.name===requested);if(app)open(app);params.delete('open');}
 if(show_recent&&view!=='recents')recent();
 if(requested||show_recent)history.replaceState(null,'',location.pathname+(params.toString()?'?'+params.toString():'')+(show_recent?'':location.hash));
}
window.TechtobyMobileApps={open,setApps,recent,home,back};window.TechtobyOpenAppPath=openPath;
window.TechtobyWindows={open,taskClick:open,closeApp:close,minimizeFrame:frame=>{if([...records.values()].some(r=>r.frame===frame))home();},focusFrame:frame=>{if(view==='app'){const r=[...records.values()].find(item=>item.frame===frame);if(r&&r.id!==active)focus(r);}},list:()=>[...records.values()].map(r=>({id:r.id,app:r.app,minimized:view!=='app'||active!==r.id,active:view==='app'&&active===r.id}))};
nav.addEventListener('click',event=>{const action=event.target.closest('[data-mobile-nav]')?.dataset.mobileNav;if(action==='home')home();else if(action==='back')back();else if(action==='apps')recent();else if(action==='settings'){try{records.get(active)?.frame.contentDocument.querySelector('[data-mobile-nav=settings]')?.click();}catch{}}});
get('mobile-recent-home').onclick=home;get('mobile-close-all').onclick=async()=>{if(!records.size||!await confirm('Close all open apps? Unsaved changes may be lost.'))return;for(const id of [...records.keys()])close(id);};
window.addEventListener('resize',resize);window.addEventListener('hashchange',()=>{if(location.hash==='#opened-apps'){if(view!=='recents')recent();history.replaceState(null,'',location.pathname+location.search);}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&view==='recents')back();});render();if(window.TechtobyMobileCatalog)setApps(window.TechtobyMobileCatalog);
})();