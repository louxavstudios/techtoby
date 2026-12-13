(()=>{
'use strict';
// Suppress browser pinch and control/command-wheel zoom, not ordinary scroll.
const cancel=event=>{if(event.cancelable)event.preventDefault();};
document.addEventListener('touchmove',event=>{if(event.touches.length>1)cancel(event);},{passive:false,capture:true});
for(const name of ['gesturestart','gesturechange','gestureend'])document.addEventListener(name,cancel,{passive:false,capture:true});
document.addEventListener('wheel',event=>{if(event.ctrlKey||event.metaKey)cancel(event);},{passive:false,capture:true});
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&['+','-','=','0','Add','Subtract'].includes(event.key))cancel(event);},true);
})();