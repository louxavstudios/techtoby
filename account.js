/* Shared account storage for every Techtoby page. Existing apps use localStorage as a cache. */
(() => {
    const API = 'https://api.louxav.com/accounts/';
    const KEY = '__ttcAccount';
    const nativeSet = Storage.prototype.setItem;
    const nativeRemove = Storage.prototype.removeItem;
    let timer, running = null, signing_out = false, pending_reload = false;
    let status = 'Guest — data is saved on this device';
    const state = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
    const persist = value => nativeSet.call(localStorage, KEY, JSON.stringify({
        token:value.token, account:value.account, base:value.base || {}, revision:value.revision,
        activation:value.activation ?? (state()?.token===value.token?state()?.activation:null) ?? null
    }));
    const vault_key='__ttcAccountSessions';
    const page_token=state()?.token||null,page_activation=state()?.activation||null;
    let switching=false;
    function pageIsCurrent(){const active=state();return (active?.token||null)===page_token&&(active?.activation||null)===page_activation;}
    function savedAccounts(){
        try{const items=JSON.parse(localStorage.getItem(vault_key)||'[]');return Array.isArray(items)?items.filter(x=>x?.account?.id&&typeof x.token==='string'):[];}catch{return [];}
    }
    function saveAccounts(items){nativeSet.call(localStorage,vault_key,JSON.stringify(items.map(x=>({token:x.token,account:x.account}))));}
    function rememberAccount(value){if(!value?.token||!value.account?.id)return;saveAccounts([...savedAccounts().filter(x=>String(x.account.id)!==String(value.account.id)),{token:value.token,account:value.account}]);}
    function forgetAccount(id){saveAccounts(savedAccounts().filter(x=>String(x.account.id)!==String(id)));}
    function accountChoices(){const current=state();return [...savedAccounts().filter(x=>String(x.account.id)!==String(current?.account?.id)),...(current?.token?[current]:[])].map(x=>x.account);}
    function reloadAccountPage(){try{if(window.parent!==window&&window.frameElement?.classList.contains('WinFrame')){window.parent.location.reload();return;}}catch{}location.reload();}
    function migrateLegacyProfiles() {
        const legacyKeys = Object.keys(localStorage).filter(key => key === 'ttcProfiles' || key === 'ttcActiveProfile' || key.startsWith('ttcData_'));
        if (!legacyKeys.length) return;
        const archived = Object.create(null);
        for (const key of legacyKeys) archived[key] = localStorage.getItem(key);
        const archiveKey = 'ttcLegacyProfiles';
        let archives;
        try { archives = JSON.parse(localStorage.getItem(archiveKey) || '[]'); } catch { archives = []; }
        if (!Array.isArray(archives)) archives = [archives];
        nativeSet.call(localStorage, archiveKey, JSON.stringify([...archives, archived]));
        let activeData;
        try { activeData = JSON.parse(archived['ttcData_' + archived.ttcActiveProfile] || '{}'); } catch { activeData = {}; }
        for (const [key, value] of Object.entries(activeData)) {
            if (!key.startsWith('__ttcAccount') && !legacyKeys.includes(key) && localStorage.getItem(key) === null && typeof value === 'string') nativeSet.call(localStorage, key, value);
        }
        if (!localStorage.getItem('bbAccountData')) nativeSet.call(localStorage, 'bbAccountData', JSON.stringify(activeData));
        for (const key of legacyKeys) nativeRemove.call(localStorage, key);
    }
    migrateLegacyProfiles();
    function snapshot() {
        const data = Object.create(null);
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key.startsWith('__ttcAccount')) data[key] = localStorage.getItem(key);
        }
        return data;
    }
    const same = (a, b) => {
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        return [...keys].every(key => a[key] === b[key]);
    };
    function apply(data) {
        const before = snapshot();
        for (const key of Object.keys(before)) if (!Object.hasOwn(data,key)) nativeRemove.call(localStorage,key);
        for (const [key, value] of Object.entries(data)) if (!key.startsWith('__ttcAccount') && typeof value === 'string' && before[key] !== value) nativeSet.call(localStorage,key,value);
        migrateLegacyProfiles();
    }
    function notify(message) {
        status = message;
        document.querySelectorAll('[data-account-status]').forEach(el => el.textContent = message);
    }
    async function request(action, options = {}, token = state()?.token) {
        let response;
        try {
            response = await fetch(API + action, { ...options, headers: { ...(typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...options.headers }, signal: options.signal || AbortSignal.timeout(15000) });
        } catch { throw new Error('Cannot reach the account API. Check your connection and that this site origin is allowed by the API.'); }
        const result = await response.json().catch(() => ({ error: 'The account API returned an invalid response' }));
        if (!response.ok) throw Object.assign(new Error(result.error || 'Account request failed'), { status: response.status });
        return result;
    }
    const locked = work => navigator.locks ? navigator.locks.request('techtoby-account-storage', work) : work();
    const validData = data => data && typeof data==='object' && !Array.isArray(data) && Object.entries(data).every(([k,v])=>!k.startsWith('__ttcAccount')&&typeof v==='string');
    function recoveryKey(id){return '__ttcAccountRecovery_'+String(id);}
    function recoveryRecords(id){
        try{const records=JSON.parse(localStorage.getItem(recoveryKey(id))||'[]');return Array.isArray(records)?records:[];}catch{return [];}
    }
    function preserveRecovery(id,record){
        const records=recoveryRecords(id);
        if(record.kind==='conflict' && records.some(r=>r.kind==='conflict'&&same(r.values,record.values)))return;
        // Do not overwrite a conflicting cloud copy or clear unsaved data unless the backup succeeds.
        nativeSet.call(localStorage,recoveryKey(id),JSON.stringify([...records,{...record,created:Date.now()}]));
    }
    function mergeData(base,local,remote){
        const merged=Object.create(null), conflicts=Object.create(null);
        for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
            const b=base[key],l=local[key],r=remote[key];
            const local_changed=l!==b,remote_changed=r!==b;
            const value=local_changed?l:r;
            if(value!==undefined)merged[key]=value;
            if(local_changed&&remote_changed&&l!==r&&r!==undefined)conflicts[key]=r;
        }
        return {merged,conflicts};
    }
    function editingNow(){
        if (/\/mail\/(?:index\.html)?$/.test(location.pathname))return false;
        return !!(document.activeElement?.matches?.('input:not([type=button]):not([type=submit]),textarea,select,[contenteditable="true"]') ||
            document.querySelector('.ModalOverlay.active,.ModalOverlay.open,.Modal.open,[role="dialog"][aria-modal="true"]:not([hidden])'));
    }
    const shell_keys = new Set(['ttcDesktopHiddenApps','ttcDesktopShortcutOrder','ttcDesktopShortcutPositions','placeAnywhere','ttcWallpaper','techtobyLastOpenedApp','ttcGuideDismissedV2_desktop','ttcGuideDismissedV2_mobile']);
    function reloadWhenIdle(){
        if(!pending_reload||signing_out||switching||!pageIsCurrent()||editingNow()||document.hidden)return;
        pending_reload=false;
        if(document.documentElement.classList.contains('desktop-home')) { window.dispatchEvent(new Event('techtoby-shell-refresh')); return; }
        if(!/\/mail\/(?:index\.html)?$/.test(location.pathname))location.reload();
    }
    function schedule(){
        if(!state()?.token||signing_out||switching||!pageIsCurrent())return;
        clearTimeout(timer);
        timer=setTimeout(()=>sync().catch(()=>{}),1200);
    }
    async function reconcile(current,discard=false){
        for(let attempt=0;attempt<5;attempt++){
            const remote=await request('me',{},current.token);
            if(state()?.token!==current.token)return;
            if(!validData(remote.data)||typeof remote.revision!=='string')throw new Error('Invalid cloud data response');
            const latest=state();
            const local=snapshot();
            // For explicit cloud reload only, discard the old cache. Edits made during a request are retained below.
            const {merged,conflicts}=discard?{merged:remote.data,conflicts:{}}:mergeData(latest.base||{},local,remote.data);
            if(!discard&&Object.keys(conflicts).length)preserveRecovery(current.account.id,{kind:'conflict',values:conflicts});
            let revision=remote.revision;
            if(!same(merged,remote.data)){
                try{
                    const saved=await request('data',{method:'PUT',body:JSON.stringify({data:merged,revision})},current.token);
                    revision=saved.revision;
                    if(typeof revision!=='string')throw new Error('Invalid save response');
                }catch(error){if(error.status===409)continue;throw error;}
            }
            if(state()?.token!==current.token)return;
            const after=snapshot();
            // Do not lose edits made while the save was in flight.
            const next=mergeData(local,after,merged).merged;
            const changed=!same(after,next);
            if(changed)apply(next);
            persist({...state(),account:remote.account||state().account,base:merged,revision});
            if(changed){
                const keys=new Set([...Object.keys(after),...Object.keys(next)]);
                if([...keys].some(key=>after[key]!==next[key]&&!shell_keys.has(key)))pending_reload=true;
                if([...keys].some(key=>after[key]!==next[key]&&shell_keys.has(key)))window.dispatchEvent(new Event('techtoby-shell-refresh'));
            }
            if(!same(snapshot(),merged))schedule();
            notify(Object.keys(conflicts).length?'Saved to your account · conflicting cloud values backed up':'Saved to your account');
            return;
        }
        throw Object.assign(new Error('Cloud data is busy. Will retry automatically.'),{status:409});
    }
    async function sync(discard=false){
        if(signing_out||switching||!pageIsCurrent())return;
        if(running){
            if(!discard)return running;
            try{await running;}catch{}
        }
        const work=locked(async()=>{
            const current=state();
            if(!current?.token||signing_out||switching||!pageIsCurrent())return;
            await reconcile(current,discard);
        });
        running=work;
        try{await work;}
        catch(error){
            notify(error.status===401?'Session is no longer valid. Local changes are retained; sign in again or log out.':'Cloud sync will retry automatically. Local changes retained: '+error.message);
            throw error;
        }finally{
            if(running===work)running=null;
            reloadWhenIdle();
        }
    }
    Storage.prototype.setItem = function (key, value) {
        const tracked=this===localStorage&&!String(key).startsWith('__ttcAccount');
        if(tracked&&!pageIsCurrent())return;
        const previous=tracked?this.getItem(key):null;
        nativeSet.call(this,key,value);
        if(tracked&&previous!==this.getItem(key))schedule();
    };
    Storage.prototype.removeItem = function (key) {
        const tracked=this===localStorage&&!String(key).startsWith('__ttcAccount')&&this.getItem(key)!==null;
        if(this===localStorage&&!String(key).startsWith('__ttcAccount')&&!pageIsCurrent())return;
        nativeRemove.call(this,key);
        if(tracked)schedule();
    };
    const nativeClear = Storage.prototype.clear;
    Storage.prototype.clear = function () {
        if (this !== localStorage) return nativeClear.call(this);
        if(!pageIsCurrent())return;
        apply({});
        schedule();
    };
    async function refresh(discard=false){return sync(discard);}
    function restoreFor(result){
        let restored=result.data;
        for(const record of recoveryRecords(result.account.id).filter(r=>r.kind==='pending'&&validData(r.local)&&validData(r.base))){
            const recovery=mergeData(record.base,record.local,restored);
            if(Object.keys(recovery.conflicts).length)preserveRecovery(result.account.id,{kind:'conflict',values:recovery.conflicts});
            restored=recovery.merged;
        }
        return restored;
    }
    async function changeAccount(load){
        if(switching||signing_out||!pageIsCurrent())throw Error('An account change is already in progress. Refresh and try again.');
        switching=true;clearTimeout(timer);
        try{
            if(running)try{await running;}catch{}
            await locked(async()=>{
                if(!pageIsCurrent())throw Error('Account changed in another tab');
                const current=state();
                const result=await load(current);
                if(!pageIsCurrent())throw Error('Account changed in another tab');
                if(!validData(result.data)||!result.token||!result.account||typeof result.revision!=='string')throw Error('Invalid account response');
                if(current?.token){
                    try{await reconcile(current);}catch{}
                    if(!pageIsCurrent())throw Error('Account changed in another tab');
                    const latest=state(),local=snapshot();
                    if(!same(local,latest.base||{}))preserveRecovery(current.account.id,{kind:'pending',base:latest.base||{},local});
                    rememberAccount(latest);
                    // Re-read the target if signing in again to the same account, after outgoing sync.
                    if(String(current.account.id)===String(result.account.id)){
                        const fresh=await request('me',{},result.token);Object.assign(result,fresh);
                        if(!pageIsCurrent())throw Error('Account changed in another tab');
                        const latest=state(),local=snapshot();if(!same(local,latest.base||{}))preserveRecovery(current.account.id,{kind:'pending',base:latest.base||{},local});
                    }
                }
                const previous=state(),previous_data=snapshot(),previous_vault=localStorage.getItem(vault_key);
                const restored=restoreFor(result);
                try{
                    rememberAccount(result);
                    persist({token:result.token,account:result.account,base:result.data,revision:result.revision,activation:crypto.randomUUID()});
                    apply(restored);
                }catch(error){
                    if(previous)persist(previous);else nativeRemove.call(localStorage,KEY);
                    apply(previous_data);
                    if(previous_vault===null)nativeRemove.call(localStorage,vault_key);else nativeSet.call(localStorage,vault_key,previous_vault);
                    throw error;
                }
                try{
                    if(!same(restored,result.data))await reconcile(state());
                    nativeSet.call(localStorage,recoveryKey(result.account.id),JSON.stringify(recoveryRecords(result.account.id).filter(r=>r.kind!=='pending')));
                }catch(error){notify('Signed in. Recovered local edits will sync automatically: '+error.message);}
                reloadAccountPage();
            });
        }finally{switching=false;if(pageIsCurrent())schedule();}
    }
    async function authenticate(action,username,password){
        return changeAccount(current=>request(action,{method:'POST',body:JSON.stringify({username,password,...(action==='register'?{data:current?.token?{}:snapshot()}:{})})},null));
    }
    async function switchAccount(id){
        const target=savedAccounts().find(x=>String(x.account.id)===String(id));
        if(!target)throw Error('Sign in to this account again.');
        if(String(state()?.account?.id)===String(id))return;
        return changeAccount(async()=>{const result=await request('me',{},target.token);return {...result,token:target.token};});
    }
    async function removeSavedAccount(id){
        if(String(state()?.account?.id)===String(id))return logout();
        await locked(async()=>{if(!pageIsCurrent()||String(state()?.account?.id)===String(id))throw Error('Account changed. Refresh and try again.');const target=savedAccounts().find(x=>String(x.account.id)===String(id));if(!target)return;try{await request('logout',{method:'POST',body:'{}'},target.token);}catch(error){if(![401,403].includes(error.status))throw error;}forgetAccount(id);});
    }
    async function logout(){
        if(signing_out||switching||!pageIsCurrent())return;
        signing_out=true;clearTimeout(timer);
        try{
            if(running)try{await running;}catch{}
            await locked(async()=>{
                if(!pageIsCurrent())return;
                const current=state();if(!current?.token)return;
                let save_error=null, revoke_error=null;
                try{await reconcile(current);}catch(error){save_error=error;}
                if(state()?.token!==current.token)return;
                const latest=state(),local=snapshot(),dirty=!same(local,latest.base||{});
                if(save_error||dirty){
                    if(!await confirm('Some data could not be saved to the cloud. Keep an account-specific recovery copy on this device and log out?'))return;
                    preserveRecovery(current.account.id,{kind:'pending',base:latest.base||{},local});
                }
                try{await request('logout',{method:'POST',body:'{}'},current.token);}catch(error){if(![401,403].includes(error.status))revoke_error=error;}
                if(revoke_error&&!await confirm('The server could not revoke this session. Log out on this device anyway?'))return;
                if(state()?.token!==current.token)return;
                // Capture any new edits during revocation as well.
                const final_data=snapshot();
                if(!same(final_data,local)&&!same(final_data,state()?.base||{}))preserveRecovery(current.account.id,{kind:'pending',base:state()?.base||{},local:final_data});
                forgetAccount(current.account.id);
                nativeRemove.call(localStorage,KEY);
                apply({});
                pending_reload=false;
                reloadAccountPage();
            });
        }finally{signing_out=false;if(state()?.token)schedule();}
    }
    function downloadRecovery(){
        const current=state();
        if(!current?.account?.id)return;
        const records=recoveryRecords(current.account.id);
        if(!records.length){notify('No account recovery backups on this device.');return;}
        const url=URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:'application/json'}));
        const link=document.createElement('a');link.href=url;link.download='techtoby-recovery-'+current.account.id+'.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    async function uploadPicture(file) {
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) throw new Error('Profile pictures must be 5 MB or smaller');
        const current = state();
        if (!current?.token) throw new Error('Log in to change your profile picture');
        const result = await request('pfp', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } }, current.token);
        if (state()?.token !== current.token) return;
        persist({ ...state(), account: result.account });
        mount();
        notify('Profile picture updated');
        return result.account.pfp;
    }
    const roblox_search_cache = new Map();
    const roblox_search_pending = new Map();
    let roblox_search_retry_at = 0;
    async function searchRobloxUsers(query) {
        const key = query.trim().toLowerCase();
        if (key.length < 3) return [];
        const cached = roblox_search_cache.get(key);
        if (cached && Date.now() < cached.expires) return cached.users;
        if (roblox_search_pending.has(key)) return roblox_search_pending.get(key);
        if (Date.now() < roblox_search_retry_at) throw Object.assign(new Error('Roblox lookup is temporarily limited. You can enter the exact username and continue.'), {status:429});
        const task = request('search?q=' + encodeURIComponent(key), {}, null).then(result => {
            const users = result.users || [];
            if (roblox_search_cache.size >= 100) roblox_search_cache.delete(roblox_search_cache.keys().next().value);
            roblox_search_cache.set(key, {users, expires:Date.now()+5*60*1000});
            return users;
        }).catch(error => {
            if (error.status === 429) {
                roblox_search_retry_at = Date.now()+60000;
                throw Object.assign(new Error('Roblox lookup is temporarily limited. You can enter the exact username and continue.'), {status:429});
            }
            throw error;
        }).finally(() => roblox_search_pending.delete(key));
        roblox_search_pending.set(key, task);
        return task;
    }
    async function lookupRobloxUser(id) {
        const result = await request('roblox?id=' + encodeURIComponent(id), {}, null);
        return result.user;
    }
    function installRobloxLookupStyles() {
        if (document.getElementById('techtobyRobloxLookupStyles')) return;
        const style = document.createElement('style');
        style.id = 'techtobyRobloxLookupStyles';
        style.textContent = `.RobloxLookupHost{position:relative;width:100%}.RobloxLookupHost>input{box-sizing:border-box;width:100%}.RobloxLookupMenu{position:absolute;z-index:1000;top:calc(100% + 4px);left:0;right:0;display:none;max-height:190px;overflow:auto;padding:5px;background:rgba(250,250,252,.98);border:1px solid rgba(0,0,0,.14);border-radius:10px;box-shadow:0 12px 28px rgba(0,0,0,.18);backdrop-filter:blur(16px)}.RobloxLookupMenu.open{display:grid;gap:2px}.RobloxLookupOption{display:flex;align-items:center;gap:8px;width:100%;padding:7px 8px;border:0;border-radius:7px;background:transparent;color:rgba(0,0,0,.8);font:inherit;font-size:12px;text-align:left;cursor:pointer}.RobloxLookupOption:hover,.RobloxLookupOption:focus{background:rgba(99,102,241,.11);outline:none}.RobloxLookupOptionText{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.RobloxLookupOptionUser{margin-left:auto;color:rgba(0,0,0,.48);white-space:nowrap}.RobloxLookupStatus{min-height:14px;margin-top:3px;color:rgba(0,0,0,.48);font-size:10px;line-height:1.3}`;
        document.head.append(style);
    }
    function bindRobloxAutocomplete(input, onSelect) {
        if (!input || input.dataset.robloxLookupBound) return;
        input.dataset.robloxLookupBound = 'true';
        installRobloxLookupStyles();
        const host = document.createElement('div');
        host.className = 'RobloxLookupHost';
        input.parentNode.insertBefore(host, input);
        host.append(input);
        const menu = document.createElement('div');
        menu.className = 'RobloxLookupMenu';
        menu.setAttribute('role', 'listbox');
        const status = document.createElement('div');
        status.className = 'RobloxLookupStatus';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        host.append(menu, status);
        let timer, version = 0;
        const close = () => { menu.classList.remove('open'); menu.replaceChildren(); };
        input.addEventListener('input', () => {
            delete input.dataset.robloxUserId;
            clearTimeout(timer);
            const current = ++version;
            close();
            const query = input.value.trim();
            status.textContent = query.length < 3 ? '' : 'Searching Roblox…';
            if (query.length < 3) return;
            timer = setTimeout(async () => {
                try {
                    const users = await searchRobloxUsers(query);
                    if (current !== version) return;
                    status.textContent = users.length ? '' : 'No Roblox users found.';
                    for (const user of users) {
                        const option = document.createElement('button');
                        option.type = 'button'; option.className = 'RobloxLookupOption'; option.setAttribute('role', 'option');
                        const display = document.createElement('span'); display.className = 'RobloxLookupOptionText'; display.textContent = user.displayName || user.username;
                        const username = document.createElement('span'); username.className = 'RobloxLookupOptionUser'; username.textContent = `@${user.username}`;
                        option.append(display, username);
                        option.addEventListener('click', async () => {
                            ++version; close(); input.value = user.username; input.disabled = true; status.textContent = 'Loading Roblox profile…';
                            try {
                                const profile = await lookupRobloxUser(user.id);
                                input.value = profile.username;
                                input.dataset.robloxUserId = String(profile.id);
                                await onSelect(profile);
                                status.textContent = `Selected @${profile.username}`;
                            } catch (error) { status.textContent = error.message; }
                            finally { input.disabled = false; }
                        });
                        menu.append(option);
                    }
                    menu.classList.toggle('open', users.length > 0);
                } catch (error) { if (current === version) status.textContent = error.message; }
            }, 300);
        });
        input.addEventListener('keydown', event => { if (event.key === 'Escape') { ++version; close(); } });
        document.addEventListener('pointerdown', event => { if (!host.contains(event.target)) close(); });
    }
    // Avatar cache is device-local and deliberately excluded from cloud app data.
    const AVATAR_CHECK_INTERVAL = 15 * 60 * 1000;
    const AVATAR_RETRY_INTERVAL = 60 * 1000;
    const AVATAR_NEXT_VERSION = '_next_v2';
    let avatar_request = null;
    let avatar_memory = null;
    const avatarKey = id => '__ttcAccountAvatar_' + String(id);
    function cachedAvatar(id) {
        if (avatar_memory?.id === String(id)) return avatar_memory;
        try {
            const value = JSON.parse(localStorage.getItem(avatarKey(id)) || 'null');
            if (value?.id === String(id) && validAvatarUrl(value.url) && validAvatarImage(value.image)) return value;
        } catch {}
        return null;
    }
    function validAvatarImage(image) {
        return typeof image === 'string' && image.length <= 360000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image);
    }
    function validAvatarUrl(value) {
        try { const url = new URL(value); return url.protocol === 'https:' && (url.hostname === 'rbxcdn.com' || url.hostname.endsWith('.rbxcdn.com')); } catch { return false; }
    }
    function displayAvatar(id, image) {
        if (String(state()?.account?.id) !== String(id) || (!validAvatarImage(image) && !validAvatarUrl(image))) return;
        const holder = document.getElementById('accountAvatar');
        if (!holder || holder.dataset.accountId !== String(id) || holder.dataset.image === image) return;
        const img = document.createElement('img');
        img.alt = 'Roblox profile picture'; img.width = 44; img.height = 44;
        img.onload = () => {
            if (!holder.isConnected || String(state()?.account?.id) !== String(id) || (validAvatarUrl(image) && validAvatarImage(holder.dataset.image))) return;
            holder.replaceChildren(img); holder.dataset.image = image;
        };
        img.src = image;
    }
    async function refreshAvatar() {
        if (!document.getElementById('accountAvatar') || document.hidden || signing_out) return;
        const current = state();
        if (!current?.token || !current.account?.id) return;
        const id = String(current.account.id);
        const run = async () => {
            if (state()?.token !== current.token) return;
            const cached = cachedAvatar(id);
            if (cached) displayAvatar(id, cached.image);
            else if (validAvatarUrl(current.account.pfp)) displayAvatar(id, current.account.pfp);
            let next_check = 0;
            try { next_check = Number(localStorage.getItem(avatarKey(id) + AVATAR_NEXT_VERSION)) || 0; } catch {}
            if (Date.now() < next_check || (cached && Date.now() - cached.checkedAt < AVATAR_CHECK_INTERVAL)) return;
            const rememberCheck = delay => {
                try { nativeSet.call(localStorage, avatarKey(id) + AVATAR_NEXT_VERSION, String(Date.now() + delay)); } catch {}
            };
            try {
                const result = await request('pfp', { headers: cached ? {'X-Cached-Avatar': cached.url} : {} }, current.token);
                if (state()?.token !== current.token) return;
                if (!validAvatarUrl(result.url)) { rememberCheck(AVATAR_RETRY_INTERVAL); return; }
                if (!cached) displayAvatar(id, result.url);
                let image;
                if (result.unchanged && cached && result.url === cached.url) image = cached.image;
                else if (validAvatarImage(result.image) && typeof result.url === 'string') {
                    const test = new Image();
                    test.src = result.image;
                    await test.decode();
                    image = result.image;
                } else {
                    // A CDN download may fail server-side; try the public Roblox URL in the browser.
                    try {
                        const response = await fetch(result.url, {signal: AbortSignal.timeout(5000)});
                        if (!response.ok) throw new Error('Avatar unavailable');
                        const blob = await response.blob();
                        if (blob.size > 256 * 1024 || !/^image\/(png|jpeg|webp)$/i.test(blob.type)) throw new Error('Invalid avatar image');
                        image = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
                        if (!validAvatarImage(image)) throw new Error('Invalid avatar image');
                        const test = new Image(); test.src = image; await test.decode();
                    } catch { if (!cached || cached.url !== result.url) displayAvatar(id, result.url); rememberCheck(AVATAR_RETRY_INTERVAL); return; }
                }
                if (state()?.token !== current.token) return;
                const value = { id, url: result.url, image, checkedAt: result.pending ? 0 : Date.now() };
                avatar_memory = value;
                try { nativeSet.call(localStorage, avatarKey(id), JSON.stringify(value)); } catch {}
                rememberCheck(result.pending ? AVATAR_RETRY_INTERVAL : AVATAR_CHECK_INTERVAL);
                displayAvatar(id, image);
            } catch { rememberCheck(AVATAR_RETRY_INTERVAL); }
        };
        if (avatar_request) return avatar_request;
        avatar_request = navigator.locks ? navigator.locks.request('techtoby-avatar-' + id, run) : run();
        try { await avatar_request; } finally { avatar_request = null; }
    }
    function mount() {
        const host = document.getElementById('accountSettings');
        if (!host) return;
        host.innerHTML = `
            <div class="AccountSignedInRow" id="accountSignedInRow" hidden>
                <div class="AccountProfile">
                    <div id="accountIdentity"></div>
                    <span class="AccountAvatarNote">Roblox avatar · automatic</span>
                </div>
                <div class="AccountFooter">
                    <div class="AccountSyncInfo"><span class="material-symbols-outlined" aria-hidden="true">cloud_sync</span><div><strong>Automatic sync</strong><p class="AccountStatus" data-account-status role="status" aria-live="polite"></p></div></div>
                    <div class="AccountActions"><button type="button" class="GTextBtn" id="accountSwitch"><span class="material-symbols-outlined" aria-hidden="true">switch_account</span>Switch account</button><button type="button" class="GTextBtn danger" id="accountLogout"><span class="material-symbols-outlined" aria-hidden="true">logout</span>Log out</button></div>
                </div>
            </div>
            <div class="AccountGuest" id="accountGuest" hidden>
                <div class="AccountGuestInfo"><span class="AccountAvatarFallback material-symbols-outlined" aria-hidden="true">person</span><div><h2>Techtoby Account</h2><p>Sync your apps across devices and access Mail.</p></div></div>
                <div class="AccountActions"><button type="button" class="GTextBtn" id="accountGuestSwitch" hidden>Switch account</button><button type="button" class="GTextBtn primary" id="accountOpenLogin">Log in</button><button type="button" class="GTextBtn" id="accountOpenSignup">Sign up</button></div>
            </div>
            <dialog id="accountSwitchDialog" class="AccountDialog" aria-labelledby="accountSwitchTitle">
                <div class="AccountDialogHeader"><h2 id="accountSwitchTitle">Switch account</h2><p>Choose an account saved on this device. Open apps will reload.</p></div>
                <div id="accountChoices" class="AccountChoices"></div>
                <p id="accountSwitchStatus" class="AccountStatus" role="status"></p>
                <div class="AccountActions"><button type="button" class="GTextBtn primary" id="accountAdd">Add account</button><button type="button" class="GTextBtn" id="accountSwitchClose">Cancel</button></div>
            </dialog>
            <dialog id="accountDialog" class="AccountDialog" aria-labelledby="accountDialogTitle">
                <button type="button" class="AccountClose" id="accountClose" aria-label="Close account dialog"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
                <div class="AccountDialogHeader">
                    <span class="AccountDialogIcon material-symbols-outlined" aria-hidden="true">person</span>
                    <h2 id="accountDialogTitle">Welcome back</h2>
                    <p id="accountDialogSubtitle">Log in to your Techtoby account.</p>
                </div>
                <form id="accountForm">
                    <div class="AccountAuthTabs" role="tablist" aria-label="Account action">
                        <span class="AccountTabIndicator" aria-hidden="true"></span>
                        <button type="button" class="AccountAuthTab active" id="accountLoginTab" role="tab" aria-selected="true" aria-controls="accountLoginCard">Log in</button>
                        <button type="button" class="AccountAuthTab" id="accountSignupTab" role="tab" aria-selected="false" aria-controls="accountSignupCard" tabindex="-1">Sign up</button>
                    </div>
                    <div class="AccountAuthTrack" id="accountAuthTrack">
                        <section class="AccountAuthCard" id="accountLoginCard" role="tabpanel" aria-labelledby="accountLoginTab">
                            <div class="AccountAuthCardFields">
                                <div class="form-group AccountUsernameField"><label for="accountLoginUsername">Roblox username</label>
                                    <input id="accountLoginUsername" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="20" required aria-describedby="accountLookupStatus" aria-controls="accountSuggestions" placeholder="Your username">
                                    <div id="accountSuggestions"></div>
                                    <div id="accountLookupStatus" role="status" aria-live="polite"></div>
                                </div>
                                <div class="form-group"><label for="accountLoginPassword">Techtoby password</label>
                                    <input id="accountLoginPassword" type="password" autocomplete="current-password" minlength="8" maxlength="128" required placeholder="Your password">
                                </div>
                            </div>
                            <button class="GTextBtn primary AccountSubmit" type="submit" value="login">Log in</button>
                            <p class="AccountAuthHint">Your saved app data will be restored on this device.</p>
                        </section>
                        <section class="AccountAuthCard" id="accountSignupCard" role="tabpanel" aria-labelledby="accountSignupTab" aria-hidden="true" hidden>
                            <div class="AccountAuthCardFields">
                                <div class="form-group"><label for="accountSignupUsername">Exact Roblox username</label>
                                    <input id="accountSignupUsername" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="20" required disabled placeholder="Your username">
                                </div>
                                <div class="form-group"><label for="accountSignupPassword">Create a Techtoby password</label>
                                    <input id="accountSignupPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required disabled placeholder="At least 8 characters">
                                </div>
                            </div>
                            <button class="GTextBtn primary AccountSubmit" type="submit" value="register" disabled>Create account</button>
                            <p class="AccountAuthHint">Use a separate Techtoby password, never your Roblox password. Your current app data will be saved.</p>
                        </section>
                    </div>
                    <p id="accountAuthStatus" class="AccountStatus" role="status" aria-live="polite"></p>
                </form>
            </dialog>`;
        const current = state();
        const identity = host.querySelector('#accountIdentity');
        if (current?.account) {
            const avatar = document.createElement('div');
            avatar.id = 'accountAvatar';
            avatar.dataset.accountId = String(current.account.id);
            const fallback = document.createElement('span');
            fallback.className = 'AccountAvatarFallback';
            fallback.textContent = String(current.account.username || '?').slice(0,1).toUpperCase();
            fallback.setAttribute('aria-hidden','true');
            avatar.appendChild(fallback);
            const details = document.createElement('div');
            details.className = 'AccountIdentityDetails';
            const username = document.createElement('strong');
            username.textContent = '@' + current.account.username;
            const email = document.createElement('span');
            email.textContent = String(current.account.username).toLowerCase() + '@techtoby.corp';
            details.append(username,email);
            identity.append(avatar,details);
        }
        host.querySelector('#accountSignedInRow').hidden = !current?.token;
        host.querySelector('#accountGuest').hidden = !!current?.token;
        notify(status);
        if (current?.token) {
            const cached = cachedAvatar(current.account.id);
            if (cached) displayAvatar(current.account.id, cached.image);
            else if (validAvatarUrl(current.account.pfp)) displayAvatar(current.account.id, current.account.pfp);
            refreshAvatar().catch(() => {});
        }
        host.querySelector('#accountLogout').onclick = async event => {
            const button = event.currentTarget;
            button.disabled = true;
            try { await logout(); } catch (error) { notify(error.message); }
            finally { button.disabled = false; }
        };
        let searchTimer, searchVersion = 0, busy = false, active_action = 'login', close_timer;
        const dialog = host.querySelector('#accountDialog');
        const form = host.querySelector('#accountForm');
        const auth_status = host.querySelector('#accountAuthStatus');
        const login_tab = host.querySelector('#accountLoginTab');
        const signup_tab = host.querySelector('#accountSignupTab');
        const login_card = host.querySelector('#accountLoginCard');
        const signup_card = host.querySelector('#accountSignupCard');
        const login_fields = login_card.querySelectorAll('input, button[type="submit"]');
        const signup_fields = signup_card.querySelectorAll('input, button[type="submit"]');
        const clearSuggestions = () => {
            clearTimeout(searchTimer);
            ++searchVersion;
            host.querySelector('#accountSuggestions').classList.remove('open');
        };
        const selectCard = (action, animate = true) => {
            active_action = action;
            const signup = action === 'register';
            dialog.classList.toggle('signup', signup);
            login_tab.classList.toggle('active', !signup);
            signup_tab.classList.toggle('active', signup);
            login_tab.setAttribute('aria-selected', String(!signup));
            signup_tab.setAttribute('aria-selected', String(signup));
            login_tab.tabIndex = signup ? -1 : 0;
            signup_tab.tabIndex = signup ? 0 : -1;
            login_card.hidden = signup;
            signup_card.hidden = !signup;
            login_card.setAttribute('aria-hidden', String(signup));
            signup_card.setAttribute('aria-hidden', String(!signup));
            login_fields.forEach(field => field.disabled = signup || busy);
            signup_fields.forEach(field => field.disabled = !signup || busy);
            host.querySelector('#accountDialogTitle').textContent = signup ? 'Create your account' : 'Welcome back';
            host.querySelector('#accountDialogSubtitle').textContent = signup ? 'Keep your apps connected across devices.' : 'Log in to your Techtoby account.';
            if (signup) clearSuggestions();
            if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                const card = signup ? signup_card : login_card;
                card.getAnimations().forEach(animation => animation.cancel());
                card.animate([{ opacity: 0, transform: 'translateX(' + (signup ? '12px' : '-12px') + ')' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 210, easing: 'ease-out' });
            }
        };
        const changeCard = action => {
            if (busy || active_action === action) return;
            auth_status.textContent = '';
            selectCard(action);
        };
        login_tab.onclick = () => changeCard('login');
        signup_tab.onclick = () => changeCard('register');
        for (const tab of [login_tab, signup_tab]) tab.onkeydown = event => {
            if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key) || busy) return;
            event.preventDefault();
            const action = event.key === 'Home' ? 'login' : event.key === 'End' ? 'register' : active_action === 'login' ? 'register' : 'login';
            changeCard(action);
            (action === 'login' ? login_tab : signup_tab).focus();
        };
        const openDialog = action => {
            if (dialog.open || busy) return;
            clearTimeout(close_timer);
            dialog.classList.remove('closing');
            auth_status.textContent = '';
            form.reset();
            host.querySelector('#accountLookupStatus').textContent = '';
            selectCard(action, false);
            dialog.showModal();
            (action === 'login' ? login_tab : signup_tab).focus({preventScroll:true});
        };
        const switch_dialog=host.querySelector('#accountSwitchDialog'),choices=host.querySelector('#accountChoices'),switch_status=host.querySelector('#accountSwitchStatus');
        let switch_busy=false;
        function drawAccounts(){
            choices.replaceChildren();
            const accounts=accountChoices(),active=state()?.account?.id;
            for(const account of accounts){
                const row=document.createElement('div');row.className='AccountChoice';
                const label=document.createElement('button');label.type='button';label.className='GTextBtn AccountChoiceLabel';label.textContent='@'+account.username+(String(account.id)===String(active)?' · Active':'');label.disabled=switch_busy||String(account.id)===String(active);
                label.onclick=async()=>{if(!await confirm('Switch accounts? Open apps will reload.'))return;switch_busy=true;drawAccounts();switch_status.textContent='Switching…';try{await switchAccount(account.id);}catch(error){switch_status.textContent=error.message+' Sign in again if the session expired.';}finally{switch_busy=false;drawAccounts();}};
                row.append(label);
                if(String(account.id)!==String(active)){const remove=document.createElement('button');remove.type='button';remove.className='GTextBtn danger';remove.textContent='Remove';remove.disabled=switch_busy;remove.onclick=async()=>{if(!await confirm('Log out and remove this saved account from this device?'))return;switch_busy=true;drawAccounts();try{await removeSavedAccount(account.id);switch_status.textContent='Account removed.';}catch(error){switch_status.textContent=error.message;}finally{switch_busy=false;drawAccounts();}};row.append(remove);}
                choices.append(row);
            }
            host.querySelector('#accountAdd').disabled=host.querySelector('#accountSwitchClose').disabled=switch_busy;
            host.querySelector('#accountGuestSwitch').hidden=!accounts.length;
        }
        function showAccounts(){switch_status.textContent='';drawAccounts();switch_dialog.showModal();}
        host.querySelector('#accountSwitch').onclick=host.querySelector('#accountGuestSwitch').onclick=showAccounts;
        host.querySelector('#accountSwitchClose').onclick=()=>{if(!switch_busy)switch_dialog.close();};
        switch_dialog.addEventListener('cancel',e=>{if(switch_busy)e.preventDefault();});
        host.querySelector('#accountAdd').onclick=()=>{switch_dialog.close();openDialog('login');};
        drawAccounts();
        const closeDialog = () => {
            if (!dialog.open || busy || dialog.classList.contains('closing')) return;
            clearSuggestions();
            dialog.classList.add('closing');
            const finish = () => {
                dialog.close();
                dialog.classList.remove('closing');
                form.reset();
                auth_status.textContent = '';
            };
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
            else close_timer = setTimeout(finish, 180);
        };
        host.querySelector('#accountOpenLogin').onclick = () => openDialog('login');
        host.querySelector('#accountOpenSignup').onclick = () => openDialog('register');
        host.querySelector('#accountClose').onclick = closeDialog;
        dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
        dialog.addEventListener('click', event => {
            if (event.target !== dialog) return;
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
        });
        const input = host.querySelector('#accountLoginUsername');
        input.oninput = () => {
            clearTimeout(searchTimer);
            const version = ++searchVersion;
            const suggestions = host.querySelector('#accountSuggestions');
            const message = host.querySelector('#accountLookupStatus');
            suggestions.replaceChildren();
            suggestions.classList.remove('open');
            message.textContent = input.value.trim().length < 3 ? 'Enter at least 3 characters.' : 'Looking up Roblox users…';
            if (input.value.trim().length < 3) return;
            searchTimer = setTimeout(async () => {
                try {
                    const users = await searchRobloxUsers(input.value);
                    if (version !== searchVersion) return;
                    message.textContent = users.length ? '' : 'No Roblox users found.';
                    for (const user of users) {
                        const button = document.createElement('button');
                        button.type = 'button'; button.className = 'AccountSuggestion';
                        const display = document.createElement('span'); display.className = 'AccountSuggestionDisplay'; display.textContent = user.displayName || user.username;
                        const username = document.createElement('span'); username.className = 'AccountSuggestionUsername'; username.textContent = `@${user.username}`;
                        button.append(display, username);
                        button.onclick = () => { ++searchVersion; input.value = user.username; suggestions.replaceChildren(); suggestions.classList.remove('open'); message.textContent = `Selected @${user.username}`; };
                        suggestions.append(button);
                    }
                    suggestions.classList.toggle('open', users.length > 0);
                } catch (error) { if (version === searchVersion) message.textContent = error.message; }
            }, 650);
        };

        form.onsubmit = async event => {
            event.preventDefault();
            if (busy || dialog.classList.contains('closing')) return;
            const action = active_action;
            if(state()?.token){if(!await confirm('Add and switch to this account? Open apps will reload.'))return;}
            else if (action === 'login' && Object.keys(snapshot()).length && !await confirm('Restore this account’s cloud data on this device? Export any local data you want to keep first.')) return;
            const username = host.querySelector(action === 'login' ? '#accountLoginUsername' : '#accountSignupUsername');
            const password = host.querySelector(action === 'login' ? '#accountLoginPassword' : '#accountSignupPassword');
            busy = true;
            clearSuggestions();
            dialog.setAttribute('aria-busy','true');
            login_tab.disabled = signup_tab.disabled = host.querySelector('#accountClose').disabled = true;
            selectCard(action, false);
            auth_status.textContent = action === 'register' ? 'Creating your account…' : 'Logging in…';
            try { await authenticate(action, username.value.trim(), password.value); }
            catch (error) { auth_status.textContent = error.message; }
            finally {
                busy = false;
                dialog.removeAttribute('aria-busy');
                login_tab.disabled = signup_tab.disabled = host.querySelector('#accountClose').disabled = false;
                password.value = '';
                selectCard(action, false);
            }
        };
    }
    async function mailRequest(action, options = {}) {
        if (!/^(summary|list|message|send|update|recipients)(\?|$)/.test(action)) throw new Error('Unsupported mail action');
        const current = state();
        if (!pageIsCurrent()||switching)throw Error('Account is switching. Refresh this app.');
        if (!current?.token) throw new Error('Log in to use Mail');
        const result = await request('mail/' + action, options, current.token);
        if (state()?.token !== current.token) throw new Error('Account changed');
        return result;
    }
    async function businessDesignations(session_id=null,options={}){
        const current=state();
        if(!current?.token||!pageIsCurrent()||switching)throw Error('Sign in to view organization designations');
        const action='business-designations'+(session_id===null?'':'?'+new URLSearchParams({session:session_id}));
        const result=await request(action,options,current.token);
        if(!pageIsCurrent()||state()?.token!==current.token)throw Error('Account changed');
        return result;
    }
    async function createBusinessProfile(data){
        const current=state();
        if(!current?.token||!pageIsCurrent()||switching)throw Error('Sign in to create an owned shared profile');
        const result=await request('business-profile',{method:'POST',body:JSON.stringify(data)},current.token);
        if(!pageIsCurrent()||state()?.token!==current.token)throw Error('Account changed');
        return result;
    }
    async function adminRequest(action,options={},binary=false){
        if(!/^(status|users|businesses|tables|rows|r2|r2-file|r2-folder|assets|asset-file)(\?|$)/.test(action))throw Error('Unsupported Admin action');
        const current=state();if(!current?.token||!pageIsCurrent()||switching)throw Error('Sign in to use Admin');
        if(!binary)return request('admin/'+action,{...options,signal:AbortSignal.timeout(60000)},current.token).then(result=>{if(!pageIsCurrent()||state()?.token!==current.token)throw Error('Account changed');return result;});
        const response=await fetch(API+'admin/'+action,{...options,headers:{Authorization:'Bearer '+current.token,...options.headers},signal:AbortSignal.timeout(60000)});
        if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'Download failed');
        const blob=await response.blob();if(!pageIsCurrent()||state()?.token!==current.token)throw Error('Account changed');return blob;
    }
    window.TechtobyAccount = { switchAccount,accountChoices,removeSavedAccount,adminRequest,businessDesignations,createBusinessProfile,sync, refresh, snapshot, authenticate, logout, uploadPicture, searchRobloxUsers, lookupRobloxUser, bindRobloxAutocomplete, migrateLegacyProfiles, mailRequest, current: () => state()?.account || null };
    if (document.currentScript?.src) {
        const base=new URL('.',document.currentScript.src);
        if(window.parent!==window && window.frameElement?.classList.contains('WinFrame'))document.documentElement.classList.add('ttc-embedded');
        const global_style=document.createElement('link');global_style.rel='stylesheet';global_style.href=new URL('data/system.css?v=1.92',base).href;document.head.appendChild(global_style);
        const global_script=document.createElement('script');global_script.src=new URL('data/system.js?v=1.92',base).href;global_script.async=false;document.head.appendChild(global_script);
        const script = document.createElement('script');
        script.src = new URL('mail/notifications.js', document.currentScript.src).href;
        script.async = true;
        document.head.append(script);
    }
    document.addEventListener('DOMContentLoaded', mount);
    window.addEventListener('online', () => { sync().catch(() => {}); refreshAvatar().catch(() => {}); });
    window.addEventListener('storage', event => {
        if (event.key === KEY) {
            if(!pageIsCurrent())location.reload();
        }else if(event.key === avatarKey(state()?.account?.id)){avatar_memory=null; const cached=cachedAvatar(state()?.account?.id); if(cached)displayAvatar(cached.id,cached.image);}
        else if(event.key&&!event.key.startsWith('__ttcAccount')){if(!shell_keys.has(event.key))pending_reload=true;schedule();}
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {reloadWhenIdle();sync().catch(()=>{});refreshAvatar().catch(()=>{});}
        else if(state()?.token&&!same(snapshot(),state()?.base||{}))sync().catch(()=>{});
    });
    document.addEventListener('focusout',()=>setTimeout(reloadWhenIdle,100));
    window.addEventListener('pagehide', () => {
        const current = state();
        if (pageIsCurrent()&&current?.token && !same(snapshot(), current.base || {})) sync().catch(() => {});
    });
    setInterval(() => refreshAvatar().catch(() => {}), 60000);
    setInterval(() => {
        if (!state()?.token || signing_out) return;
        reloadWhenIdle();
        sync().catch(() => {});
    }, 15000);
    if (state()?.token) {
        notify('Synchronizing your account…');
        // Start after page scripts have initialized; the cache is immediately available.
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>sync().catch(()=>{}),{once:true});
        else sync().catch(()=>{});
    }
})();
