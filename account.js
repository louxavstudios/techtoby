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
        token:value.token, account:value.account, base:value.base || {}, revision:value.revision
    }));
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
            response = await fetch(API + action, { ...options, headers: { ...(typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...options.headers }, signal: AbortSignal.timeout(15000) });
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
        // Keep a Business Manager form alive while syncing, including when its Save button has focus.
        if (document.getElementById('businessEditView')?.getClientRects().length) return true;
        return !!(document.activeElement?.matches?.('input:not([type=button]):not([type=submit]),textarea,select,[contenteditable="true"]') ||
            document.querySelector('.ModalOverlay.active,.ModalOverlay.open,.Modal.open,[role="dialog"][aria-modal="true"]:not([hidden])'));
    }
    function reloadWhenIdle(){
        if(!pending_reload||signing_out||editingNow()||document.hidden)return;
        pending_reload=false;
        if(!/\/mail\/(?:index\.html)?$/.test(location.pathname))location.reload();
    }
    function schedule(){
        if(!state()?.token||signing_out)return;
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
            if(changed)pending_reload=true;
            if(!same(snapshot(),merged))schedule();
            notify(Object.keys(conflicts).length?'Saved to your account · conflicting cloud values backed up':'Saved to your account');
            return;
        }
        throw Object.assign(new Error('Cloud data is busy. Will retry automatically.'),{status:409});
    }
    async function sync(discard=false){
        if(signing_out)return;
        if(running){
            if(!discard)return running;
            try{await running;}catch{}
        }
        const work=locked(async()=>{
            const current=state();
            if(!current?.token||signing_out)return;
            await reconcile(current,discard);
        });
        running=work;
        try{await work;}
        catch(error){
            notify(error.status===401?'The server no longer recognizes this sign-in. Your local changes are safe. Log out and sign in again to reconnect.':'Cloud sync will retry automatically. Local changes retained: '+error.message);
            throw error;
        }finally{
            if(running===work)running=null;
            reloadWhenIdle();
        }
    }
    Storage.prototype.setItem = function (key, value) {
        const tracked=this===localStorage&&!String(key).startsWith('__ttcAccount');
        const previous=tracked?this.getItem(key):null;
        nativeSet.call(this,key,value);
        if(tracked&&previous!==this.getItem(key))schedule();
    };
    Storage.prototype.removeItem = function (key) {
        const tracked=this===localStorage&&!String(key).startsWith('__ttcAccount')&&this.getItem(key)!==null;
        nativeRemove.call(this,key);
        if(tracked)schedule();
    };
    const nativeClear = Storage.prototype.clear;
    Storage.prototype.clear = function () {
        if (this !== localStorage) return nativeClear.call(this);
        apply({});
        schedule();
    };
    async function refresh(discard=false){return sync(discard);}
    async function authenticate(action,username,password){
        const data=snapshot();
        const result=await request(action,{method:'POST',body:JSON.stringify({username,password,...(action==='register'?{data}:{})})},null);
        if(!validData(result.data)||!result.token||!result.account||typeof result.revision!=='string')throw new Error('Invalid account response');
        // Recover any unsaved edits kept by an offline or failed logout for this account only.
        const records=recoveryRecords(result.account.id);
        let restored=result.data;
        for(const record of records.filter(r=>r.kind==='pending'&&validData(r.local)&&validData(r.base))){
            const recovery=mergeData(record.base,record.local,restored);
            if(Object.keys(recovery.conflicts).length)preserveRecovery(result.account.id,{kind:'conflict',values:recovery.conflicts});
            restored=recovery.merged;
        }
        apply(restored);
        persist({token:result.token,account:result.account,base:result.data,revision:result.revision});
        try{
            if(!same(snapshot(),result.data))await sync();
            // Only clear pending recovery records after the restored values have been saved.
            nativeSet.call(localStorage,recoveryKey(result.account.id),JSON.stringify(recoveryRecords(result.account.id).filter(r=>r.kind!=='pending')));
        }catch(error){notify('Signed in. Recovered local edits will sync automatically: '+error.message);}
        location.reload();
    }
    async function logout(){
        if(signing_out)return;
        signing_out=true;clearTimeout(timer);
        try{
            if(running)try{await running;}catch{}
            await locked(async()=>{
                const current=state();if(!current?.token)return;
                let save_error=null, revoke_error=null;
                try{await reconcile(current);}catch(error){save_error=error;}
                if(state()?.token!==current.token)return;
                const latest=state(),local=snapshot(),dirty=!same(local,latest.base||{});
                if(save_error||dirty){
                    if(!confirm('Some data could not be saved to the cloud. Keep an account-specific recovery copy on this device and log out?'))return;
                    preserveRecovery(current.account.id,{kind:'pending',base:latest.base||{},local});
                }
                try{await request('logout',{method:'POST',body:'{}'},current.token);}catch(error){if(error.status!==401)revoke_error=error;}
                if(revoke_error&&!confirm('The server could not revoke this session. Log out on this device anyway?'))return;
                if(state()?.token!==current.token)return;
                // Capture any new edits during revocation as well.
                const final_data=snapshot();
                if(!same(final_data,local)&&!same(final_data,state()?.base||{}))preserveRecovery(current.account.id,{kind:'pending',base:state()?.base||{},local:final_data});
                nativeRemove.call(localStorage,KEY);
                apply({});
                pending_reload=false;
                location.reload();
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
    async function searchRobloxUsers(query) {
        const result = await request('search?q=' + encodeURIComponent(query.trim()), {}, null);
        return result.users || [];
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
    function mount() {
        const host = document.getElementById('accountSettings');
        if (!host) return;
        host.innerHTML = `<div class="AccountSignedInRow" id="accountSignedInRow" hidden>
                <section class="AccountProfile" aria-label="Your profile">
                    <div id="accountIdentity"></div>
                    <button type="button" class="GTextBtn" id="accountUploadPicture">Change picture</button>
                    <input type="file" id="accountPictureFile" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
                </section>
                <div id="accountSignedIn">
                    <section class="AccountSection">
                        <div class="AccountSectionInfo"><h3>Cloud sync</h3><p>Your app data is saved automatically while you are signed in.</p>
                        <p class="AccountStatus" data-account-status role="status" aria-live="polite"></p></div>
                        <button type="button" class="GTextBtn primary" id="accountReload">Sync now</button>
                    </section>
                    <section class="AccountSection">
                        <div class="AccountSectionInfo"><h3>Recovery backup</h3><p>Download any local recovery copies of unsaved or conflicting app data.</p></div>
                        <button type="button" class="GTextBtn" id="accountRecovery">Download backup</button>
                    </section>
                    <section class="AccountSection">
                        <div class="AccountSectionInfo"><h3>Sign-in</h3><p>You stay signed in on this device until you log out. Logging out saves your changes first.</p></div>
                        <button type="button" class="GTextBtn danger" id="accountLogout">Log out</button>
                    </section>
                </div>
            </div>
            <form id="accountForm">
                <div class="AccountWelcome"><h2>Techtoby Account</h2><p>Sign in to sync your apps and use your internal Techtoby mailbox.</p></div>
                <p class="AccountStatus" data-account-status role="status" aria-live="polite"></p>
                <div class="AccountAuthTabs" role="tablist" aria-label="Account action">
                    <button type="button" class="AccountAuthTab active" id="accountLoginTab" role="tab" aria-selected="true" aria-controls="accountLoginCard">Log in</button>
                    <button type="button" class="AccountAuthTab" id="accountSignupTab" role="tab" aria-selected="false" aria-controls="accountSignupCard">Sign up</button>
                </div>
                <div class="AccountAuthViewport">
                    <div class="AccountAuthTrack" id="accountAuthTrack">
                        <section class="AccountAuthCard" id="accountLoginCard" role="tabpanel" aria-labelledby="accountLoginTab">
                            <p class="SettingsCardDesc">Restore the data saved to your Techtoby account.</p>
                            <div class="AccountAuthCardFields">
                                <div class="form-group AccountUsernameField"><label for="accountLoginUsername">Roblox username</label>
                                    <input id="accountLoginUsername" autocomplete="username" minlength="3" maxlength="20" required aria-describedby="accountLookupStatus" aria-controls="accountSuggestions">
                                    <div id="accountSuggestions"></div>
                                    <div id="accountLookupStatus" role="status" aria-live="polite"></div>
                                </div>
                                <div class="form-group"><label for="accountLoginPassword">Techtoby password</label>
                                    <input id="accountLoginPassword" type="password" autocomplete="current-password" minlength="8" maxlength="128" required>
                                </div>
                            </div>
                            <button class="GTextBtn primary" type="submit" value="login">Log in</button>
                        </section>
                        <section class="AccountAuthCard" id="accountSignupCard" hidden role="tabpanel" aria-labelledby="accountSignupTab" aria-hidden="true">
                            <p class="SettingsCardDesc">Create an account and save this device’s current app data. Use a separate Techtoby password, never your Roblox password.</p>
                            <div class="AccountAuthCardFields">
                                <div class="form-group"><label for="accountSignupUsername">Exact Roblox username</label>
                                    <input id="accountSignupUsername" autocomplete="username" minlength="3" maxlength="20" required disabled>
                                </div>
                                <div class="form-group"><label for="accountSignupPassword">Create a Techtoby password</label>
                                    <input id="accountSignupPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required disabled>
                                </div>
                            </div>
                            <button class="GTextBtn primary" type="submit" value="register">Create account</button>
                        </section>
                    </div>
                </div>
            </form>`;
        const current = state();
        const identity = host.querySelector('#accountIdentity');
        if (current?.account) {
            const avatar = document.createElement(current.account.pfp ? 'img' : 'span');
            if (current.account.pfp) {
                avatar.src = current.account.pfp; avatar.alt = ''; avatar.width = 56; avatar.height = 56;
            } else {
                avatar.className = 'AccountAvatarFallback';
                avatar.textContent = String(current.account.username || '?').slice(0,1).toUpperCase();
                avatar.setAttribute('aria-hidden','true');
            }
            const details = document.createElement('div');
            details.className = 'AccountIdentityDetails';
            const username = document.createElement('strong');
            username.textContent = '@' + current.account.username;
            const email = document.createElement('span');
            email.textContent = String(current.account.username).toLowerCase() + '@techtoby.corp';
            const signed_in = document.createElement('small');
            signed_in.textContent = 'Signed in on this device';
            details.append(username,email,signed_in);
            identity.append(avatar,details);
        }
        host.querySelector('#accountSignedInRow').hidden = !current?.token;
        host.querySelector('#accountForm').hidden = !!current?.token;
        notify(status);
        const handle = action => async () => { try { await action(); } catch (error) { notify(error.message); } };
        host.querySelector('#accountUploadPicture').onclick = () => host.querySelector('#accountPictureFile').click();
        host.querySelector('#accountPictureFile').onchange = async event => {
            const file = event.target.files[0];
            if (!file) return;
            const button = host.querySelector('#accountUploadPicture');
            button.disabled = true;
            notify('Uploading profile picture…');
            try { await uploadPicture(file); }
            catch (error) { notify(error.message); }
            finally { button.disabled = false; event.target.value = ''; }
        };
        host.querySelector('#accountReload').onclick = async event => {
            const button = event.currentTarget;
            button.disabled = true;
            notify('Synchronizing your account…');
            try { await refresh(); } catch {} finally { button.disabled = false; }
        };
        host.querySelector('#accountRecovery').onclick = downloadRecovery;
        host.querySelector('#accountLogout').onclick = handle(logout);
        let searchTimer, searchVersion = 0;
        const loginTab = host.querySelector('#accountLoginTab');
        const signupTab = host.querySelector('#accountSignupTab');
        const track = host.querySelector('#accountAuthTrack');
        const loginFields = [host.querySelector('#accountLoginUsername'), host.querySelector('#accountLoginPassword')];
        const signupFields = [host.querySelector('#accountSignupUsername'), host.querySelector('#accountSignupPassword')];
        const selectCard = action => {
            const signup = action === 'register';
            track.classList.toggle('signup', signup);
            loginTab.classList.toggle('active', !signup); signupTab.classList.toggle('active', signup);
            loginTab.setAttribute('aria-selected', String(!signup)); signupTab.setAttribute('aria-selected', String(signup));
            host.querySelector('#accountLoginCard').hidden = signup;
            host.querySelector('#accountSignupCard').hidden = !signup;
            host.querySelector('#accountLoginCard').setAttribute('aria-hidden', String(signup));
            host.querySelector('#accountSignupCard').setAttribute('aria-hidden', String(!signup));
            loginFields.forEach(field => field.disabled = signup);
            signupFields.forEach(field => field.disabled = !signup);
            if (signup) { ++searchVersion; host.querySelector('#accountSuggestions').classList.remove('open'); }
        };
        loginTab.onclick = () => selectCard('login');
        signupTab.onclick = () => selectCard('register');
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
                    const result = await request('search?q=' + encodeURIComponent(input.value.trim()), {}, null);
                    if (version !== searchVersion) return;
                    message.textContent = result.users.length ? '' : 'No Roblox users found.';
                    for (const user of result.users) {
                        const button = document.createElement('button');
                        button.type = 'button'; button.className = 'AccountSuggestion';
                        const display = document.createElement('span'); display.className = 'AccountSuggestionDisplay'; display.textContent = user.displayName || user.username;
                        const username = document.createElement('span'); username.className = 'AccountSuggestionUsername'; username.textContent = `@${user.username}`;
                        button.append(display, username);
                        button.onclick = () => { ++searchVersion; input.value = user.username; suggestions.replaceChildren(); suggestions.classList.remove('open'); message.textContent = `Selected @${user.username}`; };
                        suggestions.append(button);
                    }
                    suggestions.classList.toggle('open', result.users.length > 0);
                } catch (error) { if (version === searchVersion) message.textContent = error.message; }
            }, 350);
        };
        host.querySelector('#accountForm').onsubmit = async event => {
            event.preventDefault();
            const action = event.submitter?.value || 'login';
            if (action === 'login' && Object.keys(snapshot()).length && !confirm('Restore this account’s cloud data on this device? Export any local data you want to keep first.')) return;
            const buttons = host.querySelectorAll('button');
            buttons.forEach(b => b.disabled = true);
            notify(action === 'register' ? 'Creating your account and saving app data…' : 'Logging in and restoring app data…');
            const username = host.querySelector(action === 'login' ? '#accountLoginUsername' : '#accountSignupUsername');
            const password = host.querySelector(action === 'login' ? '#accountLoginPassword' : '#accountSignupPassword');
            try { await authenticate(action, username.value.trim(), password.value); }
            catch (error) { notify(error.message); }
            finally { buttons.forEach(b => b.disabled = false); password.value = ''; selectCard(action); }
        };
    }
    async function mailRequest(action, options = {}) {
        if (!/^(summary|list|message|send|update|recipients)(\?|$)/.test(action)) throw new Error('Unsupported mail action');
        const current = state();
        if (!current?.token) throw new Error('Log in to use Mail');
        let result;
        try {
            result = await request('mail/' + action, options, current.token);
        } catch (error) {
            // Never clear the saved sign-in because of a mail or network failure.
            // Revoked tokens still require real authentication; do not bypass the server.
            if (error.status === 401 && state()?.token === current.token) {
                throw Object.assign(new Error('The server could not verify your sign-in. Reconnect from Settings if this persists.'), {status:401});
            }
            throw error;
        }
        if (state()?.token !== current.token) throw new Error('Account changed');
        return result;
    }
    window.TechtobyAccount = { sync, refresh, snapshot, authenticate, logout, uploadPicture, searchRobloxUsers, lookupRobloxUser, bindRobloxAutocomplete, migrateLegacyProfiles, mailRequest, current: () => state()?.account || null };
    if (document.currentScript?.src) {
        const script = document.createElement('script');
        script.src = new URL('mail/notifications.js', document.currentScript.src).href;
        script.async = true;
        document.head.append(script);
    }
    document.addEventListener('DOMContentLoaded', mount);
    window.addEventListener('online', () => sync().catch(() => {}));
    window.addEventListener('storage', event => {
        if (event.key === KEY) {
            let old_token;try{old_token=JSON.parse(event.oldValue||'null')?.token;}catch{}
            if(old_token!==state()?.token)location.reload();
        }else if(event.key&&!event.key.startsWith('__ttcAccount')){pending_reload=true;schedule();}
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {reloadWhenIdle();sync().catch(()=>{});}
        else if(state()?.token&&!same(snapshot(),state()?.base||{}))sync().catch(()=>{});
    });
    document.addEventListener('focusout',()=>setTimeout(reloadWhenIdle,100));
    window.addEventListener('pagehide', () => {
        const current = state();
        if (current?.token && !same(snapshot(), current.base || {})) sync().catch(() => {});
    });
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
