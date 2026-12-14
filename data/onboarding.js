(()=>{
'use strict';
if(window.top!==window)return;
const get=id=>document.getElementById(id);
const mobile=document.documentElement.classList.contains('mobile-home'),device=mobile?'mobile':'desktop';
const completed_key='__ttcAccountOnboardingV3_'+device,legacy_key='ttcGuideDismissedV2_'+device;
const welcome=get('onboard-welcome'),stage=get('onboard-stage'),tour=get('onboard-tour'),coach=get('onboard-coach'),spot=get('onboard-spotlight');
let slides=[],slide_index=0,paused=false,step=null,timer=null,original_visible=null,practice_removed=false,waiting=false,last_content='',last_focus=null;
const safeRead=(storage,key)=>{try{return storage.getItem(key);}catch{return null;}};
function remember(){try{localStorage.setItem(completed_key,'true');}catch{}try{sessionStorage.setItem(completed_key,'true');}catch{}}
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function symbol(name){const n=node('span','material-symbols-outlined',name);n.setAttribute('aria-hidden','true');return n;}
function visible(el){if(!el||!el.isConnected||el.closest('[hidden]'))return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&el.ownerDocument.defaultView.getComputedStyle(el).visibility!=='hidden';}
function fitShot(){
 const shot=stage.querySelector('.OnboardShot');if(!shot)return;
 const data=slides[slide_index],w=stage.clientWidth-16,h=stage.clientHeight-16,ratio=data.width/data.height;
 const width=Math.min(w,h*ratio),height=width/ratio;
 shot.style.setProperty('--shot-width',width+'px');shot.style.setProperty('--shot-height',height+'px');
}
function recentsDemo(){
 const demo=node('div','OnboardRecentsDemo');demo.setAttribute('role','img');demo.setAttribute('aria-label','Illustrated recent apps screen with horizontally scrollable app previews');
 const head=node('div','DemoHead');head.append(node('span','','Recent apps'),node('span','','2 open'));demo.append(head);
 const cards=node('div','DemoCards');
 const settings=node('div','DemoCard'),settings_title=node('strong');settings_title.append(symbol('settings'),document.createTextNode('Settings'),symbol('close'));const image=node('img');image.src='data/guide/settings-mobile.webp';image.alt='';settings.append(settings_title,image);
 const mail=node('div','DemoCard'),mail_title=node('strong');mail_title.append(symbol('mail'),document.createTextNode('Mail'),symbol('close'));mail.append(mail_title);
 const inbox=node('div','', 'Inbox');inbox.style.cssText='padding:7px;font-size:11px;background:#e3e9f4';mail.append(inbox);
 for(let i=0;i<4;i++){const row=node('div');row.style.cssText='height:27px;margin:6px;border-bottom:1px solid #d9dde4;background:linear-gradient(#d9dde4,#d9dde4) 2px 4px/62% 4px no-repeat,linear-gradient(#e5e7eb,#e5e7eb) 2px 13px/88% 3px no-repeat';mail.append(row);}
 cards.append(settings,mail);demo.append(cards);
 const nav=node('div','DemoNav');nav.append(symbol('arrow_back_ios_new'),symbol('home'));const recent=symbol('select_window');recent.classList.add('DemoActive');nav.append(recent);demo.append(nav);return demo;
}
function renderSlide(){
 if(!slides.length)return;
 const data=slides[slide_index];stage.replaceChildren();
 get('onboard-slide-step').textContent='Welcome · '+(slide_index+1)+' of '+slides.length;
 get('onboard-title').textContent=data.title;get('onboard-desc').textContent=data.description;
 get('onboard-demo-label').textContent=data.demo?'Interface illustration':data.action||'Interface demonstration';
 if(data.demo==='recents')stage.append(recentsDemo());
 else if(data.image){
   const shot=node('div','OnboardShot'),image=node('img');image.src=data.image;image.alt=data.alt||data.title;
   shot.style.setProperty('--target-x',data.focus[0]+'%');shot.style.setProperty('--target-y',data.focus[1]+'%');
   shot.style.setProperty('--from-x',data.from[0]+'%');shot.style.setProperty('--from-y',data.from[1]+'%');shot.style.setProperty('--zoom',String(data.zoom||1.3));
   const cursor=node('div','OnboardCursor'+(mobile?' OnboardTap':''));
   if(!mobile){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 22 26');path.setAttribute('d','M2 1 L2 22 L7.5 16.5 L12 25 L16 23 L11.5 14.5 L20 14 Z');path.setAttribute('fill','#fff');path.setAttribute('stroke','#22252b');path.setAttribute('stroke-width','1.5');svg.append(path);cursor.append(svg);}
   cursor.setAttribute('aria-hidden','true');const click=node('div','OnboardClick');click.setAttribute('aria-hidden','true');shot.append(image,cursor,click);stage.append(shot);fitShot();
 }
 stage.classList.toggle('paused',paused);
 for(const [i,dot] of [...get('onboard-dots').children].entries())dot.setAttribute('aria-current',String(i===slide_index));
 get('onboard-prev').hidden=slide_index===0;get('onboard-next').textContent=slide_index===slides.length-1?'Start interactive tutorial':'Next';
}
function openWelcome(){
 if(!slides.length){waiting=true;return;}
 endTour(false);slide_index=0;paused=false;updatePause();last_focus=document.activeElement;
 if(!welcome.open)welcome.showModal();renderSlide();get('onboard-next').focus({preventScroll:true});
}
function updatePause(){get('onboard-pause').setAttribute('aria-pressed',String(paused));get('onboard-pause').replaceChildren(symbol(paused?'play_arrow':'pause'),node('span','',paused?'Resume motion':'Pause motion'));stage.classList.toggle('paused',paused);}
get('onboard-pause').onclick=()=>{paused=!paused;updatePause();};
get('onboard-prev').onclick=()=>{if(slide_index>0){slide_index--;renderSlide();}};
get('onboard-next').onclick=()=>{if(slide_index<slides.length-1){slide_index++;renderSlide();}else{welcome.close();startTour();}};
get('onboard-skip').onclick=()=>{remember();welcome.close();last_focus?.focus?.({preventScroll:true});};
welcome.addEventListener('cancel',event=>{event.preventDefault();remember();welcome.close();last_focus?.focus?.({preventScroll:true});});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(fitShot).observe(stage);else window.addEventListener('resize',fitShot);

const desktop_api=()=>window.TechtobyDesktopTutorial;
const windows=()=>window.TechtobyWindows?.list()||[];
const mobile_view=()=>document.documentElement.dataset.mobileView;
const appOpen=id=>windows().some(w=>w.id===id&&w.active&&!w.minimized);
const frameFor=id=>document.querySelector('[data-window-id="'+id+'"] iframe.WinFrame');
const appEl=(id,selector)=>{try{return frameFor(id)?.contentDocument?.querySelector(selector)||null;}catch{return null;}};
const startOpen=()=>visible(get('winStartMenu'));
const mailRow=()=>get('winAppList')?.querySelector('[data-app-id="mail"]');
const contextButton=label=>[...get('winContext').querySelectorAll('button')].find(b=>b.textContent.includes(label)&&visible(b));
const mobileIcon=id=>get('desktop').querySelector('[data-app-id="'+id+'"]');
const mobileNav=action=>document.querySelector('.MobileSystemNav [data-mobile-nav="'+action+'"]');
function setStep(next){step=next;last_content='';tick();}
function restorePractice(){
 if(original_visible===true&&desktop_api()?.ready()&&!desktop_api().shortcutVisible('mail'))desktop_api().restoreShortcut('mail');
 practice_removed=false;
}
function endTour(save=true){
 if(timer!==null){clearInterval(timer);timer=null;}
 restorePractice();step=null;tour.hidden=true;spot.hidden=true;last_content='';original_visible=null;
 if(save)remember();
}
function startTour(){
 endTour(false);
 original_visible=null;practice_removed=false;
 // On mobile the launcher is always the starting point. Do not close existing apps.
 if(mobile)window.TechtobyMobileApps?.home();
 else desktop_api()?.closeMenus();
 tour.hidden=false;step=mobile?'open-mail':'start';
 timer=setInterval(tick,140);tick();
}
get('onboard-exit').onclick=()=>endTour(true);
get('onboard-tour-skip').onclick=()=>{
 if(!step)return;
 if(['start','search','shortcut-menu','shortcut-action'].includes(step)){restorePractice();desktop_api()?.closeMenus();setStep('settings');}
 else if(['open-mail','recents','resume','home'].includes(step)){window.TechtobyMobileApps?.home();setStep('settings');}
 else if(step==='settings'){setStep('done');}
 else if(step==='account'||step==='auth'){endTour(true);}
 else endTour(true);
};
document.addEventListener('keydown',event=>{if(step&&event.key==='Escape'&&document.activeElement?.closest?.('[data-onboarding-ui]')){event.preventDefault();endTour(true);}});
function targetRect(target){
 if(!visible(target))return null;
 let r=target.getBoundingClientRect(),left=r.left,top=r.top,right=r.right,bottom=r.bottom;
 if(target.ownerDocument!==document){
   const frame=target.ownerDocument.defaultView.frameElement;
   if(!visible(frame))return null;
   const fr=frame.getBoundingClientRect();left+=fr.left;right+=fr.left;top+=fr.top;bottom+=fr.top;
   left=Math.max(left,fr.left);top=Math.max(top,fr.top);right=Math.min(right,fr.right);bottom=Math.min(bottom,fr.bottom);
 }
 left=Math.max(0,left);top=Math.max(0,top);right=Math.min(innerWidth,right);bottom=Math.min(innerHeight,bottom);
 return right>left&&bottom>top?{left,top,right,bottom}:null;
}
function position(target,no_dim=false){
 const r=targetRect(target),pad=5;
 spot.hidden=!r||no_dim;
 if(r&&!no_dim)Object.assign(spot.style,{left:Math.max(0,r.left-pad)+'px',top:Math.max(0,r.top-pad)+'px',width:Math.min(innerWidth,r.right+pad)-Math.max(0,r.left-pad)+'px',height:Math.min(innerHeight,r.bottom+pad)-Math.max(0,r.top-pad)+'px'});
 const w=coach.offsetWidth,h=coach.offsetHeight,edge=9;
 // Prefer a non-overlapping placement; the panel is never a full-screen input blocker.
 const candidates=r?[
   [r.right+14,r.top],[r.left-w-14,r.top],[r.left,r.bottom+14],[r.left,r.top-h-14],
   [innerWidth-w-edge,edge],[edge,edge],[innerWidth-w-edge,innerHeight-h-edge],[edge,innerHeight-h-edge]
 ]:[[innerWidth-w-edge,edge],[edge,edge]];
 let best=null,score=Infinity;
 for(const [cx,cy] of candidates){
   const x=Math.max(edge,Math.min(innerWidth-w-edge,cx)),y=Math.max(edge,Math.min(innerHeight-h-edge,cy));
   const overlap=r?Math.max(0,Math.min(x+w,r.right+8)-Math.max(x,r.left-8))*Math.max(0,Math.min(y+h,r.bottom+8)-Math.max(y,r.top-8)):0;
   if(overlap<score){best={x,y};score=overlap;}
 }
 if(best)Object.assign(coach.style,{left:best.x+'px',top:best.y+'px'});
}
function show(number,title,description,target,hint,skip='Skip step',no_dim=false){
 const total=mobile?6:5,key=[number,title,description,hint,skip].join('|');
 if(key!==last_content){last_content=key;get('onboard-tour-step').textContent='Tutorial · '+Math.min(number,total)+' of '+total;get('onboard-progress').style.width=Math.min(100,number/total*100)+'%';get('onboard-tour-title').textContent=title;get('onboard-tour-desc').textContent=description;get('onboard-tour-hint').textContent=hint;get('onboard-tour-skip').textContent=skip;}
 position(target,no_dim);
}
function tick(){
 if(!step||document.hidden)return;
 try{
   if(!mobile&&['start','search','shortcut-menu','shortcut-action'].includes(step)){
     const api=desktop_api();
     if(!api?.ready()){show(1,'Loading your desktop','The app list is loading. You can skip this exercise if it is unavailable.',get('winStartButton'),'Waiting for apps','Skip shortcut practice');return;}
     if(original_visible===null)original_visible=api.shortcutVisible('mail');
     if(practice_removed&&api.shortcutVisible('mail')){practice_removed=false;api.closeMenus();setStep('settings');return;}
     if(step==='start'){
       if(startOpen()){setStep('search');return;}
       show(1,'Open Start','Click the Techtoby icon in the bottom-left corner to open your app list.',get('winStartButton'),'Click the highlighted button','Skip shortcut practice');return;
     }
     if(!startOpen()){show(1,'Open Start again','Open Start to continue practicing desktop shortcuts.',get('winStartButton'),'Click the highlighted button','Skip shortcut practice');return;}
     if(step==='search'){
       if(get('winSearchInput').value.trim().toLowerCase().includes('mail')&&visible(mailRow())){setStep('shortcut-menu');return;}
       show(2,'Find Mail','Type Mail in the Start search box. You can find any installed app this way.',get('winSearchInput'),'Type Mail','Skip shortcut practice');return;
     }
     const present=api.shortcutVisible('mail');
     if(!present&&original_visible===true)practice_removed=true;
     if(!practice_removed&&original_visible===false&&present){api.closeMenus();setStep('settings');return;}
     const action=present?'Remove from desktop':'Add to desktop',action_button=contextButton(action);
     if(step==='shortcut-action'&&action_button===undefined){setStep('shortcut-menu');return;}
     if(!visible(mailRow())){show(2,'Find Mail again','Search for Mail to continue.',get('winSearchInput'),'Type Mail','Skip shortcut practice');return;}
     if(action_button){
       step='shortcut-action';
       show(3,present?'Remove the practice shortcut':'Add Mail to the desktop',present?'Choose Remove from desktop. The app stays installed; you will add the shortcut back in the next action.':'Choose Add to desktop. Your Mail shortcut will appear on the desktop.',action_button,'Click the highlighted menu item','Skip shortcut practice');return;
     }
     show(3,present?'Open the shortcut menu':'Bring the shortcut back',present?'Right-click Mail in the Start list, or focus it and press Shift+F10.':'Right-click Mail again (or press Shift+F10) and choose Add to desktop.',mailRow(),'Right-click or Shift+F10','Skip shortcut practice');return;
   }
   if(step==='open-mail'){
     if(appOpen('mail')){setStep('recents');return;}
     if(mobile_view()!=='home'){show(1,'Return to home','Tap Home so you can open Mail.',mobileNav('home'),'Tap Home','Skip app switching');return;}
     show(1,'Open Mail','Tap the Mail icon to open an app. You can explore the interface even before logging in.',mobileIcon('mail'),'Tap the highlighted app','Skip app switching');return;
   }
   if(step==='recents'){
     if(mobile_view()==='recents'&&windows().some(w=>w.id==='mail')){setStep('resume');return;}
     show(2,'Open Recent apps','Tap the Recent apps button in the bottom navigation. Your opened apps stay available as cards.',mobileNav('apps'),'Tap Recent apps','Skip app switching');return;
   }
   if(step==='resume'){
     if(appOpen('mail')){setStep('home');return;}
     if(mobile_view()!=='recents'){show(3,'Return to Recent apps','Tap Recent apps to find your open Mail window.',mobileNav('apps'),'Tap Recent apps','Skip app switching');return;}
     show(3,'Resume an app','Tap the Mail preview to return to the same window. Swipe horizontally when you have several open apps.',document.querySelector('[data-window-id="mail"] .MobileAppResume'),'Tap the Mail preview','Skip app switching');return;
   }
   if(step==='home'){
     if(mobile_view()==='home'){setStep('settings');return;}
     show(4,'Return home','Tap Home to return to the launcher. Mail remains open in Recent apps.',mobileNav('home'),'Tap Home','Skip app switching');return;
   }
   if(step==='settings'){
     if(appOpen('settings')){setStep('account');return;}
     if(mobile&&mobile_view()!=='home'){show(5,'Return to home','Tap Home, then open Settings.',mobileNav('home'),'Tap Home','Skip account walkthrough');return;}
     const target=mobile?mobileIcon('settings'):document.querySelector('#winPinned [data-app-id="settings"]');
     show(mobile?5:4,'Open Settings','Open Settings to find your account controls and preferences.',target,'Open the highlighted app','Skip account walkthrough');return;
   }
   if(step==='account'){
     if(!appOpen('settings')){setStep('settings');return;}
     const account=window.TechtobyAccount?.current(),guest=appEl('settings','#accountGuest'),signed=appEl('settings','#accountSignedInRow'),dialog=appEl('settings','#accountDialog'),account_tab=appEl('settings','[data-page="account"]');
     if(account&&visible(signed)){setStep('done');return;}
     if(dialog?.open){setStep('auth');return;}
     if(!visible(guest)){show(mobile?6:5,'Find your account','Choose Account in Settings, or wait for the account controls to load.',account_tab,'Open Account','Skip for now');return;}
     show(mobile?6:5,'Log in or sign up','Choose Log in if you have a Techtoby account, or Sign up to create one. Your data will synchronize when signed in.',guest,'Choose either account action','Skip for now');return;
   }
   if(step==='auth'){
     // Place guidance inside the actual account dialog, without covering form fields or reading credentials.
     const dialog=appEl('settings','#accountDialog'),header=dialog?.querySelector('.AccountDialogHeader');
     if(header&&!dialog.querySelector('[data-onboarding-account-help]')){
       const help=dialog.ownerDocument.createElement('p');
       help.dataset.onboardingAccountHelp='true';
       help.textContent='Getting Started: use your own username and Techtoby password to log in, or choose Sign up to create an account. You can also close this form and continue as a guest.';
       help.style.cssText='margin:8px 0 0;padding:8px 10px;border-radius:7px;background:#e8edf7;color:#354b83;font-size:12px;line-height:1.45;text-align:left';
       header.append(help);
       dialog.addEventListener('close',()=>help.remove(),{once:true});
     }
     // Record completion before sign-in can reload the shell.
     remember();endTour(false);return;
   }
   if(step==='done'){
     show(mobile?6:5,'You are ready to go',window.TechtobyAccount?.current()?'Your account is connected. You can manage it in Settings and return to Getting Started any time.':'You can connect an account later in Settings. Reopen Getting Started any time.',null,'Tutorial complete','Finish',true);
   }
 }catch(error){show(mobile?6:5,'Continue exploring','This control is not available right now. You can skip or exit and reopen Getting Started later.',null,'No changes are required','Finish',true);}
}
window.openGettingStarted=openWelcome;
(async()=>{
 try{
   const response=await fetch('data/guide.json?v=2');if(!response.ok)throw Error('Guide unavailable');
   const guide=await response.json();slides=guide[device]||[];if(!slides.length)return;
   for(let i=0;i<slides.length;i++){const dot=node('button');dot.type='button';dot.setAttribute('aria-label','Welcome slide '+(i+1));dot.onclick=()=>{slide_index=i;renderSlide();};get('onboard-dots').append(dot);}
   const manual=waiting||window.techtobyGuideRequested||location.hash==='#getting-started';
   if(location.hash==='#getting-started')history.replaceState(null,'',location.pathname+location.search);
   const first=!safeRead(localStorage,completed_key)&&!safeRead(sessionStorage,completed_key)&&!safeRead(localStorage,legacy_key)&&!safeRead(sessionStorage,legacy_key);
   if(manual)openWelcome();else if(first&&!location.search.includes('open=')&&location.hash!=='#opened-apps'&&(!mobile||mobile_view()==='home'))setTimeout(()=>{if(!welcome.open&&!step&&(!mobile||mobile_view()==='home'))openWelcome();},400);
 }catch(error){console.warn('Getting Started unavailable',error);}
})();
})();