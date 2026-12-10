(() => {
'use strict';
const $=id=>document.getElementById(id);
const api=(action,options={},binary=false)=>window.TechtobyAccount.adminRequest(action,options,binary);
const post=(action,data)=>api(action,{method:'POST',body:JSON.stringify(data)});
const query=(action,values)=>action+'?'+new URLSearchParams(values);
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function btn(label,action,cls=''){const el=node('button',label,'Btn '+cls);el.type='button';el.onclick=action;return el;}
function status(tab,message,error=false){const el=$(tab+'-status');el.textContent=message;el.classList.toggle('Error',error);}
function cell(row,value){const el=node('td');if(value instanceof Node)el.append(value);else el.textContent=value==null?'—':String(value);row.append(el);return el;}
let tab='users',busy=false,users_offset=0,users_next=null,r2_prefix='',r2_next=null,db_offset=0,db_next=null,db_columns=[],db_writable=false;
let editor_action=null,preview_url=null;
async function run(name,work){if(busy)return;busy=true;status(name,'Loading…');try{await work();}catch(error){status(name,error.message,true);}finally{busy=false;}}
async function loadUsers(offset=0){await run('users',async()=>{const result=await api(query('users',{q:$('user-query').value,offset}));users_offset=offset;users_next=result.next;$('user-rows').replaceChildren();for(const user of result.users){const row=node('tr');cell(row,'@'+user.username);cell(row,user.id);cell(row,node('span',user.owner?'Owner':user.admin?'Administrator':user.banned_at?'Banned':'Active','Tag '+(user.banned_at?'Banned':'')));const actions=node('div',undefined,'Actions');if(!user.admin){actions.append(btn('Reset password',()=>resetPassword(user)),btn(user.banned_at?'Unban':'Ban',()=>moderate(user,user.banned_at?'unban':'ban'),'Danger'),btn('Revoke sessions',()=>moderate(user,'revoke-sessions')));}else if(user.owner)actions.append(node('span','Protected owner','Muted'));else actions.append(node('span','Administrator','Muted'));if(result.canManageRoles&&!user.owner){const role=btn(user.admin?'Revoke admin':'Grant admin',()=>changeRole(user),user.admin?'Danger':'RoleBtn');role.disabled=!!user.banned_at&&!user.admin;actions.append(role);}cell(row,actions);$('user-rows').append(row);} $('users-prev').disabled=offset===0;$('users-next').disabled=users_next==null;status('users',result.users.length+' users shown');});}
function edit(title,help,fields,action){$('editor-title').textContent=title;$('editor-help').textContent=help;$('editor-fields').replaceChildren();$('editor-status').textContent='';editor_action=action;for(const field of fields){const label=node('label',field.label),input=node(field.multiline?'textarea':'input');input.name=field.name;if(!field.multiline)input.type=field.type||'text';if(field.type==='password'){input.minLength=8;input.maxLength=128;input.autocomplete='new-password';}input.required=!!field.required;input.placeholder=field.placeholder||'';input.value=field.value??'';if(field.maxlength)input.maxLength=field.maxlength;label.append(input);$('editor-fields').append(label);}$('editor').showModal();}
$('editor-form').onsubmit=async event=>{event.preventDefault();if(!editor_action||$('editor-submit').disabled)return;const data=Object.fromEntries(new FormData(event.currentTarget));$('editor-submit').disabled=$('editor-cancel').disabled=true;$('editor-status').textContent='Saving…';try{await editor_action(data);$('editor').close();}catch(error){$('editor-status').textContent=error.message;}finally{$('editor-submit').disabled=$('editor-cancel').disabled=false;}};
$('editor-cancel').onclick=()=>$('editor').close();$('editor').addEventListener('cancel',e=>{if($('editor-submit').disabled)e.preventDefault();});$('editor').addEventListener('close',()=>{$('editor-fields').replaceChildren();editor_action=null;});
function resetPassword(user){edit('Reset password for @'+user.username,'The new Techtoby password replaces the old one. All existing sessions will be revoked.',[{name:'password',label:'New password',type:'password',required:true}],async data=>{if(!await confirm('Reset this user’s password and revoke all sessions?'))throw Error('Cancelled');await post('users',{id:user.id,action:'reset-password',password:data.password});await loadUsers(users_offset);});}
async function changeRole(user){if(busy)return;const action=user.admin?'revoke-admin':'grant-admin';const message=user.admin?'Revoke administrator access for @'+user.username+'?':'Grant @'+user.username+' access to user moderation, business designations, R2, Assets and DB? Only grant access to trusted users.';if(!await confirm(message))return;try{await post('users',{id:user.id,action});await loadUsers(users_offset);status('users',user.admin?'Administrator access revoked.':'Administrator access granted. The user may need to refresh their desktop.');}catch(error){status('users',error.message,true);}}
async function moderate(user,action){if(!await confirm(action.replaceAll('-',' ')+' for @'+user.username+'?'))return;try{await post('users',{id:user.id,action});await loadUsers(users_offset);}catch(error){status('users',error.message,true);}}
$('user-search').onsubmit=e=>{e.preventDefault();loadUsers();};$('users-prev').onclick=()=>loadUsers(Math.max(0,users_offset-50));$('users-next').onclick=()=>{if(users_next!=null)loadUsers(users_next);};
function fileSize(bytes){return bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(1)+' KB':(bytes/1048576).toFixed(1)+' MB';}
async function loadR2(prefix=r2_prefix,append=false){await run('r2',async()=>{const params={prefix};if(append&&r2_next)params.cursor=r2_next;const result=await api(query('r2',params));r2_prefix=result.prefix;r2_next=result.next;$('r2-path').textContent='/'+r2_prefix;$('r2-up').disabled=!r2_prefix;if(!append)$('r2-rows').replaceChildren();for(const folder of result.folders){const row=node('tr');cell(row,btn(folder.slice(r2_prefix.length),()=>loadR2(folder)));cell(row,'Folder');cell(row,btn('Delete',()=>deleteR2(folder,true),'Danger'));$('r2-rows').append(row);}for(const file of result.objects){const row=node('tr');cell(row,file.key.slice(r2_prefix.length));cell(row,fileSize(file.size));const actions=node('div',undefined,'Actions');actions.append(btn('View / download',()=>viewFile(file)),btn('Delete',()=>deleteR2(file.key,false),'Danger'));cell(row,actions);$('r2-rows').append(row);}$('r2-more').hidden=!r2_next;status('r2',$('r2-rows').children.length+' items shown');});}
async function deleteR2(key,folder){if(!await confirm('Permanently delete '+key+'? Linked assets may stop working.'))return;try{await api(query(folder?'r2-folder':'r2-file',{key}),{method:'DELETE'});await loadR2();}catch(error){status('r2',error.message,true);}}
$('r2-up').onclick=()=>loadR2(r2_prefix.split('/').filter(Boolean).slice(0,-1).join('/')+(r2_prefix.split('/').filter(Boolean).length>1?'/':''));$('r2-refresh').onclick=()=>loadR2();$('r2-more').onclick=()=>loadR2(r2_prefix,true);
$('r2-create').onclick=()=>edit('Create folder','Enter a single folder name.',[{name:'name',label:'Folder name',required:true}],async data=>{const name=data.name.trim();if(!name||/[\\/]/.test(name)||name==='.'||name==='..')throw Error('Invalid folder name');await post(query('r2-folder',{key:r2_prefix+name+'/'}),{});await loadR2();});
$('r2-upload').onclick=()=>$('r2-file').click();$('r2-file').onchange=async event=>{const files=[...event.target.files];event.target.value='';if(!files.length||busy)return;const prefix=r2_prefix;if(!await confirm('Upload '+files.length+' file(s) to /'+prefix+'? Files may be publicly accessible through the CDN.'))return;await run('r2',async()=>{const errors=[];for(const file of files){status('r2','Uploading '+file.name+'…');try{if(file.size>10*1024*1024)throw Error('File exceeds 10 MB');await api(query('r2-file',{key:prefix+file.name}),{method:'PUT',body:file,headers:{'Content-Type':file.type||'application/octet-stream'}});}catch(error){errors.push(file.name+': '+error.message);}}if(errors.length)throw Error(errors.join(' · '));});const message=$('r2-status').textContent,error=$('r2-status').classList.contains('Error');await loadR2(prefix);if(error)status('r2',message,true);};
async function viewFile(file,asset_id=null){if(busy)return;const scope=asset_id===null?'r2':'assets';await run(scope,async()=>{if(file.size>30*1024*1024)throw Error('Files above 30 MB cannot be previewed or downloaded in this browser.');const blob=await api(asset_id===null?query('r2-file',{key:file.key}):query('asset-file',{id:asset_id}),{},true);const ext=file.key.split('.').pop().toLowerCase(),image_type={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext];if(preview_url)URL.revokeObjectURL(preview_url);preview_url=URL.createObjectURL(image_type?new Blob([blob],{type:image_type}):blob);$('preview-title').textContent=file.key;$('preview-download').href=preview_url;$('preview-download').download=file.key.split('/').pop();$('preview-image').hidden=!image_type;$('preview-image').src=image_type?preview_url:'';$('preview-text').hidden=!['txt','json','csv','log','md','xml','html','js','css'].includes(ext)||blob.size>512000;$('preview-text').textContent=$('preview-text').hidden?'':await blob.text();$('preview').showModal();status(scope,'File loaded');});}
$('preview-close').onclick=()=>$('preview').close();$('preview').addEventListener('close',()=>{if(preview_url)URL.revokeObjectURL(preview_url);preview_url=null;$('preview-image').removeAttribute('src');$('preview-text').textContent='';});
async function loadTables(){await run('db',async()=>{const result=await api('tables');const previous=$('db-table').value;$('db-table').replaceChildren(...result.tables.map(table=>{const opt=node('option',table.name);opt.value=table.name;return opt;}));if(result.tables.some(t=>t.name===previous))$('db-table').value=previous;});await loadRows();}
function dbCell(table,column,value){
    const full=value===null?'NULL':value===undefined?'—':typeof value==='object'?JSON.stringify(value):String(value);
    const single_line=full.replace(/\s+/g,' ').trim();
    const chars=Array.from(single_line);
    const preview=chars.length>60?chars.slice(0,60).join('')+'…':single_line||'(empty)';
    const button=btn(preview,()=>{
        $('db-value-title').textContent=column;
        $('db-value-meta').textContent=table+' · '+(value===null?'NULL':typeof value)+' · '+Array.from(full).length+' characters';
        $('db-value-content').textContent=full;
        $('db-value-status').textContent='';
        $('db-value-dialog').showModal();
    },'');
    button.className='DbCell';
    button.setAttribute('aria-label','View full content of '+column);
    return button;
}
$('db-value-close').onclick=()=>$('db-value-dialog').close();
$('db-value-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('db-value-content').textContent);$('db-value-status').textContent='Copied';}catch{$('db-value-status').textContent='Could not copy. Select the text to copy it manually.';}};
$('db-value-dialog').addEventListener('close',()=>{$('db-value-content').textContent='';$('db-value-status').textContent='';});
async function loadRows(offset=0){const table=$('db-table').value;if(!table)return;await run('db',async()=>{const result=await api(query('rows',{table,offset}));db_columns=result.columns;db_writable=result.writable;db_offset=offset;db_next=result.next;$('db-add').disabled=!db_writable;const headings=node('tr');for(const c of db_columns)headings.append(node('th',c.name));$('db-head').replaceChildren(headings);$('db-rows').replaceChildren();for(const item of result.rows){const row=node('tr');for(const col of db_columns){const value=item[col.name];cell(row,dbCell(table,col.name,value));} $('db-rows').append(row);}$('db-prev').disabled=offset===0;$('db-next').disabled=db_next==null;status('db',result.rows.length+' rows shown'+(db_writable?'':' · Read only'));});}
$('db-table').onchange=()=>loadRows();$('db-refresh').onclick=()=>loadTables();$('db-prev').onclick=()=>loadRows(Math.max(0,db_offset-50));$('db-next').onclick=()=>{if(db_next!=null)loadRows(db_next);};$('db-add').onclick=()=>{if(!db_writable)return;const table=$('db-table').value;edit('Add data to '+table,'Enter a JSON object using the column names shown below. Omit fields with database defaults. Strings must be quoted.',[{name:'record',label:db_columns.map(c=>c.name+' ('+c.type+')').join(', '),multiline:true,required:true,placeholder:'{"column": "value"}'}],async data=>{let record;try{record=JSON.parse(data.record);}catch{throw Error('Invalid JSON');}if(!record||Array.isArray(record)||typeof record!=='object')throw Error('Expected a JSON object');if(!await confirm('Insert this record into '+table+'?'))throw Error('Cancelled');await post(query('rows',{table}),record);await loadRows();});};
let asset_offset=0,asset_next=null;
function assetUrl(value){try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='cdn.dummtoby.network'&&url.pathname.startsWith('/assets/')?url:null;}catch{return null;}}
async function loadAssets(offset=0){await run('assets',async()=>{
    const result=await api(query('assets',{q:$('asset-query').value,offset}));asset_offset=offset;asset_next=result.next;$('asset-rows').replaceChildren();
    for(const asset of result.assets){
        const row=node('tr');cell(row,asset.id);
        const url=assetUrl(asset.url),name=asset.name||url?.pathname.split('/').pop()||'Asset '+asset.id;
        const identity=node('div',undefined,'AssetIdentity'),detail=node('div',undefined,'AssetDetail');
        if(url&&/\.(png|jpe?g|webp|gif|avif)$/i.test(url.pathname)){const img=node('img',undefined,'AssetThumb');img.src=url.href;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';identity.append(img);}
        else{const icon=node('span','description','material-symbols-outlined');identity.append(icon);}
        detail.append(node('strong',name),node('span',asset.url));detail.title=asset.url;identity.append(detail);cell(row,identity);
        cell(row,asset.created?new Date(asset.created).toLocaleDateString():'—');
        const actions=node('div',undefined,'Actions');
        const view=btn('View',()=>viewFile({key:url?.pathname.split('/').pop()||name,size:0},asset.id));view.disabled=!asset.managed;actions.append(view);
        actions.append(btn('Edit',()=>editAsset(asset)),btn('Copy URL',async()=>{try{await navigator.clipboard.writeText(asset.url);status('assets','URL copied');}catch{status('assets','Clipboard unavailable. '+asset.url,true);}}));
        const remove=btn('Delete',()=>deleteAsset(asset),'Danger');remove.disabled=!asset.managed;actions.append(remove);cell(row,actions);$('asset-rows').append(row);
    }
    $('asset-prev').disabled=offset===0;$('asset-next').disabled=asset_next==null;status('assets',result.assets.length+' assets shown');
});}
function editAsset(asset){edit('Edit asset #'+asset.id,'The ID, URL and upload date are preserved to keep existing links working.',[{name:'name',label:'Name',value:asset.name||'',maxlength:200},{name:'description',label:'Description',value:asset.description||'',multiline:true,maxlength:2000}],async data=>{await api(query('assets',{id:asset.id}),{method:'PATCH',body:JSON.stringify(data)});await loadAssets(asset_offset);});}
async function deleteAsset(asset){if(busy||!await confirm('Permanently delete asset #'+asset.id+' from R2 and D1? Existing website links may break.'))return;try{await api(query('assets',{id:asset.id}),{method:'DELETE'});await loadAssets(asset_offset);}catch(error){status('assets',error.message,true);}}
$('asset-search').onsubmit=e=>{e.preventDefault();loadAssets();};$('asset-refresh').onclick=()=>loadAssets(asset_offset);$('asset-prev').onclick=()=>loadAssets(Math.max(0,asset_offset-50));$('asset-next').onclick=()=>{if(asset_next!=null)loadAssets(asset_next);};
$('asset-upload').onclick=()=>$('asset-files').click();
$('asset-files').onchange=async event=>{const files=[...event.target.files];event.target.value='';if(!files.length||busy||!await confirm('Upload '+files.length+' file(s) to the public asset CDN?'))return;
    await run('assets',async()=>{const errors=[];for(const file of files){try{if(file.size>10*1024*1024)throw Error('File exceeds 10 MB');const extension=/\.([a-z0-9]{1,16})$/i.exec(file.name)?.[1].toLowerCase()||'bin';status('assets','Uploading '+file.name+'…');await api(query('assets',{extension,name:file.name}),{method:'POST',body:file,headers:{'Content-Type':file.type||'application/octet-stream'}});}catch(error){errors.push(file.name+': '+error.message);}}if(errors.length)throw Error(errors.join(' · '));status('assets','Upload complete');});
    const message=$('assets-status').textContent,error=$('assets-status').classList.contains('Error');$('asset-query').value='';await loadAssets();if(error)status('assets',message,true);
};
async function showBusinesses(params){
    const result=await api(query('businesses',params));
    $('business-rows').replaceChildren();
    const owner_panel=$('business-owner-panel');
    owner_panel.hidden=params.scope!=='shared';
    $('business-owner').value=result.owner?.username||'';
    $('business-owner-status').textContent=result.owner?'Verified owner: @'+result.owner.username:'No verified owner linked';
    $('business-owner-save').onclick=async()=>{
        if(busy)return;
        const owner=$('business-owner').value.trim();
        if(!owner||!await confirm('Link this shared profile to '+owner+' as its verified business owner?'))return;
        await run('businesses',async()=>{await post(query('businesses',params),{owner});await showBusinesses(params);});
    };
    for(const business of result.businesses){
        const row=node('tr');
        cell(row,business.name);cell(row,business.id);cell(row,business.type||'—');
        cell(row,node('span',business.nonprofit?'Non-profit organization':'Standard business','Tag '+(business.nonprofit?'NonprofitTag':'')));
        cell(row,btn(business.nonprofit?'Remove non-profit status':'Set as non-profit',()=>changeBusinessDesignation(params,business),business.nonprofit?'Danger':'RoleBtn'));
        $('business-rows').append(row);
    }
    status('businesses',result.profile+' · '+result.businesses.length+' saved businesses');
}
async function loadBusinesses(){
    if(busy)return;
    $('business-owner-panel').hidden=true;
    const key=$('business-key').value.trim();
    $('business-rows').replaceChildren();
    if(!key){status('businesses','Enter an account username / ID or shared profile code.');return;}
    const params={scope:$('business-scope').value,key};
    await run('businesses',()=>showBusinesses(params));
}
async function changeBusinessDesignation(params,business){
    if(busy)return;
    const nonprofit=!business.nonprofit;
    if(!await confirm((nonprofit?'Designate ':'Remove the non-profit designation from ')+business.name+(nonprofit?' as a non-profit organization?':'?')))return;
    await run('businesses',async()=>{
        await api(query('businesses',params),{method:'PATCH',body:JSON.stringify({id:business.id,nonprofit})});
        await showBusinesses(params);
    });
}
$('business-search').onsubmit=event=>{event.preventDefault();if(!busy)loadBusinesses();};
$('business-scope').onchange=()=>{
    $('business-key').placeholder=$('business-scope').value==='account'?'Account username or ID':'Shared profile code';
    $('business-owner-panel').hidden=true;$('business-key').value='';$('business-rows').replaceChildren();status('businesses','Enter a profile to view its businesses.');
};
async function switchTab(name){if(busy)return;tab=name;for(const id of ['users','businesses','r2','assets','db']){$(id).hidden=id!==name;$(id+'-tab').setAttribute('aria-selected',String(id===name));}if(name==='users')await loadUsers();else if(name==='businesses')await loadBusinesses();else if(name==='r2')await loadR2();else if(name==='assets')await loadAssets();else await loadTables();}
for(const name of ['users','businesses','r2','assets','db'])$(name+'-tab').onclick=()=>switchTab(name);
(async()=>{try{const result=await api('status');if(!result.admin)throw Error('Administrator access required');$('identity').textContent='@'+window.TechtobyAccount.current().username;$('gate').hidden=true;$('admin-app').hidden=false;await switchTab('users');}catch(error){$('identity').textContent='Restricted';$('gate-status').textContent=error.message||'Administrator access required';}})();
})();
