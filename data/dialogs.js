/* Shared Techtoby browser dialog replacements. Confirm/prompt are asynchronous. */
(() => {
    'use strict';
    if(window.TechtobyDialogs)return;
    const queue=[];let active=null,dialog=null,heading,message,input,accept,cancel,drag=null,previous_focus=null;
    const css=`
html body > dialog.TtcDialog:not([open]){display:none!important}
html body > dialog.TtcDialog[open]{display:flex!important;position:fixed!important;inset:auto!important;box-sizing:border-box!important;margin:0!important;padding:0!important;width:min(420px,calc(100vw - 24px))!important;max-width:none!important;min-width:0!important;min-height:0!important;height:auto!important;max-height:calc(100dvh - 24px);flex-direction:column!important;overflow:hidden!important;background:#f8f9fb!important;color:#252b35!important;border:1px solid #aeb6c3!important;border-radius:10px!important;box-shadow:0 18px 65px #17203240!important;font:14px/1.45 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important;transform:none!important;opacity:1!important;z-index:2147483647!important}
.TtcDialog::backdrop{background:#20252d66;backdrop-filter:blur(2px)}
.TtcDialog .TtcDialogHeader{display:flex;align-items:center;gap:9px;background:#e9ecf1;border-bottom:1px solid #d6dbe2;padding:12px 16px;flex-shrink:0;user-select:none;touch-action:none;cursor:move}
.TtcDialog .TtcDialogHeader span{font-size:20px;color:#47648e}.TtcDialog .TtcDialogTitle{margin:0!important;font:600 14px/1.3 system-ui,sans-serif!important;color:#252b35!important}
.TtcDialog .TtcDialogBody{padding:17px 16px;min-height:0;overflow:auto;overscroll-behavior:contain}
.TtcDialog .TtcDialogMessage{margin:0!important;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 system-ui,sans-serif!important;color:#252b35!important}
.TtcDialog .TtcDialogInput{display:block;box-sizing:border-box;width:100%;margin:12px 0 0!important;padding:10px!important;min-height:40px;border:1px solid #b9c3d2!important;border-radius:6px!important;background:#fff!important;color:#252b35!important;font:16px system-ui,sans-serif!important}
.TtcDialog [hidden]{display:none!important}
.TtcDialog .TtcDialogActions{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:10px 16px 14px;flex-shrink:0;border-top:1px solid #e2e5eb}
.TtcDialog .TtcDialogButton{appearance:none;box-sizing:border-box;min-width:90px;min-height:38px;border:1px solid #c7cdd6!important;border-radius:6px!important;background:#fff!important;color:#28384a!important;font:500 14px system-ui,sans-serif!important;padding:8px 14px!important;cursor:pointer;white-space:nowrap}
.TtcDialog .TtcDialogButton:hover{background:#e9edf4!important}.TtcDialog .TtcDialogAccept{background:#365a91!important;color:#fff!important;border-color:#365a91!important}.TtcDialog .TtcDialogAccept:hover{background:#294879!important}
.TtcDialog :focus-visible{outline:2px solid #4269a4!important;outline-offset:2px}
@media(pointer:coarse){.TtcDialog .TtcDialogHeader{cursor:default;touch-action:auto}.TtcDialog .TtcDialogButton{min-height:44px;flex:1}.TtcDialog .TtcDialogActions{padding-bottom:14px}}
@media(prefers-reduced-motion:no-preference){.TtcDialog[open]{animation:ttc-dialog-enter .13s ease-out}@keyframes ttc-dialog-enter{from{opacity:.6}to{opacity:1}}}
`;
    function element(tag,class_name,text){const node=document.createElement(tag);node.className=class_name;if(text!==undefined)node.textContent=text;return node;}
    function viewport(){const v=window.visualViewport;return {x:v?.offsetLeft||0,y:v?.offsetTop||0,w:v?.width||window.innerWidth,h:v?.height||window.innerHeight};}
    function place(x=null,y=null){if(!dialog?.open)return;const v=viewport();dialog.style.maxHeight=Math.max(100,v.h-24)+'px';dialog.style.setProperty('width',Math.min(420,Math.max(100,v.w-24))+'px','important');const r=dialog.getBoundingClientRect(),min_x=v.x+12,min_y=v.y+12,max_x=Math.max(min_x,v.x+v.w-r.width-12),max_y=Math.max(min_y,v.y+v.h-r.height-12);dialog.style.setProperty('left',Math.max(min_x,Math.min(max_x,x??v.x+(v.w-r.width)/2))+'px','important');dialog.style.setProperty('top',Math.max(min_y,Math.min(max_y,y??v.y+(v.h-r.height)/2))+'px','important');}
    function finish(approved){if(!active)return;const task=active;const result=task.kind==='prompt'?(approved?input.value:null):task.kind==='confirm'?!!approved:undefined;active=null;drag=null;if(dialog.open)dialog.close();input.value='';message.textContent='';try{if(previous_focus?.isConnected)previous_focus.focus({preventScroll:true});}catch{}task.resolve(result);queueMicrotask(next);}
    function build(){
        if(dialog)return;
        const style=element('style','');style.textContent=css;document.head.append(style);
        dialog=element('dialog','TtcDialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','ttc-dialog-title');dialog.setAttribute('aria-describedby','ttc-dialog-message');
        const header=element('header','TtcDialogHeader'),symbol=element('span','material-symbols-outlined','info');symbol.setAttribute('aria-hidden','true');heading=element('h2','TtcDialogTitle','Techtoby Corp');heading.id='ttc-dialog-title';header.append(symbol,heading);
        const body=element('div','TtcDialogBody');message=element('p','TtcDialogMessage');message.id='ttc-dialog-message';input=element('input','TtcDialogInput');input.type='text';input.setAttribute('aria-label','Response');input.autocomplete='off';body.append(message,input);
        const footer=element('footer','TtcDialogActions');cancel=element('button','TtcDialogButton','Cancel');cancel.type='button';accept=element('button','TtcDialogButton TtcDialogAccept','OK');accept.type='button';footer.append(cancel,accept);dialog.append(header,body,footer);document.body.append(dialog);
        accept.addEventListener('click',()=>finish(true));cancel.addEventListener('click',()=>finish(false));
        dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
        dialog.addEventListener('close',()=>{if(active&&!dialog.open)finish(false);});
        // Do not allow application keyboard shortcuts to act on a dialog response.
        window.addEventListener('keydown',event=>{if(!active)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();finish(false);}else if(event.key==='Enter'&&active.kind==='prompt'&&event.target===input){event.preventDefault();event.stopImmediatePropagation();finish(true);}},true);
        dialog.addEventListener('keydown',event=>event.stopPropagation());dialog.addEventListener('keyup',event=>event.stopPropagation());
        header.addEventListener('pointerdown',event=>{if(!active||event.button!==0||event.pointerType==='touch')return;const r=dialog.getBoundingClientRect();drag={id:event.pointerId,x:event.clientX-r.left,y:event.clientY-r.top};header.setPointerCapture(event.pointerId);event.preventDefault();});
        header.addEventListener('pointermove',event=>{if(drag?.id===event.pointerId){active.moved=true;place(event.clientX-drag.x,event.clientY-drag.y);}});
        for(const type of ['pointerup','pointercancel','lostpointercapture'])header.addEventListener(type,()=>{drag=null;});
        const resize=()=>{if(active){const r=dialog.getBoundingClientRect();active.moved?place(r.left,r.top):place();}};
        window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);
    }
    function next(){
        if(active||!queue.length||!document.body)return;
        build();active=queue.shift();previous_focus=document.activeElement;
        heading.textContent=active.kind==='confirm'?'Confirm action':active.kind==='prompt'?'Enter information':'Techtoby Corp';
        dialog.querySelector('.TtcDialogHeader span').textContent=active.kind==='confirm'?'help':active.kind==='prompt'?'edit_note':'info';
        message.textContent=active.message;input.hidden=active.kind!=='prompt';input.value=active.default_value;cancel.hidden=active.kind==='alert';accept.textContent=active.kind==='confirm'?'Yes':'OK';cancel.textContent=active.kind==='confirm'?'No':'Cancel';
        dialog.showModal();place();const target=active.kind==='prompt'?input:active.kind==='confirm'?cancel:accept;target.focus({preventScroll:true});if(active.kind==='prompt')input.select();
    }
    function ask(kind,value='',default_value=''){return new Promise(resolve=>{queue.push({kind,message:String(value),default_value:String(default_value),resolve,moved:false});if(document.body)next();else document.addEventListener('DOMContentLoaded',next,{once:true});});}
    const api=Object.freeze({alert:value=>ask('alert',value),confirm:value=>ask('confirm',value),prompt:(value,default_value='')=>ask('prompt',value,default_value),get open(){return !!active;}});
    window.TechtobyDialogs=api;window.alert=api.alert;window.confirm=api.confirm;window.prompt=api.prompt;
})();
