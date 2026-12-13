'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Network-only navigation: no private mail, account or API data enters Cache Storage.
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||request.mode!=='navigate'||url.origin!==self.location.origin)return;
 const mail=url.pathname==='/mail'||url.pathname.startsWith('/mail/'),name=mail?'Techtoby Mail':'Techtoby OS',start=mail?'/mail/':'/';
 event.respondWith(fetch(request).catch(()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>'+name+' offline</title><style>html,body{overscroll-behavior:none}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e7e8eb;color:#20242c;font:16px system-ui}main{padding:24px;text-align:center}a{display:inline-block;background:#354b83;color:white;padding:12px 20px;border-radius:8px;text-decoration:none}</style><main><h1>'+name+'</h1><p>You are offline. Connect to the internet to continue.</p><a href="'+start+'">Try again</a></main></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});