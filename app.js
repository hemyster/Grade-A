/* ===================== GRADE A ===================== */
/* Settings you can change. Supabase keys go in config.js. */
const GA_CONFIG={
 domain:'bcp.org',
 // Only used in device-only mode (before Supabase is connected). With Supabase, admins are set in the database.
 admins:['checker@bcp.org'], // ghost admin for device-only checking; ignored when Supabase is connected (admins live in the database)
 // Leaderboard points. With Supabase the database decides; keep these matching supabase-setup.sql.
 points:{correctAnswer:2,goodTestBonus:10,goodTestPct:80,category:25,categoryOverlap:10}
};

(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const SS={get(k){try{return JSON.parse(sessionStorage.getItem(k))}catch(e){return null}},set(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{sessionStorage.removeItem(k)}catch(e){}}};
const sh=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const P=GA_CONFIG.points;
const norm=e=>String(e||'').trim().toLowerCase();
const EMAIL_RE=new RegExp('^[^\\s@]+@'+GA_CONFIG.domain.replace(/\./g,'\\.')+'$','i');
const blankStats=()=>({q:0,correct:0,tests:0,testPts:0,games:0,gamePts:0,cats:0,catPts:0});
const statsOf=r=>Object.assign(blankStats(),(r&&r.stats)||{});
const totalOf=s=>(s.testPts||0)+(s.gamePts||0)+(s.catPts||0);
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
function randHex(){const a=new Uint8Array(16);if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(a);else for(let i=0;i<16;i++)a[i]=Math.random()*256|0;return hex(a)}
const hasSubtle=()=>!!(window.crypto&&crypto.subtle);
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const debounce=(fn,ms)=>{let t;const d=(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)};d.now=()=>{clearTimeout(t);return fn()};return d};
let toastT;function toast(msg){const el=$('#gaToast');el.textContent=msg;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove('show'),1900)}

/* ---------- state ---------- */
let me=null;       // {id,email,name,isAdmin}
let PROF=null;     // {stats,best,pins,anim,catKeys}
let PROG={};       // study progress for the unit pages
let OFFICIAL=[];   // official categories
const isAdmin=()=>!!me&&!!me.isAdmin;

/* Points rules, applied locally (device mode) and as an instant preview (Supabase mode) */
function applyActivity(stats,best,catKeys,kind,a){let pts=0;
 if(kind==='answer'){pts=a.value?P.correctAnswer:0;stats.q++;if(a.value)stats.correct++;stats.testPts+=pts}
 else if(kind==='test'){pts=a.value>=P.goodTestPct?P.goodTestBonus:0;stats.tests++;stats.testPts+=pts}
 else if(kind==='game'){pts=Math.max(0,a.value|0);stats.games++;stats.gamePts+=pts;best[a.game]=Math.max(best[a.game]||0,pts)}
 else if(kind==='category'){if(catKeys.includes(a.cat_key))return 0;pts=a.value;catKeys.push(a.cat_key);stats.cats++;stats.catPts+=pts}
 return pts}

/* ===================== BACKEND 1: Supabase (shared accounts + leaderboard) ===================== */
const CFG=window.GA_SUPABASE||{};
const CLOUD=!!(CFG.url&&CFG.key&&window.supabase&&window.supabase.createClient);
// "Keep me signed in" decides whether the session survives closing the browser.
const keepStore={
 getItem:k=>{try{return sessionStorage.getItem(k)??localStorage.getItem(k)}catch(e){return null}},
 setItem:(k,v)=>{try{(localStorage.getItem('ga:keep')==='0'?sessionStorage:localStorage).setItem(k,v)}catch(e){}},
 removeItem:k=>{try{sessionStorage.removeItem(k);localStorage.removeItem(k)}catch(e){}}};
const setKeep=keep=>{try{localStorage.setItem('ga:keep',keep?'1':'0')}catch(e){}};
const sb=CLOUD?window.supabase.createClient(CFG.url,CFG.key,{auth:{storage:keepStore,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const isNet=e=>!e||/fetch|network|load failed|timeout/i.test(String(e.message||e));
function authMsg(e){const m=String((e&&e.message)||e||'');
 if(/database error saving new user|bcp\.org/i.test(m))return `Grade A accounts need a school email ending in @${GA_CONFIG.domain}.`;
 if(/already registered|already been registered|already exists/i.test(m))return 'That email already has an account. Sign in instead.';
 if(/invalid login credentials/i.test(m))return 'Wrong email or password.';
 if(/email not confirmed/i.test(m))return `Confirm your email first: open the link sent to your @${GA_CONFIG.domain} inbox, then sign in.`;
 if(/rate limit|too many/i.test(m))return 'Too many tries or emails in the last hour. Wait a bit and try again.';
 if(isNet(e))return "Can't reach the Grade A server. Check your internet connection and try again.";
 return m}
const needsUpdate=(e,file)=>/could not find|does not exist|schema cache|not found/i.test(String((e&&e.message)||e||''))?`This needs a database update: run ${file} in Supabase (SQL Editor).`:null;
const sugMsg=e=>needsUpdate(e,'grade-a-update-5.sql')||authMsg(e);
const adminMsg=e=>{const m=String((e&&e.message)||e||'');if(needsUpdate(e,'x'))return needsUpdate(e,'grade-a-update-2.sql');if(/admins only|row-level security|permission denied/i.test(m))return 'Only admins can do that.';return authMsg(e)};
const fromRow=r=>({q:r.q|0,correct:r.correct|0,tests:r.tests|0,testPts:r.test_pts|0,games:r.games|0,gamePts:r.game_pts|0,cats:r.cats|0,catPts:r.cat_pts|0});
const normOfficial=r=>({id:r.id,n:r.name,t:r.terms||[],why:r.why,by:r.by_name,check:{verdict:r.verdict,related:r.related||[],by:r.checked_by}});
const qKey=()=>'ga:queue:'+(me&&me.id);
const Cloud={
 async init(){const {data}=await sb.auth.getSession();if(!data||!data.session)return null;return this._load(data.session.user)},
 async _load(user){
  const [p,d]=await Promise.all([sb.from('profiles').select('*').eq('id',user.id).maybeSingle(),sb.from('user_data').select('prefs,progress').eq('id',user.id).maybeSingle()]);
  if(p.error)throw p.error;
  if(!p.data)throw new Error('This account has no Grade A profile. Make sure supabase-setup.sql was run, then create the account again.');
  const pr=(d.data&&d.data.prefs)||{};
  me={id:user.id,email:user.email,name:p.data.name,isAdmin:!!p.data.is_admin};
  PROF={stats:fromRow(p.data),best:p.data.best||{},pins:pr.pins||{},anim:pr.anim===true,days:Array.isArray(pr.days)?pr.days:[],last:pr.last||null,seenMsgs:pr.seenMsgs||{},catKeys:p.data.cat_keys||[],lastAnn:pr.lastAnn||0,lastSug:pr.lastSug||0};
  PROG=(d.data&&d.data.progress)||{};
  this.flushQueue();return me},
 async signUp({name,email,password,keep}){setKeep(keep);
  const {data,error}=await sb.auth.signUp({email,password,options:{data:{name},emailRedirectTo:location.origin+location.pathname}});
  if(error)throw new Error(authMsg(error));
  if(data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0)throw new Error('That email already has an account. Sign in instead.');
  if(!data.session)return{confirm:true};
  return{user:await this._load(data.user)}},
 async signIn({email,password,keep}){setKeep(keep);const {data,error}=await sb.auth.signInWithPassword({email,password});if(error)throw new Error(authMsg(error));return this._load(data.user)},
 async signOut(){try{await this.saveProgress.now()}catch(e){}await sb.auth.signOut()},
 async deleteAccount(pw){
  const {error}=await sb.auth.signInWithPassword({email:me.email,password:pw});
  if(error)throw new Error(/invalid login/i.test(error.message)?'Wrong password. Your account was not deleted.':authMsg(error));
  const r=await sb.rpc('delete_my_account');if(r.error)throw new Error('Could not delete the account: '+authMsg(r.error));
  LS.del(qKey());await sb.auth.signOut({scope:'local'})},
 savePrefs:debounce(()=>sb.from('user_data').update({prefs:{pins:PROF.pins,anim:PROF.anim,lastAnn:PROF.lastAnn||0,lastSug:PROF.lastSug||0,days:PROF.days||[],last:PROF.last||null,seenMsgs:PROF.seenMsgs||{}},updated_at:new Date().toISOString()}).eq('id',me.id).then(r=>{if(r.error)console.warn(r.error)}),600),
 saveProgress:debounce(()=>sb.from('user_data').update({progress:PROG,updated_at:new Date().toISOString()}).eq('id',me.id).then(r=>{if(r.error)console.warn(r.error)}),1200),
 async record(kind,a){const args={kind,value:a.value|0,game:a.game||null,cat_key:a.cat_key||null};
  try{const r=await sb.rpc('record_activity',args);if(r.error){if(isNet(r.error))this.queue(args);else console.warn('Grade A points:',r.error.message)}else if(r.data&&r.data.limited)this.resync()}catch(e){this.queue(args)}},
 resync:debounce(async()=>{const p=await sb.from('profiles').select('*').eq('id',me.id).maybeSingle();if(p.data&&PROF){PROF.stats=fromRow(p.data);PROF.best=p.data.best||{};boardCache=null}},1500),
 queue(args){const q=LS.get(qKey(),[]);q.push(args);LS.set(qKey(),q.slice(-500))},
 async flushQueue(){const q=LS.get(qKey(),[]);if(!q.length)return;LS.set(qKey(),[]);for(const args of q){try{const r=await sb.rpc('record_activity',args);if(r.error&&isNet(r.error)){this.queue(args)}}catch(e){this.queue(args)}}},
 async leaderboard(){const {data,error}=await sb.from('profiles').select('id,name,q,correct,tests,test_pts,games,game_pts,cats,cat_pts,total,best').order('total',{ascending:false}).limit(1000);if(error)throw error;return data.map(r=>({id:r.id,name:r.name,s:fromRow(r),best:r.best||{}}))},
 async officialList(){const {data,error}=await sb.from('official_categories').select('*').order('created_at');if(error)throw error;return (data||[]).map(normOfficial)},
 async officialAdd(c){const {error}=await sb.from('official_categories').insert({name:c.n,terms:c.t,why:c.why,verdict:c.check.verdict,related:c.check.related||[],checked_by:c.check.by,by_name:me.name});if(error)throw new Error(authMsg(error))},
 async officialRemove(id){const {error}=await sb.from('official_categories').delete().eq('id',id);if(error)throw new Error(authMsg(error))},
 async adminOverview(){const r=await sb.rpc('admin_overview');if(r.error)throw new Error(adminMsg(r.error));return r.data||{users:[],pending:[]}},
 async setAdmin(email,make){const r=await sb.rpc('set_admin',{target_email:email,make});if(r.error)throw new Error(adminMsg(r.error));return r.data},
 async annList(){const {data,error}=await sb.from('announcements').select('id,title,body,by_name,created_at').order('created_at',{ascending:false}).limit(50);if(error)throw new Error(adminMsg(error));return data||[]},
 async annSend(title,body){const {error}=await sb.from('announcements').insert({title,body,by_name:me.name});if(error)throw new Error(adminMsg(error))},
 async annDelete(id){const {error}=await sb.from('announcements').delete().eq('id',id);if(error)throw new Error(adminMsg(error))},
 async gameSettings(){const {data,error}=await sb.from('game_settings').select('game_id,enabled');if(error)throw new Error(adminMsg(error));return data||[]},
 async setGame(id,enabled){const {error}=await sb.from('game_settings').upsert({game_id:id,enabled,updated_at:new Date().toISOString()},{onConflict:'game_id'});if(error)throw new Error(adminMsg(error))},
 async sugMine(){const {data,error}=await sb.from('suggestions').select('*').eq('created_by',me.id).order('created_at',{ascending:false});if(error)throw new Error(sugMsg(error));return data||[]},
 async sugByStatus(st){const {data,error}=await sb.from('suggestions').select('*').eq('status',st).order('created_at',{ascending:false}).limit(300);if(error)throw new Error(sugMsg(error));return data||[]},
 async sugAdd(kind,title,data){const {error}=await sb.from('suggestions').insert({kind,title,data});if(error)throw new Error(sugMsg(error))},
 async sugReview(id,status,note){const r=await sb.rpc('review_suggestion',{sid:+id,new_status:status,note:note||null});if(r.error)throw new Error(sugMsg(r.error))},
 async sugDelete(id){const {error}=await sb.from('suggestions').delete().eq('id',id);if(error)throw new Error(sugMsg(error))},
 async approved(){const {data,error}=await sb.from('suggestions').select('id,kind,title,data').eq('status','approved');if(error)throw error;return data||[]},
 async resetPassword(email){const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});if(error)throw new Error(authMsg(error))},
 async updatePassword(pw){const {error}=await sb.auth.updateUser({password:pw});if(error)throw new Error(authMsg(error))}
};
if(CLOUD){
 addEventListener('online',()=>{if(me)Cloud.flushQueue()});
 addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&me){try{Cloud.saveProgress.now();Cloud.savePrefs.now()}catch(e){}}});
 addEventListener('pagehide',()=>{if(me){try{Cloud.saveProgress.now();Cloud.savePrefs.now()}catch(e){}}});
}

/* ===================== BACKEND 2: device only (used until Supabase is connected) ===================== */
const getUsers=()=>LS.get('ga:users',{}),putUsers=u=>LS.set('ga:users',u);
async function hashPw(pw,salt,scheme){
 if(scheme!=='f1'&&hasSubtle()){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:120000},k,256);
  return 'p2$'+hex(bits);
 }
 let h1=0x811c9dc5|0,h2=0x1b873593|0;const s=salt+'|'+pw;
 for(let r=0;r<20000;r++)for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,16777619);h2=Math.imul(h2^(c+r),-2048144789)^(h1>>>13)}
 return 'f1$'+(h1>>>0).toString(16).padStart(8,'0')+(h2>>>0).toString(16).padStart(8,'0');
}
async function checkLocalPw(r,pw){const scheme=r.hash.split('$')[0];if(scheme==='p2'&&!hasSubtle())throw new Error('Open Grade A from its https link to do this.');return (await hashPw(pw,r.salt,scheme))===r.hash}
const Local={
 async init(){const s=LS.get('ga:session',null)||SS.get('ga:session');const u=s&&getUsers()[s.email];return u?this._load(u):null},
 _load(u){me={id:u.email,email:u.email,name:u.name,isAdmin:Local.isAdminEmail(u.email)};
  PROF={stats:statsOf(u),best:u.best||{},pins:u.pins||{},anim:u.anim===true,days:u.days||[],last:u.last||null,seenMsgs:u.seenMsgs||{},catKeys:u.catKeys||[],lastAnn:u.lastAnn||0,lastSug:u.lastSug||0};
  PROG=LS.get('ga:u:'+u.email+':progress',null)||{};return me},
 _session(email,keep){LS.del('ga:session');SS.del('ga:session');(keep?LS:SS).set('ga:session',{email})},
 async signUp({name,email,password,keep}){const u=getUsers();if(u[email])throw new Error('That email already has an account on this device. Sign in instead.');
  const salt=randHex(),hash=await hashPw(password,salt);
  u[email]={email,name:name.slice(0,40),salt,hash,created:Date.now(),stats:blankStats(),pins:{},best:{},catKeys:[]};putUsers(u);this._session(email,keep);return{user:this._load(u[email])}},
 async signIn({email,password,keep}){const r=getUsers()[email];if(!r)throw new Error('No Grade A account for that email on this device yet. Tap "Create account" first.');
  if(!(await checkLocalPw(r,password)))throw new Error('Wrong email or password.');this._session(email,keep);return this._load(r)},
 async signOut(){LS.del('ga:session');SS.del('ga:session')},
 async deleteAccount(pw){const r=getUsers()[me.email];if(!r||!(await checkLocalPw(r,pw)))throw new Error('Wrong password. Your account was not deleted.');
  const u=getUsers();delete u[me.email];putUsers(u);LS.del('ga:u:'+me.email+':progress');await this.signOut()},
 savePrefs(){const u=getUsers(),r=u[me.email];if(!r)return;r.pins=PROF.pins;r.anim=PROF.anim;r.days=PROF.days||[];r.last=PROF.last||null;r.seenMsgs=PROF.seenMsgs||{};r.lastAnn=PROF.lastAnn||0;r.lastSug=PROF.lastSug||0;putUsers(u)},
 _admins(){return LS.get('ga:adminList',[])},
 isAdminEmail(e){return GA_CONFIG.admins.map(norm).includes(e)||this._admins().includes(e)},
 async adminOverview(){const U=getUsers();return{users:Object.values(U).map(r=>{const s=statsOf(r);return{id:r.email,email:r.email,name:r.name,is_admin:this.isAdminEmail(r.email),total:totalOf(s),q:s.q,games:s.games,cats:s.cats,created_at:new Date(r.created||Date.now()).toISOString()}}),pending:this._admins().filter(e=>!U[e]).map(e=>({email:e}))}},
 async setAdmin(email,make){const e=norm(email);if(!EMAIL_RE.test(e))throw new Error(`Admins need an @${GA_CONFIG.domain} email, because only @${GA_CONFIG.domain} emails can have Grade A accounts.`);const L=this._admins(),U=getUsers();
  if(make){if(!L.includes(e))L.push(e);LS.set('ga:adminList',L);return U[e]?'added':'invited'}
  if(GA_CONFIG.admins.map(norm).includes(e))throw new Error('This admin is listed in GA_CONFIG.admins in index.html. Remove them there.');
  if(U[e]&&this.isAdminEmail(e)&&!Object.keys(U).some(x=>x!==e&&this.isAdminEmail(x)))throw new Error('Grade A needs at least one admin. Add another admin before removing this one.');
  LS.set('ga:adminList',L.filter(x=>x!==e));return 'removed'},
 async annList(){return LS.get('ga:ann',[]).slice().sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))},
 async annSend(title,body){const L=LS.get('ga:ann',[]);L.push({id:Date.now(),title,body,by_name:me.name,created_at:new Date().toISOString()});LS.set('ga:ann',L)},
 async annDelete(id){LS.set('ga:ann',LS.get('ga:ann',[]).filter(a=>String(a.id)!==String(id)))},
 async gameSettings(){return Object.entries(LS.get('ga:games',{})).map(([game_id,enabled])=>({game_id,enabled}))},
 async setGame(id,enabled){const m=LS.get('ga:games',{});m[id]=enabled;LS.set('ga:games',m)},
 _sugs(){return LS.get('ga:sugs',[])},
 async sugMine(){return this._sugs().filter(s=>s.created_by===me.id).reverse()},
 async sugByStatus(st){return this._sugs().filter(s=>s.status===st).reverse()},
 async sugAdd(kind,title,data){const L=this._sugs();if(L.filter(s=>s.created_by===me.id&&s.status==='pending').length>=25)throw new Error('You have 25 suggestions waiting for review. Wait for an admin to go through them first.');L.push({id:Date.now(),kind,title,data,status:'pending',by_name:me.name,created_by:me.id,created_at:new Date().toISOString()});LS.set('ga:sugs',L)},
 async sugReview(id,status,note){const L=this._sugs(),x=L.find(y=>String(y.id)===String(id));if(!x)throw new Error('That suggestion no longer exists.');x.status=status;x.admin_note=note||null;x.reviewed_at=new Date().toISOString();LS.set('ga:sugs',L)},
 async sugDelete(id){LS.set('ga:sugs',this._sugs().filter(y=>String(y.id)!==String(id)))},
 async approved(){return this._sugs().filter(s=>s.status==='approved')},
 saveProgress:Object.assign(()=>{LS.set('ga:u:'+me.email+':progress',PROG)},{now(){LS.set('ga:u:'+me.email+':progress',PROG)}}),
 async record(kind,a){const u=getUsers(),r=u[me.email];if(!r)return;r.stats=statsOf(r);r.best=r.best||{};r.catKeys=r.catKeys||[];applyActivity(r.stats,r.best,r.catKeys,kind,a);putUsers(u)},
 async leaderboard(){return Object.values(getUsers()).map(r=>({id:r.email,name:r.name,s:statsOf(r),best:r.best||{}}))},
 async officialList(){return LS.get('ga:official',[])},
 async officialAdd(c){const L=LS.get('ga:official',[]);L.push(Object.assign({},c,{id:Date.now(),by:me.name}));LS.set('ga:official',L)},
 async officialRemove(id){LS.set('ga:official',LS.get('ga:official',[]).filter(c=>String(c.id)!==String(id)))},
 resetPassword:null,async updatePassword(pw){const u=getUsers(),r=u[me.email];if(!r)throw new Error('Sign in first.');const salt=randHex(),hash=await hashPw(pw,salt);r.salt=salt;r.hash=hash;putUsers(u)}
};
const B=CLOUD?Cloud:Local;

/* ---------- points ---------- */
function record(kind,a){if(!me||!PROF)return 0;const pts=applyActivity(PROF.stats,PROF.best,PROF.catKeys,kind,a);boardCache=null;B.record(kind,a);return pts}
window.addEventListener('ga:stat',e=>{const d=e.detail||{};
 if(d.k==='q'){const pts=record('answer',{value:d.ok?1:0});if(pts)toast(`+${pts} points · practice test`)}
 if(d.k==='test'){const pct=d.total?Math.round(d.right/d.total*100):0;const pts=record('test',{value:pct});if(pts)setTimeout(()=>toast(`+${pts} bonus · ${pct}% on the test`),900)}
});
function awardCategory(terms,verdict){const cat_key=terms.map(t=>keyName(t)).sort().join('|').slice(0,2000);
 const pts=record('category',{value:verdict==='overlap'?P.categoryOverlap:P.category,cat_key});if(pts)toast(`+${pts} points · new category`);return pts}

/* per-user study progress (seen questions, flashcards, categories...) */
function userStore(){return{get(k,d){return Object.prototype.hasOwnProperty.call(PROG,k)?PROG[k]:d},set(k,v){PROG[k]=v;B.saveProgress()}}}
const LEGACY=['apushKnown','apushSeen','apushMissed','apushGen','apushTermsKnown','apushCats','apushDone'];
function migrateLegacy(){
 if(LS.get('ga:legacyClaimed',null))return;
 if(!LEGACY.some(k=>localStorage.getItem(k)!==null)){LS.set('ga:legacyClaimed','none');return}
 if(Object.keys(PROG).length)return;
 LEGACY.forEach(k=>{const v=LS.get(k,undefined);if(v!==undefined)PROG[k]=v});
 LS.set('ga:legacyClaimed',me.email);B.saveProgress();
}

/* ---------- auth screen ---------- */
function authTab(w){$$('.ga-tabs [role=tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===w)));$('#fSignIn').hidden=w!=='in';$('#fSignUp').hidden=w!=='up';$('#fForgot').hidden=true;['#siErr','#suErr','#fgErr'].forEach(s=>{$(s).textContent='';$(s).classList.remove('ok')});(w==='in'?$('#siEmail'):$('#suName')).focus()}
$$('.ga-tabs [role=tab]').forEach(b=>b.addEventListener('click',()=>authTab(b.dataset.tab)));
$$('.ga-peek').forEach(b=>b.addEventListener('click',()=>{const i=b.previousElementSibling;const s=i.type==='password';i.type=s?'text':'password';b.textContent=s?'Hide':'Show';b.setAttribute('aria-label',s?'Hide password':'Show password')}));
const fail=(el,m)=>{el.classList.remove('ok');el.textContent=m;return false};
const note=(el,m)=>{el.classList.add('ok');el.textContent=m};
async function busy(btn,label,fn){const t=btn.textContent;btn.disabled=true;btn.textContent=label;try{return await fn()}finally{btn.disabled=false;btn.textContent=t}}
async function offerSave(email,pw,name){try{if(window.PasswordCredential&&navigator.credentials){await navigator.credentials.store(new PasswordCredential({id:email,password:pw,name:name||email}))}}catch(e){}}
$('#fSignUp').addEventListener('submit',async e=>{e.preventDefault();const err=$('#suErr');err.textContent='';
 const name=$('#suName').value.trim(),email=norm($('#suEmail').value),pw=$('#suPw').value,pw2=$('#suPw2').value;
 if(!name)return fail(err,'Add a name for the leaderboard.');
 if(name.length>40)return fail(err,'Keep your name to 40 characters or fewer.');
 if(!EMAIL_RE.test(email))return fail(err,`Use your school email. It has to end in @${GA_CONFIG.domain}.`);
 if(pw.length<8)return fail(err,'Use at least 8 characters for your password.');
 if(pw!==pw2)return fail(err,"The two passwords don't match.");
 let res;try{res=await busy(e.submitter||$('#fSignUp .ga-go'),'Creating account…',()=>B.signUp({name,email,password:pw,keep:$('#suKeep').checked}))}catch(x){return fail(err,x.message)}
 await offerSave(email,pw,name);
 if(res.confirm){authTab('in');$('#siEmail').value=email;note($('#siErr'),`Almost done. We sent a confirmation link to ${email}. Open it, then sign in here.`);return}
 afterSignIn();
});
$('#fSignIn').addEventListener('submit',async e=>{e.preventDefault();const err=$('#siErr');err.textContent='';
 const email=norm($('#siEmail').value),pw=$('#siPw').value;
 if(!EMAIL_RE.test(email))return fail(err,`Use your school email. It has to end in @${GA_CONFIG.domain}.`);
 if(!pw)return fail(err,'Enter your password.');
 try{await busy(e.submitter||$('#fSignIn .ga-go'),'Signing in…',()=>B.signIn({email,password:pw,keep:$('#siKeep').checked}))}catch(x){return fail(err,x.message)}
 await offerSave(email,pw,me.name);afterSignIn();
});
/* forgot password (Supabase only) */
$('#gaForgotBtn').hidden=!B.resetPassword;
$('#gaForgotBtn').addEventListener('click',()=>{$('#fSignIn').hidden=true;$('#fForgot').hidden=false;$('#fgEmail').value=$('#siEmail').value;$('#fgErr').textContent='';$('#fgEmail').focus()});
$('#fgBack').addEventListener('click',()=>authTab('in'));
$('#fForgot').addEventListener('submit',async e=>{e.preventDefault();const err=$('#fgErr'),email=norm($('#fgEmail').value);
 if(!EMAIL_RE.test(email))return fail(err,`Use your school email. It has to end in @${GA_CONFIG.domain}.`);
 try{await busy(e.submitter||$('#fForgot .ga-go'),'Sending…',()=>B.resetPassword(email));note(err,`If ${email} has a Grade A account, a link to set a new password is on its way. Check your inbox and spam folder.`)}catch(x){fail(err,x.message)}});
/* set a new password after following the email link */
const recDlg=$('#gaRecDlg');
function openRecovery(){$('#recPw').value='';$('#recPw2').value='';$('#recErr').textContent='';if(!recDlg.open)recDlg.showModal();$('#recPw').focus()}
$('#fRecover').addEventListener('submit',async e=>{e.preventDefault();const err=$('#recErr'),pw=$('#recPw').value;
 if(pw.length<8)return fail(err,'Use at least 8 characters.');if(pw!==$('#recPw2').value)return fail(err,"The two passwords don't match.");
 try{await busy(e.submitter||$('#fRecover .ga-danger'),'Saving…',()=>B.updatePassword(pw));recDlg.close();toast('New password saved');const {data}=await sb.auth.getSession();if(data.session){await Cloud._load(data.session.user);afterSignIn()}}catch(x){fail(err,x.message)}});
if(CLOUD)sb.auth.onAuthStateChange(ev=>{if(ev==='PASSWORD_RECOVERY')setTimeout(openRecovery,0)});
async function loadOfficial(){try{OFFICIAL=await B.officialList()}catch(e){OFFICIAL=[]}}
async function afterSignIn(){['#siPw','#suPw','#suPw2'].forEach(s=>$(s).value='');migrateLegacy();await loadShared();show('home')}
$('#gaSignOut').addEventListener('click',async()=>{try{await B.signOut()}catch(e){}location.reload()});

/* ---------- delete account ---------- */
const delDlg=$('#gaDelDlg');
$('#gaDelOpen').addEventListener('click',()=>{if(!me)return;closeMenus();$('#gaDelWho').textContent=me.email;$('#delPw').value='';$('#delPw').type='password';$('#delErr').textContent='';delDlg.showModal();$('#delPw').focus()});
$('#gaDelCancel').addEventListener('click',()=>delDlg.close());
$('#fDelete').addEventListener('submit',async e=>{e.preventDefault();const err=$('#delErr');err.textContent='';
 const pw=$('#delPw').value;if(!pw)return fail(err,'Enter your password to confirm.');
 const email=me.email;
 try{await busy($('#fDelete .ga-danger'),'Deleting…',()=>B.deleteAccount(pw))}catch(x){return fail(err,x.message)}
 SS.set('ga:flash',`The account for ${email} was deleted. If your browser saved its password, you can remove it in the browser's password settings.`);
 location.reload()});

/* ---------- page animation setting ---------- */
const animOn=()=>!!PROF&&PROF.anim===true;
function drawAnimBtn(){$('#gaAnimBtn').textContent='Page animations: '+(animOn()?'On':'Off')}
$('#gaAnimBtn').addEventListener('click',()=>{if(!PROF)return;PROF.anim=!animOn();B.savePrefs();drawAnimBtn();toast(animOn()?'Page animations on':'Page animations off')});

/* ---------- views ---------- */
const COURSES=[{id:'apush',big:'APUSH',name:'AP U.S. History',crumb:'AP U.S. History',desc:'Unit 5 · Sectional crisis, Civil War, Reconstruction & the West',lead:'Pick a unit. Each unit has notes, key terms, the timeline, games and a practice test.',view:'course'},
 {id:'bio',big:'Biology',name:'CP Biology',crumb:'Biology',desc:'7 units · Intro to Biology, Evolution, Chemistry, Cells, Cell Processes, Genetics, Ecology',lead:'Pick a unit. Each unit has notes, key terms, flashcards, a practice test and seven games.',view:'course'}];
const UNITS={apush:[{id:'u5',big:'Unit 5',name:'1844–1890',desc:'Sectional crisis, Civil War, Reconstruction and the West',view:'unit'}],
 bio:((window.BIO&&window.BIO.units)||[]).map(u=>({id:'bio-'+u.id,big:'Unit '+u.num,name:u.name,desc:u.desc,view:'bunit'}))};
COURSES.push({id:'rhet',big:'Rhetoric',name:'Rhetoric',crumb:'Rhetoric',desc:'Debate & speech · Drills, practice rounds, flows, cards, extemp',lead:'',view:'rhet'});
const VIEWS=['auth','home','course','unit','bunit','rhet','people','group','call','admin','suggest'];
let cur='auth',curCourse='apush';
const courseOf=id=>COURSES.find(c=>c.id===id)||COURSES[0];
function gaState(){return{ga:cur,sec:cur==='unit'?curSec:cur==='bunit'?bioSec:cur==='rhet'?rhSec:null,course:curCourse,unit:cur==='bunit'&&curBio?'bio-'+curBio.id:null,group:(cur==='group'||cur==='call')?curGroup:null}}
function show(v,o={}){
 if(v!=='auth'&&!me)v='auth';
 if(v==='admin'&&!isAdmin())v='home';
 const prev=cur;cur=v;VIEWS.forEach(x=>$('#v-'+x).hidden=x!==v);$('#gaTop').hidden=v==='auth';document.body.dataset.view=v;
 if(v!=='unit'&&v!=='bunit')stopGame();
 if(v!=='call'){if(typeof CALL!=='undefined'&&CALL)callLeave();previewStop();stopPeek()}
 if(v!=='group')stopGroupLive();
 if(v!=='rhet')timerStopAll();
 if(v==='group'||v==='call')curGroup=o.group||curGroup;
 if(v==='home')drawHome();if(v==='course')drawCourse();if(v==='admin')drawAdmin();if(v==='suggest')drawSuggest();if(v==='people')drawPeople();if(v==='group')enterGroup(curGroup);
 if(v==='call'){$('#callBody').innerHTML='<p class="ga-lead">Loading…</p>';(SOC&&!SOC.error?Promise.resolve():loadSocial()).then(()=>{if(cur==='call')drawCallLobby(curGroup)})}
 renderTop(v);closeMenus();closePanel();
 document.title={auth:'Grade A',home:'Grade A',course:courseOf(curCourse).name+' · Grade A',unit:'APUSH Unit 5 · Grade A',bunit:'Biology · Grade A',rhet:'Rhetoric · Grade A',people:'Friends & study groups · Grade A',group:'Study group · Grade A',call:'Call · Grade A',admin:'Admin · Grade A',suggest:'Suggest something · Grade A'}[v];
 if(v==='unit'){curCourse='apush';enterUnit();openSec(o.sec||'tl',{push:false,anim:o.anim!==false&&prev!=='unit'})}
 if(v==='bunit')enterBio(o.unit,o.sec,{anim:o.anim!==false&&!(prev==='bunit'&&curBio&&o.unit==='bio-'+curBio.id)});
 if(v==='rhet')enterRhet(o.sec,{anim:o.anim!==false&&prev!=='rhet'});
 renderTop(v);
 if(o.push!==false)history.pushState(gaState(),'',location.pathname+location.search);
 if(o.to)requestAnimationFrame(()=>{const t=document.getElementById(o.to);if(t)t.scrollIntoView({block:'start'})});else if(v!=='unit')window.scrollTo(0,0);
 if(v==='auth')setTimeout(()=>$('#siEmail').focus(),0);
}
window.addEventListener('popstate',e=>{const st=e.state||{};if(!me){show('auth',{push:false});return}
 if(st.course)curCourse=st.course;
 if(st.ga==='unit'&&cur==='unit'){openSec(st.sec||'tl',{push:false,anim:false});return}
 if(st.ga==='bunit'&&cur==='bunit'&&curBio&&st.unit==='bio-'+curBio.id){openBio(st.sec||'notes',{push:false,anim:false});return}
 if(st.ga==='rhet'&&cur==='rhet'){openRhet(st.sec||'bible',{push:false,anim:false});return}
 if(st.ga)show(st.ga,{push:false,sec:st.sec,unit:st.unit,group:st.group,anim:false})});
function go(t){if(t==='board'){if(cur==='unit'){openSec('lb');return}if(cur==='bunit'){openBio('lb');return}show('course',{to:'board'});return}show(t)}
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){e.preventDefault();go(g.dataset.go)}});

function renderTop(v){
 if(!me)return;
 const parts=v==='admin'?[['home','Home'],[null,'Admin page']]:v==='suggest'?[['home','Home'],[null,'Suggest something']]:v==='course'?[['home','Home'],[null,courseOf(curCourse).crumb]]:v==='unit'?[['home','Home'],['course','AP U.S. History'],[null,'Unit 5']]:v==='bunit'?[['home','Home'],['course','Biology'],[null,'Unit '+(curBio?curBio.num:'')]]:v==='rhet'?[['home','Home'],[null,'Rhetoric']]:v==='people'?[['home','Home'],[null,'Friends & groups']]:v==='group'?[['home','Home'],['people','Friends & groups'],[null,(grp()||{}).name||'Study group']]:v==='call'?[['home','Home'],['group',(grp()||{}).name||'Study group'],[null,'Call']]:[];
 $('#gaCrumbs').innerHTML=parts.map((p,i)=>(i?'<span aria-hidden="true">›</span>':'')+(p[0]?`<button data-go="${p[0]}">${esc(p[1])}</button>`:`<b aria-current="page">${esc(p[1])}</b>`)).join('');
 $('#gaHomeBtn').hidden=v==='home';
 $('#gaAdminBtn').hidden=!isAdmin();$('#homeAdminBtn').hidden=!isAdmin();if(isAdmin())drawAdminBadge();
 $('#gaAv').textContent=(me.name||me.email).trim().charAt(0).toUpperCase();
 $('#gaNm').textContent=me.name;
 $('#gaWho').innerHTML=`<b>${esc(me.name)}${isAdmin()?'<span class="ga-badge">Admin</span>':''}</b>${esc(me.email)}`;
 drawAnimBtn();
}

/* ---------- menus ---------- */
function closeMenus(){$$('.ga-menu').forEach(m=>m.hidden=true);$$('.ga-dots,#gaUser,#gaBell').forEach(b=>b.setAttribute('aria-expanded','false'))}
function toggleMenu(btn,menu){const open=menu.hidden;closeMenus();menu.hidden=!open;btn.setAttribute('aria-expanded',String(open));if(open){const f=menu.querySelector('button');f&&f.focus()}}
$('#gaUser').addEventListener('click',e=>{e.stopPropagation();closePanel();toggleMenu($('#gaUser'),$('#gaUserMenu'))});
document.addEventListener('click',e=>{
 const dots=e.target.closest('.ga-dots');
 if(dots){e.stopPropagation();toggleMenu(dots,dots.nextElementSibling);return}
 const act=e.target.closest('.ga-card .ga-menu [data-act]');
 if(act){const c=act.closest('.ga-card');if(act.dataset.act==='pin')togglePin(c.dataset.kind,c.dataset.id);else openItem(c.dataset.kind,c.dataset.id);return}
 const op=e.target.closest('.ga-open');if(op){const c=op.closest('.ga-card');openItem(c.dataset.kind,c.dataset.id);return}
 const to=e.target.closest('[data-to]');if(to){openSec(to.dataset.to);return}
 const grp=e.target.closest('[data-group]');if(grp){togglePanel(grp.dataset.group);return}
 if(!e.target.closest('.ga-menu'))closeMenus();
 if(!e.target.closest('.ga-npanel'))closePanel();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#gaNPanel').hidden){const b=$(`[data-group="${openGroup}"]`);closePanel();b&&b.focus();return}const open=$$('.ga-menu').find(m=>!m.hidden);if(open){const b=open.previousElementSibling;closeMenus();b&&b.focus()}}});

/* ---------- course + unit boxes with pinning ---------- */
const PIN_SVG='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15 3l6 6-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>';
const DOTS_SVG='<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="19" r="2.2"/></svg>';
const pins=()=>(PROF&&PROF.pins)||{};
const isPinned=(k,id)=>!!pins()[k+':'+id];
function togglePin(k,id){if(!PROF)return;PROF.pins=PROF.pins||{};const key=k+':'+id;if(PROF.pins[key])delete PROF.pins[key];else PROF.pins[key]=Date.now();B.savePrefs();if(cur==='home')drawHome();else drawCourse();const b=document.querySelector(`.ga-card[data-kind="${k}"][data-id="${id}"] .ga-dots`);b&&b.focus()}
function openItem(k,id){if(k==='course'&&id==='rhet'){show('rhet');return}if(k==='course'){curCourse=id;show('course')}else if(String(id).startsWith('bio-'))show('bunit',{unit:id});else show('unit')}
function cardsHTML(list,kind){const p=pins();const L=list.map((it,i)=>({it,i,pt:p[kind+':'+it.id]||0})).sort((a,b)=>(b.pt-a.pt)||(a.i-b.i));
 return L.map(({it})=>{const pn=isPinned(kind,it.id);return `<div class="ga-card" data-kind="${kind}" data-id="${it.id}">
 <button class="ga-open" aria-label="Open ${esc(it.name)}"><span class="deco"></span>${pn?`<span class="ga-pinmark">${PIN_SVG}Pinned</span>`:''}<span class="big">${esc(it.big)}</span><span class="nm">${esc(it.name)}</span><span class="ds">${esc(it.desc)}</span></button>
 <button class="ga-dots" aria-haspopup="menu" aria-expanded="false" aria-label="More options for ${esc(it.name)}">${DOTS_SVG}</button>
 <div class="ga-menu" role="menu" hidden><button role="menuitem" data-act="pin">${pn?'Unpin':'Pin to top'}</button><button role="menuitem" data-act="open">Open</button></div></div>`}).join('')}

/* ---------- leaderboard (shared by everyone once Supabase is connected) ---------- */
const LB_TABS=[['all','Overall'],['tests','Practice tests'],['games','Games'],['cats','Categories']];
let boardCache=null;
async function getBoard(){
 if(boardCache&&Date.now()-boardCache.t<15000)return boardCache.rows;
 const rows=await B.leaderboard();
 const mine=rows.find(r=>r.id===me.id);   // your own numbers update instantly, before the server catches up
 if(mine&&PROF){mine.s=Object.assign({},PROF.stats);mine.best=Object.assign({},PROF.best)}
 else if(!mine&&PROF)rows.push({id:me.id,name:me.name,s:Object.assign({},PROF.stats),best:Object.assign({},PROF.best)});
 boardCache={t:Date.now(),rows};return rows;
}
function ranking(tab,rows){
 const m=s=>tab==='tests'?s.testPts:tab==='games'?s.gamePts:tab==='cats'?s.catPts:totalOf(s);
 return rows.map(r=>({id:r.id,name:r.name,s:r.s,best:Math.max(0,...Object.values(r.best||{}).map(Number)),total:totalOf(r.s),v:m(r.s)}))
  .sort((a,b)=>b.v-a.v||b.total-a.total||String(a.name).localeCompare(b.name));
}
async function renderBoard(box){
 const tab=box.dataset.tab||'all';
 if(!box.querySelector('table'))box.innerHTML='<p class="lb-how">Loading the leaderboard…</p>';
 let rows;try{rows=await getBoard()}catch(e){box.innerHTML=`<p class="lb-how">Can't load the leaderboard right now. ${esc(CLOUD?authMsg(e):'')}</p><button class="btn" data-retry>Try again</button>`;box.querySelector('[data-retry]').onclick=()=>{boardCache=null;renderBoard(box)};return}
 const R=ranking(tab,rows);
 const cols={all:['Practice tests','Games','Categories','Total'],tests:['Questions','Accuracy','Tests finished','Points'],games:['Games played','Best game','Points'],cats:['Categories made','Points']}[tab];
 const cells=x=>({all:[x.s.testPts,x.s.gamePts,x.s.catPts,`<b>${x.total}</b>`],tests:[x.s.q,x.s.q?Math.round(x.s.correct/x.s.q*100)+'%':'–',x.s.tests,`<b>${x.s.testPts}</b>`],games:[x.s.games,x.best,`<b>${x.s.gamePts}</b>`],cats:[x.s.cats,`<b>${x.s.catPts}</b>`]})[tab];
 const how={all:'Total = practice test points + game points + category points.',tests:`${P.correctAnswer} points for every practice question you get right, plus a ${P.goodTestBonus}-point bonus for finishing a test with ${P.goodTestPct}% or better.`,games:'The points you score in the arcade games. Fast, accurate streaks score the most.',cats:`${P.category} points for each new category whose explanation passes the relevance check (${P.categoryOverlap} if it overlaps an existing one).`}[tab];
 const who=CLOUD?`${R.length} student${R.length===1?'':'s'} on Grade A.`:'Only accounts made on this device are shown.';
 box.innerHTML=`<div class="lb-tabs" role="tablist" aria-label="Leaderboard type">${LB_TABS.map(([k,l])=>`<button role="tab" aria-selected="${k===tab}" data-lb="${k}">${l}</button>`).join('')}</div><p class="lb-how">${esc(how)} ${esc(who)}</p>
 <div class="ref ga-board"><table class="stack"><thead><tr><th>Rank</th><th>Student</th>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${R.map((x,i)=>`<tr class="${x.id===me.id?'ga-me':''}"><td><span class="ga-rk ${i<3&&x.v>0?'r'+(i+1):''}">${i+1}</span></td><td>${esc(x.name)}${x.id===me.id?' (you)':''}</td>${cells(x).map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
 <div class="gm-row" style="margin-top:10px"><button class="btn" data-refresh>Refresh</button></div>`;
 box.querySelectorAll('[data-lb]').forEach(b=>b.onclick=()=>{box.dataset.tab=b.dataset.lb;renderBoard(box).then(()=>{const f=box.querySelector(`[data-lb="${b.dataset.lb}"]`);f&&f.focus()})});
 box.querySelector('[data-refresh]').onclick=()=>{boardCache=null;renderBoard(box)};
}
function drawHome(){
 if(!PROF)return;const s=PROF.stats;
 $('#homeHi').textContent=`Hi, ${String(me.name).split(' ')[0]}`;
 $('#homeStats').innerHTML=`<div><b>${totalOf(s)}</b>Total points</div><div><b id="homeRank">#…</b><span id="homeRankOf">Your rank</span></div><div><b>${s.testPts}</b>Practice test points</div><div><b>${s.gamePts}</b>Game points</div><div><b>${s.catPts}</b>Category points</div>`;
 $('#courseGrid').innerHTML=cardsHTML(COURSES,'course');
 if(CLOUD)loadSocial();
 getBoard().then(rows=>{const R=ranking('all',rows),pos=R.findIndex(x=>x.id===me.id)+1;const a=$('#homeRank'),b=$('#homeRankOf');if(a){a.textContent='#'+pos;b.textContent=`Rank of ${R.length}`}}).catch(()=>{const a=$('#homeRank');if(a)a.textContent='–'});
}
function drawCourse(){const c=courseOf(curCourse);$('#crsTitle').textContent=c.name;$('#crsLead').textContent=c.lead;$('#unitGrid').innerHTML=cardsHTML(UNITS[c.id]||[],'unit');renderBoard($('#boardBox'))}

/* ---------- unit: separate pages under grouped menu ---------- */
const GROUPS=[
 {id:'notes',label:'Notes',c:'#c8a24a',items:[['big','Big picture','The whole unit in five minutes'],['ch12','Ch 12 · Sectional crisis','1844–1861'],['ch13','Ch 13 · Civil War','1861–1865'],['ch14','Ch 14 · Reconstruction','1865–1877'],['west','The West','1850–1890']]},
 {id:'ref',label:'Terms & tables',c:'#e0485c',items:[['terms','Key terms','Every term, tick what you know'],['ttl','Terms timeline','Every term in date order'],['laws','Laws & amendments','Every law, plan and compromise'],['elections','Elections','1844 to 1876'],['courts','Court cases','Supreme Court rulings'],['battles','Battles','Every battle that matters'],['people','People',"Who's who"],['numbers','Numbers','Figures worth memorizing'],['chron','Full chronology','1787 to 1935']]},
 {id:'src',label:'Sources',c:'#6fa7e8',items:[['hist','Historians','Debates for the SAQ'],['sources','Sources & images','Maps, images, documents'],['tips','Exam tips','Every AP tip, with answers']]},
 {id:'prac',label:'Practice',c:'#5fb07f',items:[['cards','Flashcards','Know it / still learning'],['mcqstyle','MCQ strategy','How the questions are built'],['quiz','Practice test','292 questions'],['frq','SAQ & DBQ','Prompts with evidence banks']]},
 {id:'play',label:'Games',c:'#b98ce0',items:[['games','Arcade','7 study games'],['cats','Category builder','Make categories, earn points']]}
];
const SEC={tl:['Timeline','Unit 5 · 1844–1890'],lb:['Leaderboard','Unit 5']};
GROUPS.forEach(g=>g.items.forEach(it=>SEC[it[0]]=[it[1].replace(/^Ch \d+ · /,''),g.label+' · Unit 5',g.id]));
let curSec='tl',openGroup=null,navBuilt=false;
function buildNav(){if(navBuilt)return;navBuilt=true;
 $('#gaNavbar').innerHTML=`<button class="ga-ntab" data-to="tl">Timeline</button>`+GROUPS.map(g=>`<button class="ga-ntab" data-group="${g.id}" aria-expanded="false" aria-controls="gaNPanel" style="--c:${g.c}"><span class="dot"></span>${g.label}<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`).join('')+`<button class="ga-ntab" data-to="lb">Leaderboard</button>`;
 $('#gaDir').innerHTML=GROUPS.map(g=>`<div class="ga-dirg" style="--c:${g.c}"><h3>${g.label}</h3>${g.items.map(it=>`<button class="ga-ntile" data-to="${it[0]}"><b>${esc(it[1])}</b><span>${esc(it[2])}</span></button>`).join('')}</div>`).join('');
}
function togglePanel(gid){if(openGroup===gid){closePanel();return}openGroup=gid;const g=GROUPS.find(x=>x.id===gid);closeMenus();
 $$('[data-group]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.group===gid)));
 const p=$('#gaNPanel');p.innerHTML=`<div class="ga-npin"><div class="ga-nhead" style="--c:${g.c}"><i></i>${g.label}</div><div class="ga-ntiles">${g.items.map(it=>`<button class="ga-ntile${it[0]===curSec?' cur':''}" data-to="${it[0]}"><b>${esc(it[1])}</b><span>${esc(it[2])}</span></button>`).join('')}</div></div>`;
 p.hidden=false;const f=p.querySelector('.ga-ntile');f&&f.focus({preventScroll:true})}
function closePanel(){openGroup=null;const p=$('#gaNPanel');if(p)p.hidden=true;$$('[data-group]').forEach(b=>b.setAttribute('aria-expanded','false'))}
function openSec(id,o={}){
 if(!SEC[id])id='tl';
 const u=$('#v-unit');
 if(u.classList.contains('searching')){$('#q').value='';$('#clr').click()}
 if(id!=='games')stopGame();
 curSec=id;u.dataset.sec=id;closePanel();
 $$('#v-unit section.notes').forEach(s=>s.classList.toggle('ga-on',s.id===id));
 const gid=SEC[id][2];
 $$('.ga-ntab').forEach(b=>b.classList.toggle('on',b.dataset.to===id||(!!gid&&b.dataset.group===gid)));
 if(id==='lb')renderBoard($('#lbBox'));
 if(id==='games')backToHub();
 if(o.push!==false)history.pushState({ga:'unit',sec:id,course:'apush'},'',location.pathname+location.search);
 window.scrollTo(0,0);
 document.title=`${SEC[id][0]} · APUSH Unit 5 · Grade A`;
 if(o.anim!==false)playIntro(SEC[id][0],SEC[id][1]);
}
let unitReady=false;
function enterUnit(){if(unitReady)return;unitReady=true;buildNav();gaInitUnit(userStore());initGames()}

/* ---------- 3D intro for Biology: a DNA double helix spinning in ---------- */
const helixFrame=(()=>{
 const N=26,PITCH=.26,RAD=.46,TWIST=.6,GROOVE=2.35;
 const PAIR=[['#c8a24a','#6fa7e8'],['#6fa7e8','#c8a24a'],['#e0485c','#5fb07f'],['#5fb07f','#e0485c']];
 let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
 const pairs=[];for(let i=0;i<N;i++)pairs.push(PAIR[Math.floor(rnd()*4)]);
 const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
 const tone=(h,k)=>{const c=rgb(h);return `rgb(${Math.min(255,c[0]*k)|0},${Math.min(255,c[1]*k)|0},${Math.min(255,c[2]*k)|0})`};
 const prims=[];
 return function(ctx,W,H,t){
  const p=Math.min(1,t/760),e=1-Math.pow(1-p,3),ts=t/1000;
  const L=(N-1)*PITCH,camD=5.2,zOff=(1-e)*11;
  const f=Math.min(W*.86,H*1.05,1180)*camD/L,cx=W/2,cy=H*.37;
  const spin=ts*2.4+(1-e)*2.6,tilt=-.42+.22*(1-e),yaw=.28*Math.sin(ts*1.3)+.5*(1-e);
  const cT=Math.cos(tilt),sT=Math.sin(tilt),cY=Math.cos(yaw),sY=Math.sin(yaw);
  const P=(s,a)=>{let x=s,y=RAD*Math.cos(a),z=RAD*Math.sin(a);
   let x1=x*cY+z*sY,z1=-x*sY+z*cY;let x2=x1*cT-y*sT,y2=x1*sT+y*cT;const zz=z1+camD+zOff;return[cx+f*x2/zz,cy+f*y2/zz,zz]};
  const A=[],Bs=[];
  for(let i=0;i<N;i++){const s=i*PITCH-L/2,a=i*TWIST+spin;A.push(P(s,a));Bs.push(P(s,a+GROOVE))}
  prims.length=0;
  for(let i=0;i<N;i++){const a=A[i],b=Bs[i],m=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
   prims.push({k:'r',x0:a[0],y0:a[1],x1:m[0],y1:m[1],z:(a[2]+m[2])/2,c:pairs[i][0]});
   prims.push({k:'r',x0:m[0],y0:m[1],x1:b[0],y1:b[1],z:(b[2]+m[2])/2,c:pairs[i][1]});
   if(i<N-1){prims.push({k:'b',x0:a[0],y0:a[1],x1:A[i+1][0],y1:A[i+1][1],z:(a[2]+A[i+1][2])/2,c:'#f4f1ea'});
    prims.push({k:'b',x0:b[0],y0:b[1],x1:Bs[i+1][0],y1:Bs[i+1][1],z:(b[2]+Bs[i+1][2])/2,c:'#cfe0f7'})}
   prims.push({k:'n',x0:a[0],y0:a[1],z:a[2],c:'#f4f1ea'});prims.push({k:'n',x0:b[0],y0:b[1],z:b[2],c:'#cfe0f7'})}
  let zmin=1e9,zmax=-1e9;for(const q of prims){if(q.z<zmin)zmin=q.z;if(q.z>zmax)zmax=q.z}
  prims.sort((u,v)=>v.z-u.z);
  ctx.clearRect(0,0,W,H);ctx.lineCap='round';
  for(const q of prims){const k=.42+.68*(1-(q.z-zmin)/Math.max(.001,zmax-zmin)),col=tone(q.c,k);
   if(q.k==='n'){const r=Math.max(2.5,f*.085/q.z);ctx.fillStyle=col;ctx.beginPath();ctx.arc(q.x0,q.y0,r,0,7);ctx.fill();
    ctx.fillStyle=`rgba(255,255,255,${.35*k})`;ctx.beginPath();ctx.arc(q.x0-r*.3,q.y0-r*.3,r*.38,0,7);ctx.fill()}
   else{ctx.strokeStyle=col;ctx.lineWidth=Math.max(1.5,f*(q.k==='b'?.075:.06)/q.z);ctx.beginPath();ctx.moveTo(q.x0,q.y0);ctx.lineTo(q.x1,q.y1);ctx.stroke()}}
 };
})();
/* ---------- 3D intro for Rhetoric: a field of sound-wave bars rippling out from the speaker ---------- */
const waveFrame=(()=>{const NX=27,NZ=13,SP=.34;const prims=[];
 const col=k=>{const c=[[200,162,74],[224,72,92],[111,167,232]];const i=Math.min(1.999,k*2),a=Math.floor(i),f=i-a,x=c[a],y=c[a+1];return[x[0]+(y[0]-x[0])*f,x[1]+(y[1]-x[1])*f,x[2]+(y[2]-x[2])*f]};
 return function(ctx,W,H,t){const p=Math.min(1,t/760),e=1-Math.pow(1-p,3),ts=t/1000;
  const camD=6,f=Math.min(W*.9,1150)*camD/(NX*SP),cx=W/2,cy=H*.4,yaw=.5*(1-e)+.18*Math.sin(ts*.9),pitch=.5,zOff=(1-e)*9;
  const cY=Math.cos(yaw),sY=Math.sin(yaw),cP=Math.cos(pitch),sP=Math.sin(pitch);
  const P=(x,y,z)=>{const x1=x*cY+z*sY,z1=-x*sY+z*cY;const y2=y*cP-z1*sP,z2=y*sP+z1*cP;const zz=z2+camD+zOff;return[cx+f*x1/zz,cy-f*y2/zz,zz]};
  prims.length=0;
  for(let i=0;i<NX;i++)for(let j=0;j<NZ;j++){const x=(i-(NX-1)/2)*SP,z=(j-(NZ-1)/2)*SP,d=Math.hypot(x,z*1.4);
   const h=e*(.12+.9*Math.max(0,Math.sin(d*3.1-ts*5.2))*Math.exp(-d*.32)+.25*Math.max(0,Math.sin(x*2.3+ts*3)*Math.cos(z*2.1-ts*2)));
   const b=P(x,0,z),tp=P(x,h,z);prims.push({x0:b[0],y0:b[1],x1:tp[0],y1:tp[1],z:b[2],k:Math.min(1,h/1.1)})}
  prims.sort((a,b)=>b.z-a.z);ctx.clearRect(0,0,W,H);ctx.lineCap='round';
  let zmin=1e9,zmax=-1e9;for(const q of prims){if(q.z<zmin)zmin=q.z;if(q.z>zmax)zmax=q.z}
  for(const q of prims){const sh=.45+.6*(1-(q.z-zmin)/Math.max(.001,zmax-zmin)),c=col(q.k);ctx.strokeStyle=`rgb(${c[0]*sh|0},${c[1]*sh|0},${c[2]*sh|0})`;ctx.lineWidth=Math.max(1.5,f*.11/q.z);ctx.beginPath();ctx.moveTo(q.x0,q.y0);ctx.lineTo(q.x1,q.y1);ctx.stroke()}};
})();

/* ---------- 3D intro: a Union flag (35 stars, 1863) flying in ---------- */
const flagIntro=(()=>{
 const C=45,R=26,FW=1.9,FH=1,STRIPE=['#b8122b','#f4f1ea'],BLUE='#173a6b';
 const hexRGB=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
 const base=[];for(let j=0;j<R;j++)for(let i=0;i<C;i++){const u=(i+.5)/C,v=(j+.5)/R;base.push(hexRGB(u<.4&&v<7/13?BLUE:STRIPE[Math.floor(v*13)%2]))}
 const stars=[];for(let a=0;a<5;a++)for(let b=0;b<7;b++){const u=.4*(b+.5)/7,v=(7/13)*(a+.5)/5;const i=Math.floor(u*C),j=Math.floor(v*R);stars.push({q:j*C+i,fu:u*C-i,fv:v*R-j})}
  const NV=(C+1)*(R+1),X=new Float32Array(NV),Y=new Float32Array(NV),Z=new Float32Array(NV),SX=new Float32Array(NV),SY=new Float32Array(NV);
 const order=new Uint16Array(C*R),depth=new Float32Array(C*R),shade=new Float32Array(C*R);for(let k=0;k<C*R;k++)order[k]=k;
 let L=[-.42,-.55,-.72];const ln=Math.hypot(...L);L=L.map(x=>x/ln);
 let raf=0,done=null;
 function star(ctx,x,y,r){ctx.beginPath();for(let k=0;k<10;k++){const a=-Math.PI/2+k*Math.PI/5,rr=k%2?r*.42:r;ctx.lineTo(x+rr*Math.cos(a),y+rr*Math.sin(a))}ctx.closePath();ctx.fill()}
 function frame(ctx,W,H,t){
  const p=Math.min(1,t/760),e=1-Math.pow(1-p,3),ts=t/1000;
  const Dw=Math.min(W*.66,H*.46*1.9,920),camD=4.6,f=Dw*camD/FW,cx=W/2,cy=H*.37;
  const zOff=(1-e)*9,ry=-1.25+.8*e+.06*Math.sin(ts*1.7),rx=.18-.07*e,rz=.2*(1-e)-.03;
  const cY=Math.cos(ry),sY=Math.sin(ry),cX=Math.cos(rx),sX=Math.sin(rx),cZ=Math.cos(rz),sZ=Math.sin(rz),amp=.2;
  let k=0;
  for(let j=0;j<=R;j++){const v=j/R;for(let i=0;i<=C;i++,k++){const u=i/C;
   let x=(u-.5)*FW,y=(v-.5)*FH+.05*u*u,z=amp*Math.pow(u,.8)*Math.sin(9.4*u-8.5*ts+1.3*v)+.08*u*Math.sin(3.6*u-4.8*ts+2.4*v);
   let x1=x*cY+z*sY,z1=-x*sY+z*cY;let y1=y*cX-z1*sX,z2=y*sX+z1*cX;let x2=x1*cZ-y1*sZ,y2=x1*sZ+y1*cZ;
   z2+=camD+zOff;X[k]=x2;Y[k]=y2;Z[k]=z2;SX[k]=cx+f*x2/z2;SY[k]=cy+f*y2/z2}}
  for(let q=0;q<C*R;q++){const i=q%C,j=(q-i)/C,a=j*(C+1)+i;depth[q]=Z[a]+Z[a+1]+Z[a+C+1]+Z[a+C+2]}
  order.sort((a,b)=>depth[b]-depth[a]);
  ctx.clearRect(0,0,W,H);
  // pole + gold finial
  const pole=(px,py)=>{let x=px,y=py,z=0;let x1=x*cY+z*sY,z1=-x*sY+z*cY;let y1=y*cX-z1*sX,z2=y*sX+z1*cX;let x2=x1*cZ-y1*sZ,y2=x1*sZ+y1*cZ;z2+=camD+zOff;return[cx+f*x2/z2,cy+f*y2/z2,z2]};
  const top=pole(-FW/2,-FH/2-.12),bot=pole(-FW/2,FH/2+2.4);
  ctx.lineCap='round';ctx.strokeStyle='#b89346';ctx.lineWidth=Math.max(2,f*.03/top[2]);ctx.beginPath();ctx.moveTo(top[0],top[1]);ctx.lineTo(bot[0],bot[1]);ctx.stroke();
  ctx.fillStyle='#e7c14b';ctx.beginPath();ctx.arc(top[0],top[1],Math.max(3,f*.055/top[2]),0,7);ctx.fill();
  ctx.lineWidth=1.1;ctx.lineJoin='round';
  for(let n=0;n<order.length;n++){const q=order[n],i=q%C,j=(q-i)/C,a=j*(C+1)+i,b=a+1,c=a+C+2,d=a+C+1;
   const e1x=X[b]-X[a],e1y=Y[b]-Y[a],e1z=Z[b]-Z[a],e2x=X[d]-X[a],e2y=Y[d]-Y[a],e2z=Z[d]-Z[a];
   let nx=e1y*e2z-e1z*e2y,ny=e1z*e2x-e1x*e2z,nz=e1x*e2y-e1y*e2x;const nl=Math.hypot(nx,ny,nz)||1;
   const dt=Math.abs((nx*L[0]+ny*L[1]+nz*L[2])/nl),sh=.32+.68*dt+.24*Math.pow(dt,14);shade[q]=sh;
   const bc=base[q],col=`rgb(${Math.min(255,bc[0]*sh)|0},${Math.min(255,bc[1]*sh)|0},${Math.min(255,bc[2]*sh)|0})`;
   ctx.fillStyle=col;ctx.strokeStyle=col;ctx.beginPath();ctx.moveTo(SX[a],SY[a]);ctx.lineTo(SX[b],SY[b]);ctx.lineTo(SX[c],SY[c]);ctx.lineTo(SX[d],SY[d]);ctx.closePath();ctx.fill();ctx.stroke();
  }
  // stars last so neighbouring cloth never clips them
  for(const st of stars){const q=st.q,i=q%C,j=(q-i)/C,a=j*(C+1)+i,b=a+1,c=a+C+2,d=a+C+1,sh=shade[q];
   const w=Math.min(255,246*sh)|0;ctx.fillStyle=`rgb(${w},${w},${Math.min(255,238*sh)|0})`;
   const x=(SX[a]*(1-st.fu)+SX[b]*st.fu)*(1-st.fv)+(SX[d]*(1-st.fu)+SX[c]*st.fu)*st.fv,y=(SY[a]*(1-st.fu)+SY[b]*st.fu)*(1-st.fv)+(SY[d]*(1-st.fu)+SY[c]*st.fu)*st.fv;star(ctx,x,y,f*.03/Z[a])}
 }
 function play(title,kicker,fr){
  if(done)done();
  const ov=$('#gaIntro'),cv=ov.querySelector('canvas'),ctx=cv.getContext('2d');
  const dpr=Math.min(1.5,window.devicePixelRatio||1),W=innerWidth,H=innerHeight;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0);
  ov.querySelector('small').textContent=kicker;ov.querySelector('b').textContent=title;
  ov.classList.remove('on','out');ov.hidden=false;void ov.offsetWidth;ov.classList.add('on');
  const T=1500,OUT=1120,t0=performance.now();let out=false,fin=false;
  const end=()=>{if(fin)return;fin=true;cancelAnimationFrame(raf);ov.hidden=true;ov.classList.remove('on','out');removeEventListener('keydown',skip,true);ov.removeEventListener('pointerdown',skip);done=null};
  const leave=()=>{if(out)return;out=true;ov.classList.add('out');setTimeout(end,380)};
  const skip=e=>{if(e.type==='keydown'&&['Shift','Control','Alt','Meta'].includes(e.key))return;leave()};
  addEventListener('keydown',skip,true);ov.addEventListener('pointerdown',skip);
  const loop=now=>{const t=now-t0;try{(fr||frame)(ctx,W,H,t)}catch(err){end();return}if(t>OUT)leave();if(!fin)raf=requestAnimationFrame(loop)};
  raf=requestAnimationFrame(loop);done=end;
 }
 return{play};
})();
function playIntro(title,kicker,kind){if(!animOn()||reduced())return;flagIntro.play(title,kicker,kind==='bio'?helixFrame:kind==='rhet'?waveFrame:null)}

/* ---------- official (admin) categories ---------- */
const official=()=>OFFICIAL;
async function addOfficial(c){if(!isAdmin())throw new Error('Only admins can publish official categories.');await B.officialAdd(c);await loadOfficial()}
async function removeOfficial(id){if(!isAdmin())return;await B.officialRemove(id);await loadOfficial()}

/* ---------- category relevance checker ---------- */
let sampler=null;
try{if(window.claude&&window.claude.use)window.claude.use('sample').then(s=>{sampler=s||null}).catch(()=>{})}catch(e){}
const STOP=new Set('the and for that this with from were was are but not all any can had has have his her its into more most also than then them they their there these those which who whom what when where while why how will would could should been being about after before over under between because through during each other such only some many much very same just like make made one two three four five six first new did does doing out off our your you its it is to of in on at by as or an be a category categories group grouped grouping term terms together belong belongs related relate relates relating show shows showed exist exists existed explain explains example examples thing things way ways part parts unit people time times period era'.split(' '));
const stem=w=>w.replace(/(ings|ing|ied|ies|ed|es|s)$/,'').slice(0,7);
const toks=s=>new Set((String(s).toLowerCase().match(/[a-z]+|\d{4}/g)||[]).filter(w=>w.length>2&&!STOP.has(w)).map(stem));
const inter=(a,b)=>{let n=0;a.forEach(x=>{if(b.has(x))n++});return n};
const keyName=s=>String(s).toLowerCase().replace(/[“”"']/g,'').replace(/\([^)]*\)/g,'').replace(/[^a-z0-9% ]+/g,' ').replace(/\s+/g,' ').trim();
const ALIAS={'10% plan':'ten percent plan','justice taney':'roger b taney','william sherman':'william tecumseh sherman','freedmans bureau':'freedmens bureau','slaughterhouse cases':'slaughter house cases','dawes act':'dawes severalty act','civil rights act 1866':'civil rights act of 1866','dred scott':'dred scott decision','mexican american war':'u s mexico war','military reconstruction':'reconstruction act of 1867','15th amendment':'fifteenth amendment','14th amendment':'fourteenth amendment','atlanta':'fall of atlanta','tariffs':'morrill tariff','santa clara v southern pacific rr':'santa clara v southern pacific'};
let IDX=null,VOCAB=null;
function buildIdx(){if(IDX)return;const D=GA.data||{};IDX=new Map();VOCAB=new Set();
 (D.GL||[]).forEach(t=>{IDX.set(keyName(t[1]),t[2]);toks(t[1]+' '+t[2]).forEach(w=>VOCAB.add(w))});
 (D.people||[]).forEach(p=>{const k=keyName(p[0].replace('*',''));if(!IDX.has(k))IDX.set(k,p[1]);toks(p[0]+' '+p[1]).forEach(w=>VOCAB.add(w))});
 (D.chron||[]).forEach(c=>toks(c[2]).forEach(w=>VOCAB.add(w)))}
function termInfo(t){buildIdx();let k=keyName(t);k=ALIAS[k]||k;if(IDX.has(k))return IDX.get(k);
 const kt=new Set(k.split(' ').filter(w=>w.length>2));let best=null,bs=0;
 IDX.forEach((v,name)=>{const nt=new Set(name.split(' ').filter(w=>w.length>2));if(!nt.size||!kt.size)return;const s=inter(kt,nt)/Math.max(kt.size,nt.size);if(s>bs){bs=s;best=v}});
 return bs>=0.5?best:''}
function localCheck({name,why,terms,existing}){
 buildIdx();
 const words=why.trim().split(/\s+/).filter(Boolean).length;
 if(words<6)return{ok:false,verdict:'weak',reason:'Write at least one full sentence (6+ words) explaining what ties these terms together.',unconnected:[],related:[]};
 const whyT=toks(why+' '+name),whyL=why.toLowerCase();
 const unconnected=terms.filter(t=>{const core=keyName(t);if(core&&whyL.includes(core))return false;return inter(whyT,toks(t+' '+termInfo(t)))<1});
 const coverage=1-unconnected.length/terms.length;
 const onUnit=whyT.size?inter(whyT,VOCAB)/whyT.size:0;
 const tset=new Set(terms.map(keyName));
 const rel=existing.map(e=>{const es=new Set((e.t||[]).map(keyName));const u=new Set([...tset,...es]).size;const tj=u?inter(tset,es)/u:0;const et=toks(e.n+' '+(e.why||''));const ts=Math.min(whyT.size,et.size)?inter(whyT,et)/Math.min(whyT.size,et.size):0;return{n:e.n,src:e.src,tj,score:Math.max(tj,ts*0.7)}}).sort((a,b)=>b.score-a.score);
 const dupe=existing.find(e=>e.src!=='model'&&keyName(e.n)===keyName(name));
 if(dupe)return{ok:false,verdict:'duplicate',reason:`There's already a category called "${dupe.n}". Give yours a different name, or remove the old one first.`,unconnected:[],related:[dupe.n]};
 if(onUnit<0.3&&coverage<0.34)return{ok:false,verdict:'offtopic',reason:"This explanation doesn't seem to be about Unit 5 history. Explain the historical link between the terms.",unconnected,related:[]};
 if(coverage<0.5)return{ok:false,verdict:'weak',reason:'Your explanation doesn\'t yet say how most of the terms fit. Add what each one has to do with the idea.',unconnected,related:rel.filter(r=>r.score>=0.2).slice(0,2).map(r=>r.n)};
 const top=rel[0];
 if(top&&top.tj>=0.6)return{ok:true,verdict:'overlap',reason:`This is very close to "${top.n}". It's saved, but think about what makes yours different.`,unconnected,related:[top.n]};
 return{ok:true,verdict:'relevant',reason:'Your explanation connects the terms.',unconnected,related:rel.filter(r=>r.score>=0.2).slice(0,2).map(r=>r.n)};
}
async function checkCategory(input){
 if(sampler){
  try{
   const prompt=`You review a student-made category for an AP U.S. History Unit 5 categorization activity (1844–1890: sectional crisis, Civil War, Reconstruction, the West). Students must explain why their category exists.

NEW CATEGORY NAME: ${input.name}
TERMS IN IT: ${input.terms.join('; ')}
STUDENT'S EXPLANATION: ${input.why}

EXISTING CATEGORIES (name: terms):
${input.existing.slice(0,60).map(e=>`- ${e.n}: ${(e.t||[]).join(', ')}`).join('\n')}

Decide one verdict:
- "relevant": the explanation is historically accurate, genuinely ties all or nearly all of the terms together, and the category is meaningfully different from the existing ones.
- "overlap": relevant and accurate, but it largely repeats one existing category.
- "weak": the explanation is vague, historically wrong, or does not account for most of the terms.
- "offtopic": not about Unit 5 history, or a joke.
Return ONLY JSON: {"verdict":"relevant|overlap|weak|offtopic","related":["up to 3 most related existing category names"],"unconnected":["terms the explanation does not account for"],"reason":"one or two sentences to the student"}`;
   const v=await sampler.json(prompt,{modelTier:'complex'});
   const ok=['relevant','overlap','weak','offtopic'];
   if(v&&ok.includes(v.verdict)){
    const dupe=input.existing.find(e=>e.src!=='model'&&keyName(e.n)===keyName(input.name));
    if(dupe)return Object.assign(localCheck(input),{by:'Claude'});
    return{ok:v.verdict==='relevant'||v.verdict==='overlap',verdict:v.verdict,reason:String(v.reason||''),related:(Array.isArray(v.related)?v.related:[]).map(String).slice(0,3),unconnected:(Array.isArray(v.unconnected)?v.unconnected:[]).map(String).filter(t=>input.terms.includes(t)),by:'Claude'};
   }
  }catch(e){}
 }
 return Object.assign(localCheck(input),{by:'Grade A checker'});
}

/* ---------- arcade games ---------- */
const ERA_C=y=>y<1861.28?'#c8a24a':y<1865.27?'#e0485c':y<1877.9?'#6fa7e8':'#5fb07f';
const ICONS={bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',odd:'<circle cx="6.5" cy="7" r="3.2"/><circle cx="17.5" cy="7" r="3.2"/><circle cx="6.5" cy="17" r="3.2"/><rect x="14.3" y="13.8" width="6.4" height="6.4" rx="1.2"/>',cards:'<rect x="2.5" y="6" width="11" height="15" rx="2"/><rect x="10.5" y="3" width="11" height="15" rx="2" opacity=".55"/>',timer:'<path d="M9 2h6v2H9z"/><path d="M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 8.6V8h-2v6.4l4 2.4 1-1.7z"/>',person:'<circle cx="12" cy="7.5" r="4.2"/><path d="M3.5 21c0-4.6 3.8-7.6 8.5-7.6s8.5 3 8.5 7.6z"/>',arrows:'<path d="M4 7h11V3.5L21 8l-6 4.5V9H4zM20 17H9v3.5L3 16l6-4.5V15h11z"/>',line:'<rect x="1.5" y="11" width="21" height="2" rx="1"/><circle cx="5.5" cy="12" r="3"/><circle cx="12" cy="12" r="3"/><circle cx="18.5" cy="12" r="3"/>'};
const GAMES=[
 {id:'blitz',grp:'Categories',name:'Category Blitz',desc:'60 seconds. Sort each term into its category. Streaks multiply points.',c:'#c8a24a',icon:'bolt'},
 {id:'odd',grp:'Categories',name:'Odd One Out',desc:"Three terms belong together. Find the one that doesn't.",c:'#c8a24a',icon:'odd'},
 {id:'flip',grp:'Memorization',name:'Memory Flip',desc:'Flip cards to match each term with what it means.',c:'#e0485c',icon:'cards'},
 {id:'rush',grp:'Memorization',name:'Term Rush',desc:'60 seconds of definitions. Name the term, keep the streak.',c:'#e0485c',icon:'timer'},
 {id:'who',grp:'Memorization',name:'Who Am I?',desc:'Guess the person from clues. Fewer clues, more points.',c:'#e0485c',icon:'person',bio:{name:'What Am I?',desc:'Guess the term, organelle or scientist from clues. Fewer clues, more points.'}},
 {id:'first',grp:'Timeline',name:'Which Came First?',desc:'45 seconds. Two events. Tap the earlier one.',c:'#6fa7e8',icon:'arrows',bio:{grp:'Processes',name:'Which Step First?',desc:'45 seconds. Two steps from a biology process. Tap the one that happens first.'}},
 {id:'build',grp:'Timeline',name:'Timeline Builder',desc:'Put six events in order, then see them on a timeline.',c:'#6fa7e8',icon:'line',bio:{grp:'Processes',name:'Process Builder',desc:'Put the steps of a biology process in the right order.'}}];
let stopFns=[];const onStop=f=>stopFns.push(f);
function stopGame(){const f=stopFns;stopFns=[];f.forEach(fn=>{try{fn()}catch(e){}})}
let backToHub=()=>{};
function initGames(cfg){
 cfg=cfg||{};const root=cfg.root||document.getElementById('games');
 const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
 const D=cfg.data||GA.data,BIOMODE=!!cfg.bio,stage=$('.gm-stage');
 const GMS=GAMES.map(g=>BIOMODE&&g.bio?Object.assign({},g,g.bio):g);
 const parse=s=>s.replace(/\(add:[^)]*\)/g,'').split(/,\s*/).map(t=>t.replace(/\s*\([^)]*\)\s*$/,'').trim()).filter(t=>t.length>1);
 const CATS=D.MODEL.map(m=>({n:m[0],why:m[2],t:parse(m[1])})).filter(c=>c.t.length>=3);
 const coreName=n=>n.replace(/\s*\([^)]*\)/g,'').replace(/["“”]/g,'').trim();
 const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const mask=(txt,name)=>name.length>3?txt.replace(new RegExp(reEsc(name),'gi'),'_____'):txt;
 const EV=(D.chron||[]).filter(c=>c[0]>=1844&&c[0]<1891);
 const evLabel=c=>c[2].split(/;\s*/)[0].replace(/\s*\([^)]*\d[^)]*\)/g,'').replace(/\b1[89]\d\d\b/g,'____');
 const head=(label,extra='')=>`<div class="gm-head"><span>${label}</span>${extra}</div>`;
 const keys=fn=>{const h=e=>{if(e.target.closest('input,textarea,select'))return;fn(e)};document.addEventListener('keydown',h);onStop(()=>document.removeEventListener('keydown',h))};
 function countdown(sec,tEl,barEl,onEnd){let left=sec*1000,last=performance.now(),dead=false;
  const tick=()=>{tEl.textContent=Math.ceil(left/1000)+'s';tEl.classList.toggle('low',left<10000);barEl.style.width=Math.max(0,left/(sec*1000)*100)+'%'};
  const iv=setInterval(()=>{const now=performance.now();left-=now-last;last=now;if(left<=0){left=0;tick();clearInterval(iv);if(!dead){dead=true;onEnd()}}else tick()},100);
  onStop(()=>{dead=true;clearInterval(iv)});tick();
  return{penalty(ms){left-=ms;tick()}}}
 function pickDisjoint(n){const out=[],used=new Set();for(const c of sh(CATS)){if(out.length>=n)break;if(c.t.some(t=>used.has(t)))continue;out.push(c);c.t.forEach(t=>used.add(t))}return out}

 function drawHub(){const best=(PROF&&PROF.best)||{};
  $('.gm-hub').innerHTML=[['Categories','#c8a24a'],['Memorization','#e0485c'],[BIOMODE?'Processes':'Timeline','#6fa7e8']].map(([g,c])=>`<div class="gm-grp" style="--c:${c}"><h3><i></i>${g}</h3><div class="gm-cards">${GMS.filter(x=>x.grp===g&&!HIDDEN.has(x.id)).map(x=>`<button class="gm-card" data-play="${x.id}" style="--c:${x.c}"><span class="ic"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[x.icon]}</svg></span><b>${x.name}</b><span class="d">${esc(x.desc)}</span><span class="bst">${best[x.id]?'Your best: '+best[x.id]+' pts':'Not played yet'}</span></button>`).join('')}</div></div>`).join('')}
 const toHub=()=>{stopGame();$('.gm-play').hidden=true;$('.gm-hub').hidden=false;stage.innerHTML='';drawHub()};
 if(!cfg.root)backToHub=toHub;
 function play(id){if(HIDDEN.has(id)){toHub();return}stopGame();$('.gm-hub').hidden=true;$('.gm-play').hidden=false;window.scrollTo(0,0);(BIOMODE?{blitz,odd,flip,rush,who,first:firstB,build:buildB}:{blitz,odd,flip,rush,who,first,build})[id]();if(BIOMODE)$('.gm-play').scrollIntoView({block:'start'})}
 $('.gm-hub').addEventListener('click',e=>{const b=e.target.closest('[data-play]');if(b)play(b.dataset.play)});
 $('.gm-back').addEventListener('click',toHub);
 function finish(id,pts,line,recap){stopGame();const g=GMS.find(x=>x.id===id);pts=Math.max(0,Math.round(pts));
  const prev=(PROF&&PROF.best[id])||0,isBest=pts>prev,best=Math.max(prev,pts);record('game',{game:id,value:pts});
  if(pts>0)toast(`+${pts} points · ${g.name}`);
  stage.innerHTML=`<div class="gm-end">${head(g.name).replace('gm-head','gm-head" style="justify-content:center')}<div class="big">${pts} pts</div>${isBest&&pts>0?'<p class="gm-new">New personal best!</p>':''}<p>${line}</p><p class="gm-best">Your best: ${best} pts</p><div class="gm-row" style="justify-content:center"><button class="btn pri" data-again>Play again</button><button class="btn" data-hub>All games</button><button class="btn" data-go="board">Leaderboard</button></div>${recap?`<div class="gm-recap">${recap}</div>`:''}</div>`;
  stage.querySelector('[data-again]').onclick=()=>play(id);stage.querySelector('[data-hub]').onclick=toHub;stage.querySelector('[data-again]').focus()}

 /* Category Blitz */
 function blitz(){let pts=0,streak=0,ok=0,bad=0,deck=[],chosen=[],curT=null,lock=true,on=true;onStop(()=>on=false);
  stage.innerHTML=head('Category Blitz',`<span class="gm-combo" id="gbC"></span><span><b id="gbP">0</b> pts &nbsp;<span class="gm-time" id="gbT"></span></span>`)+`<div class="gm-bar"><i id="gbBar"></i></div><div class="gm-term" id="gbTerm"></div><p class="gm-q">Which category? <span class="gm-keys">(keys 1, 2, 3 work too)</span></p><div class="gm-buckets" id="gbB"></div><div class="gm-fb" id="gbFb"></div>`;
  const mult=()=>Math.min(4,1+Math.floor(streak/3));
  const round=()=>{chosen=pickDisjoint(3);deck=sh(chosen.flatMap((c,ci)=>sh(c.t).slice(0,5).map(t=>({t,ci}))));$('#gbB').innerHTML=chosen.map((c,k)=>`<button class="gm-bucket pop" data-k="${k}"><kbd>${k+1}</kbd>${esc(c.n)}</button>`).join('')};
  const next=()=>{if(!on)return;if(!deck.length)round();curT=deck.pop();const el=$('#gbTerm');el.textContent=curT.t;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');$$('#gbB .gm-bucket').forEach(b=>b.classList.remove('ok','no'));lock=false};
  const answer=k=>{if(lock||!on||k>=chosen.length)return;lock=true;const b=$(`#gbB [data-k="${k}"]`);
   if(k===curT.ci){streak++;ok++;pts+=10*mult();b.classList.add('ok');$('#gbFb').innerHTML='';setTimeout(next,200)}
   else{streak=0;bad++;timer.penalty(3000);b.classList.add('no');$(`#gbB [data-k="${curT.ci}"]`).classList.add('ok');$('#gbFb').innerHTML=`<b class="no">−3 seconds.</b> ${esc(curT.t)} goes with “${esc(chosen[curT.ci].n)}.”`;setTimeout(next,1000)}
   $('#gbP').textContent=pts;const c=$('#gbC');c.textContent=streak>=3?`×${mult()} streak!`:'';c.classList.remove('hot');void c.offsetWidth;if(streak>=3)c.classList.add('hot')};
  $('#gbB').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)answer(+b.dataset.k)});
  keys(e=>{if(['1','2','3'].includes(e.key))answer(+e.key-1)});
  const timer=countdown(60,$('#gbT'),$('#gbBar'),()=>finish('blitz',pts,`${ok} sorted right, ${bad} wrong. Every 3 in a row raises your multiplier (up to ×4).`));
  next();}

 /* Odd One Out */
 function odd(){const tc=new Map();CATS.forEach((c,ci)=>c.t.forEach(t=>{if(!tc.has(t))tc.set(t,new Set());tc.get(t).add(ci)}));const allT=[...tc.keys()];
  const rounds=[];for(const ci of sh(CATS.map((c,k)=>k))){if(rounds.length>=8)break;const three=sh(CATS[ci].t).slice(0,3);const near=new Set();three.forEach(t=>tc.get(t).forEach(x=>near.add(x)));const cand=allT.filter(t=>![...tc.get(t)].some(x=>near.has(x)));if(cand.length)rounds.push({ci,three,odd:cand[Math.floor(Math.random()*cand.length)]})}
  let i=0,pts=0,ok=0,t0=0;
  if(!rounds.length){stage.innerHTML=head('Odd One Out')+'<p class="gm-q">Not enough categories in this unit for this game yet.</p>';return}
  const draw=()=>{const r=rounds[i],opts=sh([...r.three,r.odd]);t0=performance.now();
   stage.innerHTML=head(`Odd One Out · ${i+1} of ${rounds.length}`,`<span><b>${pts}</b> pts</span>`)+`<div class="gm-bar"><i style="width:${i/rounds.length*100}%"></i></div><p class="gm-q" style="margin-top:18px">Three of these belong in the same category. Tap the one that doesn't.</p><div class="gm-buckets gm-four">${opts.map(t=>`<button class="gm-bucket pop" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="gm-fb"></div><div class="gm-row" hidden><button class="btn pri">${i+1<rounds.length?'Next':'See results'}</button></div>`;
   stage.querySelectorAll('.gm-bucket').forEach(b=>b.onclick=()=>{const right=b.dataset.t===r.odd,fast=performance.now()-t0<6000,gain=right?15+(fast?5:0):0;pts+=gain;if(right)ok++;
    stage.querySelectorAll('.gm-bucket').forEach(x=>{x.disabled=true;if(x.dataset.t===r.odd)x.classList.add('ok')});if(!right)b.classList.add('no');
    const c=CATS[r.ci];stage.querySelector('.gm-fb').innerHTML=`<b class="${right?'ok':'no'}">${right?`+${gain}${fast?' (speed bonus)':''}`:'Not quite.'}</b> The other three are all <b>${esc(c.n)}</b>: ${esc(c.why)}`;
    const row=stage.querySelector('.gm-row');row.hidden=false;const nb=row.querySelector('button');nb.focus();nb.onclick=()=>{i++;if(i<rounds.length)draw();else finish('odd',pts,`${ok} of ${rounds.length} right. Answer within 6 seconds for a speed bonus.`)}})};
  draw();}

 /* Memory Flip */
 function flip(){const ids=sh(D.F.map((c,i)=>i)).slice(0,6);
  const short=c=>{let d=mask(c[2].split(/[.;](\s|$)/)[0],coreName(c[1]));return d.length>95?d.slice(0,92).replace(/\s+\S*$/,'')+'…':d};
  const cards=sh(ids.flatMap((id,k)=>[{p:k,kind:'t',txt:D.F[id][1]},{p:k,kind:'d',txt:short(D.F[id])}]));
  let open=[],matched=0,misses=0,lock=false,on=true;const t0=performance.now();onStop(()=>on=false);
  stage.innerHTML=head('Memory Flip · match each term to its meaning',`<span><span id="mfM">0 misses</span> &nbsp;<span class="gm-time" id="mfT">0s</span></span>`)+`<div class="mf-grid">${cards.map((c,i)=>`<button class="mf-card" data-i="${i}" aria-label="Card ${i+1}, face down"><span class="mf-in"><span class="mf-f"><b>A</b></span><span class="mf-b ${c.kind}">${esc(c.txt)}</span></span></button>`).join('')}</div>`;
  const iv=setInterval(()=>{if(on)$('#mfT').textContent=Math.floor((performance.now()-t0)/1000)+'s'},250);onStop(()=>clearInterval(iv));
  stage.querySelector('.mf-grid').addEventListener('click',e=>{const b=e.target.closest('.mf-card');if(!b||lock||b.classList.contains('up')||b.classList.contains('done'))return;
   const i=+b.dataset.i;b.classList.add('up');b.setAttribute('aria-label',cards[i].txt);open.push(i);if(open.length<2)return;
   const [a,c]=open;const A=stage.querySelector(`[data-i="${a}"]`),Cc=stage.querySelector(`[data-i="${c}"]`);
   if(cards[a].p===cards[c].p){A.classList.add('done');Cc.classList.add('done');open=[];matched++;
    if(matched===ids.length){const secs=Math.floor((performance.now()-t0)/1000),pts=Math.max(20,150-8*misses-Math.floor(secs/2));setTimeout(()=>{if(on)finish('flip',pts,`All 6 pairs in ${secs} seconds with ${misses} misses. Fewer misses and less time score more.`,ids.map(id=>`<p><b>${esc(D.F[id][1])}:</b> ${esc(D.F[id][2])}</p>`).join(''))},700)}}
   else{misses++;$('#mfM').textContent=misses+(misses===1?' miss':' misses');lock=true;setTimeout(()=>{if(!on)return;[A,Cc].forEach(x=>{x.classList.remove('up');x.setAttribute('aria-label','Face-down card')});open=[];lock=false},1000)}});
 }

 /* Term Rush */
 function rush(){let pts=0,streak=0,ok=0,bad=0,lock=true,on=true,cid=0,opts=[];onStop(()=>on=false);
  stage.innerHTML=head('Term Rush',`<span class="gm-combo" id="trC"></span><span><b id="trP">0</b> pts &nbsp;<span class="gm-time" id="trT"></span></span>`)+`<div class="gm-bar"><i id="trBar"></i></div><div class="gm-def" id="trD"></div><p class="gm-q">Which term? <span class="gm-keys">(keys 1–4)</span></p><div class="gm-buckets gm-four" id="trO"></div><div class="gm-fb" id="trFb"></div>`;
  const mult=()=>Math.min(4,1+Math.floor(streak/3));const recent=[];
  const next=()=>{if(!on)return;do{cid=Math.floor(Math.random()*D.F.length)}while(recent.includes(cid));recent.push(cid);if(recent.length>15)recent.shift();
   const c=D.F[cid];let pool=sh(D.F.map((x,k)=>k).filter(k=>k!==cid&&D.F[k][0]===c[0]&&D.F[k][1]!==c[1])).slice(0,3);if(pool.length<3)pool=pool.concat(sh(D.F.map((x,k)=>k).filter(k=>k!==cid&&!pool.includes(k)&&D.F[k][1]!==c[1])).slice(0,3-pool.length));opts=sh([cid,...pool]);
   const d=$('#trD');d.textContent=mask(c[2],coreName(c[1]));d.classList.remove('pop');void d.offsetWidth;d.classList.add('pop');
   $('#trO').innerHTML=opts.map((k,j)=>`<button class="gm-bucket" data-k="${k}"><kbd>${j+1}</kbd>${esc(D.F[k][1])}</button>`).join('');lock=false};
  const answer=k=>{if(lock||!on)return;lock=true;const b=$(`#trO [data-k="${k}"]`);
   if(k===cid){streak++;ok++;pts+=10*mult();b.classList.add('ok');$('#trFb').innerHTML='';setTimeout(next,220)}
   else{streak=0;bad++;timer.penalty(3000);b.classList.add('no');$(`#trO [data-k="${cid}"]`).classList.add('ok');$('#trFb').innerHTML=`<b class="no">−3 seconds.</b> It was ${esc(D.F[cid][1])}.`;setTimeout(next,1100)}
   $('#trP').textContent=pts;const c=$('#trC');c.textContent=streak>=3?`×${mult()} streak!`:'';c.classList.remove('hot');void c.offsetWidth;if(streak>=3)c.classList.add('hot')};
  $('#trO').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)answer(+b.dataset.k)});
  keys(e=>{const n=+e.key;if(n>=1&&n<=4&&opts[n-1]!=null)answer(opts[n-1])});
  const timer=countdown(60,$('#trT'),$('#trBar'),()=>finish('rush',pts,`${ok} right, ${bad} wrong. Every 3 in a row raises your multiplier (up to ×4).`));
  next();}

 /* Who Am I? */
 function who(){const all=D.people.map(p=>p[0].replace('*','').trim());
  const ppl=sh(D.people.map(p=>({n:p[0].replace('*','').trim(),c:p[1].split(/;\s*/).filter(Boolean)})).filter(p=>p.c.length>=2)).slice(0,8);
  const hide=(txt,name)=>{let t=txt;name.split(/[^A-Za-z.]+/).filter(w=>w.replace('.','').length>=4).forEach(w=>{t=t.replace(new RegExp('\\b'+reEsc(w)+'\\b','g'),'▢▢▢')});return t};
  let i=0,pts=0,ok=0;
  const draw=()=>{const p=ppl[i],clues=sh(p.c).map(c=>hide(c,p.n));let shown=1,wrong=0,done=false;const wrongs=new Set();
   const opts=sh([p.n,...sh(all.filter(n=>n!==p.n)).slice(0,3)]);
   const render=()=>{stage.innerHTML=head(`${BIOMODE?'What':'Who'} Am I? · ${i+1} of ${ppl.length}`,`<span><b>${pts}</b> pts</span>`)+`<div class="gm-bar"><i style="width:${i/ppl.length*100}%"></i></div><ul class="gm-clues">${clues.slice(0,done?clues.length:shown).map(c=>`<li>${esc(c)}</li>`).join('')}</ul>
    <div class="gm-row" style="margin:0 0 12px"><button class="btn" id="whoMore" ${shown>=clues.length||done?'disabled':''}>Another clue (−5)</button><span class="gm-keys">Worth up to ${Math.max(5,25-5*(shown-1)-5*wrong)} points now</span></div>
    <div class="gm-buckets gm-four">${opts.map(n=>`<button class="gm-bucket${wrongs.has(n)?' no':''}" data-n="${esc(n)}" ${wrongs.has(n)?'disabled':''}>${esc(n)}</button>`).join('')}</div><div class="gm-fb"></div><div class="gm-row" hidden><button class="btn pri" id="whoNext">${i+1<ppl.length?(BIOMODE?'Next one':'Next person'):'See results'}</button></div>`;
    $('#whoMore').onclick=()=>{shown++;render()};
    stage.querySelectorAll('.gm-bucket').forEach(b=>b.onclick=()=>{if(done||b.disabled)return;
     if(b.dataset.n===p.n){done=true;const gain=Math.max(5,25-5*(shown-1)-5*wrong);pts+=gain;ok++;render();stage.querySelector(`[data-n="${CSS.escape(p.n)}"]`).classList.add('ok');stage.querySelector('.gm-fb').innerHTML=`<b class="ok">+${gain}.</b> ${esc(p.n)}: ${esc(p.c.join('; '))}`;showNext()}
     else{wrong++;wrongs.add(b.dataset.n);b.classList.add('no');b.disabled=true;if(wrong>=3){done=true;render();stage.querySelector(`[data-n="${CSS.escape(p.n)}"]`).classList.add('ok');stage.querySelector('.gm-fb').innerHTML=`<b class="no">Out of guesses.</b> ${esc(p.n)}: ${esc(p.c.join('; '))}`;showNext()}}})};
   const showNext=()=>{stage.querySelectorAll('.gm-bucket').forEach(x=>x.disabled=true);const row=stage.querySelector('#whoNext').parentElement;row.hidden=false;const nb=$('#whoNext');nb.focus();nb.onclick=()=>{i++;if(i<ppl.length)draw();else finish('who',pts,`${ok} of ${ppl.length} identified. Guess on the first clue for 25 points.`)}};
   render()};
  draw();}

 /* Which Came First? */
 function first(){let pts=0,streak=0,ok=0,bad=0,lock=true,on=true,pair=[];onStop(()=>on=false);
  stage.innerHTML=head('Which Came First?',`<span class="gm-combo" id="fcC"></span><span><b id="fcP">0</b> pts &nbsp;<span class="gm-time" id="fcT"></span></span>`)+`<div class="gm-bar"><i id="fcBar"></i></div><p class="gm-q" style="margin-top:16px">Tap the event that happened first. <span class="gm-keys">(← → keys work too)</span></p><div class="gm-vs" id="fcV"></div><div class="gm-fb" id="fcFb"></div>`;
  const mult=()=>Math.min(4,1+Math.floor(streak/3));
  const next=()=>{if(!on)return;let a,b;do{a=EV[Math.floor(Math.random()*EV.length)];b=EV[Math.floor(Math.random()*EV.length)]}while(Math.floor(a[0])===Math.floor(b[0]));pair=[a,b];
   $('#fcV').innerHTML=`<button class="gm-bucket pop" data-k="0">${esc(evLabel(a))}</button><span class="or">or</span><button class="gm-bucket pop" data-k="1">${esc(evLabel(b))}</button>`;$('#fcFb').innerHTML='';lock=false};
  const answer=k=>{if(lock||!on)return;lock=true;const right=pair[0][0]<pair[1][0]?0:1,b=$(`#fcV [data-k="${k}"]`);
   if(k===right){streak++;ok++;pts+=10*mult();b.classList.add('ok');$('#fcFb').innerHTML=`<b class="ok">Yes.</b> ${esc(pair[right][1])} came before ${esc(pair[1-right][1])}.`;setTimeout(next,650)}
   else{streak=0;bad++;timer.penalty(3000);b.classList.add('no');$(`#fcV [data-k="${right}"]`).classList.add('ok');$('#fcFb').innerHTML=`<b class="no">−3 seconds.</b> ${esc(pair[right][1])} came before ${esc(pair[1-right][1])}.`;setTimeout(next,1400)}
   $('#fcP').textContent=pts;const c=$('#fcC');c.textContent=streak>=3?`×${mult()} streak!`:'';c.classList.remove('hot');void c.offsetWidth;if(streak>=3)c.classList.add('hot')};
  $('#fcV').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)answer(+b.dataset.k)});
  keys(e=>{if(e.key==='ArrowLeft'||e.key==='1')answer(0);if(e.key==='ArrowRight'||e.key==='2')answer(1)});
  const timer=countdown(45,$('#fcT'),$('#fcBar'),()=>finish('first',pts,`${ok} right, ${bad} wrong. Every 3 in a row raises your multiplier (up to ×4).`));
  next();}

 /* Timeline Builder */
 function build(){const N=6,pickd=[],yrs=new Set();
  for(const c of sh(EV)){const y=Math.floor(c[0]);if(yrs.has(y))continue;pickd.push(c);yrs.add(y);if(pickd.length>=N)break}
  const right=pickd.slice().sort((a,b)=>a[0]-b[0]),deck=sh(pickd);let order=[];
  const draw=()=>{const left=deck.filter(c=>!order.includes(c));
   stage.innerHTML=head('Timeline Builder · tap events from earliest to latest',`<span>${order.length} of ${N} placed</span>`)+`<div class="gm-bar"><i style="width:${order.length/N*100}%"></i></div>
   <div class="gm-cols"><div><h4>Events</h4><div class="gm-list">${left.map(c=>`<button class="gm-ev" data-i="${deck.indexOf(c)}">${esc(evLabel(c))}</button>`).join('')||'<div class="gm-empty">All placed. Check your order.</div>'}</div></div>
   <div><h4>Your timeline (earliest first). Tap one to take it back.</h4><div class="gm-list">${order.map((c,k)=>`<button class="gm-ev" data-o="${k}"><span class="n">${k+1}</span>${esc(evLabel(c))}</button>`).join('')||'<div class="gm-empty">Tap the event you think came first.</div>'}</div></div></div>
   <div class="gm-row"><button class="btn pri" data-check ${order.length<N?'disabled':''}>Check my order</button><button class="btn" data-reset>Start over</button></div>`;
   stage.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{order.push(deck[+b.dataset.i]);draw();const nb=stage.querySelector('[data-i]')||stage.querySelector('[data-check]');nb&&nb.focus()});
   stage.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{order.splice(+b.dataset.o,1);draw()});
   stage.querySelector('[data-reset]').onclick=()=>{order=[];draw()};
   stage.querySelector('[data-check]').onclick=check};
  const check=()=>{const hits=order.filter((c,k)=>c===right[k]).length,pts=hits*15+(hits===N?30:0);
   const W=760,x0=30,x1=W-30,lo=Math.floor(right[0][0])-1,hi=Math.ceil(right[N-1][0])+1,X=y=>x0+(y-lo)/(hi-lo)*(x1-x0);
   let s=`<line x1="${x0}" x2="${x1}" y1="100" y2="100" stroke="#ffffff66" stroke-width="2"/>`;
   for(let y=Math.ceil(lo/5)*5;y<=hi;y+=5)s+=`<text x="${X(y)}" y="128" fill="#c9d6ea" font-size="13" text-anchor="middle">${y}</text><line x1="${X(y)}" x2="${X(y)}" y1="96" y2="104" stroke="#ffffff88"/>`;
   right.forEach((c,k)=>{const cx=X(c[0]),cy=88-(k%3)*26;s+=`<line x1="${cx}" x2="${cx}" y1="${cy}" y2="100" stroke="${ERA_C(c[0])}" stroke-opacity=".5"/><circle cx="${cx}" cy="${cy}" r="9" fill="${ERA_C(c[0])}"/><text x="${cx}" y="${cy+4.5}" fill="#0e2850" font-size="11.5" font-weight="800" text-anchor="middle">${k+1}</text>`});
   const recap=`<div class="gm-axis"><svg viewBox="0 0 ${W} 140" role="img" aria-label="The six events on a timeline">${s}</svg></div><div class="gm-list" style="margin-top:12px">${right.map((c,k)=>{const yours=order.indexOf(c);return `<div class="gm-ev ${yours===k?'ok':'no'}"><span class="n" style="background:${ERA_C(c[0])};color:#0e2850">${k+1}</span><span class="dt">${esc(c[1])}</span><span>${esc(c[2])}${yours!==k?` <i style="color:var(--mut)">(you put it #${yours+1})</i>`:''}</span></div>`}).join('')}</div>`;
   finish('build',pts,`${hits} of ${N} in the right spot. 15 points each, plus 30 for a perfect order.`,recap)};
  draw();}

 /* Biology: process games built from each unit's ordered sequences */
 const SEQ=(D.order||[]).filter(o=>o[1].length>=3);
 const noSeq=t=>{stage.innerHTML=head(t)+'<p class="gm-q">This unit has no processes to put in order yet.</p>'};
 function firstB(){if(!SEQ.length){noSeq('Which Step First?');return}
  let pts=0,streak=0,ok=0,bad=0,lock=true,on=true,cq=null;onStop(()=>on=false);
  stage.innerHTML=head('Which Step First?',`<span class="gm-combo" id="fcC"></span><span><b id="fcP">0</b> pts &nbsp;<span class="gm-time" id="fcT"></span></span>`)+`<div class="gm-bar"><i id="fcBar"></i></div><p class="gm-q" style="margin-top:16px" id="fcQ"></p><div class="gm-vs" id="fcV"></div><div class="gm-fb" id="fcFb"></div>`;
  const mult=()=>Math.min(4,1+Math.floor(streak/3));
  const next=()=>{if(!on)return;const s=SEQ[Math.floor(Math.random()*SEQ.length)];let a,b;do{a=Math.floor(Math.random()*s[1].length);b=Math.floor(Math.random()*s[1].length)}while(a===b);cq={s,a,b};
   $('#fcQ').innerHTML=`<b>${esc(s[0])}</b>: which comes first? <span class="gm-keys">(← → keys work too)</span>`;
   $('#fcV').innerHTML=`<button class="gm-bucket pop" data-k="0">${esc(s[1][a])}</button><span class="or">or</span><button class="gm-bucket pop" data-k="1">${esc(s[1][b])}</button>`;$('#fcFb').innerHTML='';lock=false};
  const answer=k=>{if(lock||!on)return;lock=true;const right=cq.a<cq.b?0:1,f=Math.min(cq.a,cq.b),l=Math.max(cq.a,cq.b),bt=$(`#fcV [data-k="${k}"]`),msg=`“${esc(cq.s[1][f])}” comes before “${esc(cq.s[1][l])}.”`;
   if(k===right){streak++;ok++;pts+=10*mult();bt.classList.add('ok');$('#fcFb').innerHTML=`<b class="ok">Yes.</b> ${msg}`;setTimeout(next,750)}
   else{streak=0;bad++;timer.penalty(3000);bt.classList.add('no');$(`#fcV [data-k="${right}"]`).classList.add('ok');$('#fcFb').innerHTML=`<b class="no">−3 seconds.</b> ${msg}`;setTimeout(next,1500)}
   $('#fcP').textContent=pts;const c=$('#fcC');c.textContent=streak>=3?`×${mult()} streak!`:'';c.classList.remove('hot');void c.offsetWidth;if(streak>=3)c.classList.add('hot')};
  $('#fcV').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)answer(+b.dataset.k)});
  keys(e=>{if(e.key==='ArrowLeft'||e.key==='1')answer(0);if(e.key==='ArrowRight'||e.key==='2')answer(1)});
  const timer=countdown(45,$('#fcT'),$('#fcBar'),()=>finish('first',pts,`${ok} right, ${bad} wrong. Every 3 in a row raises your multiplier (up to ×4).`));
  next();}
 function buildB(){if(!SEQ.length){noSeq('Process Builder');return}
  const s=SEQ[Math.floor(Math.random()*SEQ.length)];let idx=s[1].map((x,i)=>i);if(idx.length>6)idx=sh(idx).slice(0,6).sort((a,b)=>a-b);
  const N=idx.length,right=idx.map(i=>s[1][i]),deck=sh(right.slice()),partial=idx.length<s[1].length;let order=[];
  const draw=()=>{const left=deck.filter(c=>!order.includes(c));
   stage.innerHTML=head(`Process Builder · ${esc(s[0])}`,`<span>${order.length} of ${N} placed</span>`)+`<div class="gm-bar"><i style="width:${order.length/N*100}%"></i></div>
   <p class="gm-q" style="margin-top:14px">Tap the steps in order, first to last.${partial?' A few steps are left out; order the ones shown.':''}</p>
   <div class="gm-cols"><div><h4>Steps</h4><div class="gm-list">${left.map(c=>`<button class="gm-ev" data-i="${deck.indexOf(c)}">${esc(c)}</button>`).join('')||'<div class="gm-empty">All placed. Check your order.</div>'}</div></div>
   <div><h4>Your order (first at the top). Tap one to take it back.</h4><div class="gm-list">${order.map((c,k)=>`<button class="gm-ev" data-o="${k}"><span class="n">${k+1}</span>${esc(c)}</button>`).join('')||'<div class="gm-empty">Tap the step you think comes first.</div>'}</div></div></div>
   <div class="gm-row"><button class="btn pri" data-check ${order.length<N?'disabled':''}>Check my order</button><button class="btn" data-reset>Start over</button></div>`;
   stage.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{order.push(deck[+b.dataset.i]);draw();const nb=stage.querySelector('[data-i]')||stage.querySelector('[data-check]');nb&&nb.focus()});
   stage.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{order.splice(+b.dataset.o,1);draw()});
   stage.querySelector('[data-reset]').onclick=()=>{order=[];draw()};
   stage.querySelector('[data-check]').onclick=check};
  const check=()=>{const hits=order.filter((c,k)=>c===right[k]).length,bonus=hits===N?Math.round(30*N/6):0,pts=hits*15+bonus;
   const recap=`<div class="gm-list" style="margin-top:12px">${right.map((c,k)=>{const yours=order.indexOf(c);return `<div class="gm-ev ${yours===k?'ok':'no'}"><span class="n">${k+1}</span><span>${esc(c)}${yours!==k?` <i style="color:var(--mut)">(you put it #${yours+1})</i>`:''}</span></div>`}).join('')}</div>`;
   finish('build',pts,`${hits} of ${N} steps in the right spot. 15 points each, plus a bonus for a perfect order.`,recap)};
  draw();}

 drawHub();
 return{back:toHub};
}

/* ---------- Biology course (data from bio units, one page per unit) ---------- */
const BIO_U=(window.BIO&&window.BIO.units)||[];
const bioKey=u=>'bio-'+u.id;
const bioById=id=>BIO_U.find(u=>bioKey(u)===id);
const BIO_SECS=[['notes','Notes'],['terms','Key terms'],['cards','Flashcards'],['quiz','Practice test'],['games','Games'],['lb','Leaderboard']];
let curBio=null,bioSec='notes',bioQuizLesson='all',bioCardLesson='all';
const bmd=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*(.+?)\*/g,'<i>$1</i>');
const bioLid=id=>'bl-'+String(id).replace(/\./g,'-');
const bioData=u=>({F:u.terms.map(t=>[t[0],t[1],t[2]]),MODEL:u.cats.map(c=>[c[0],c[1].split(/;\s*/).join(', '),c[2]]),people:u.who.map(w=>[w[0],w[1]]),order:u.order,chron:[]});
const bioStore=()=>userStore();
function bioKnown(){return bioStore().get('bioKnown',{})}
function bioSetKnown(k,on){const st=bioStore(),m=Object.assign({},st.get('bioKnown',{}));if(on)m[k]=1;else delete m[k];st.set('bioKnown',m);return m}
const tKey=(u,t)=>u.id+'|'+t[1];
function bioKnownCount(u){const m=bioKnown();return u.terms.filter(t=>m[tKey(u,t)]).length}

function enterBio(id,sec,o={}){
 const u=bioById(id)||BIO_U[0];if(!u)return;
 curCourse='bio';
 if(!curBio||curBio.id!==u.id){curBio=u;stopGame();bioQuizLesson='all';bioCardLesson='all';drawBioHead()}
 openBio(sec||'notes',{push:false,anim:o.anim});
}
function drawBioHead(){const u=curBio;
 $('#bhKick').textContent=`Biology · Unit ${u.num}`;
 $('#bhTitle').textContent=u.name;
 $('#bhSub').textContent=u.desc+'.';
 $('#bhMeta').innerHTML=`<span class="bio-mlab">Units</span>${BIO_U.map(x=>`<button class="bio-upill${x===u?' on':''}" data-bunit="${bioKey(x)}" aria-label="Unit ${x.num}: ${esc(x.name)}"${x===u?' aria-current="page"':''}>${x.num}</button>`).join('')}<span class="bio-stat" id="bhStat"></span>`;
 $('#bNav').innerHTML=BIO_SECS.map(([k,l])=>`<button class="ga-ntab" data-bsec="${k}">${l}</button>`).join('');
 drawBioStat();
}
function drawBioStat(){const el=$('#bhStat');if(!el||!curBio)return;const u=curBio;el.textContent=`${u.lessons.length} lessons · ${u.terms.length} terms (${bioKnownCount(u)} known) · ${u.quiz.length} practice questions`}
function openBio(sec,o={}){
 if(!curBio)return;
 if(!BIO_SECS.some(s=>s[0]===sec))sec='notes';
 stopGame();bioSec=sec;$('#v-bunit').dataset.sec=sec;
 $$('#bNav .ga-ntab').forEach(b=>{const on=b.dataset.bsec===sec;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 const body=$('#bBody');body.classList.remove('ga-in');void body.offsetWidth;body.classList.add('ga-in');
 ({notes:bioNotes,terms:bioTerms,cards:bioCards,quiz:bioQuiz,games:bioGames,lb:bioLb})[sec](body);
 const label=BIO_SECS.find(s=>s[0]===sec)[1];
 document.title=`${label} · Biology Unit ${curBio.num} · Grade A`;
 if(o.push!==false)history.pushState(gaState(),'',location.pathname+location.search);
 if(!o.keepScroll)window.scrollTo(0,0);
 if(o.anim!==false)playIntro(label,`Biology · Unit ${curBio.num}`,'bio');
}
document.addEventListener('click',e=>{
 const s=e.target.closest('[data-bsec]');if(s){e.preventDefault();if(s.dataset.l){if(s.dataset.bsec==='quiz')bioQuizLesson=s.dataset.l;if(s.dataset.bsec==='cards')bioCardLesson=s.dataset.l}openBio(s.dataset.bsec);return}
 const u=e.target.closest('[data-bunit]');if(u){e.preventDefault();show('bunit',{unit:u.dataset.bunit,sec:bioSec==='lb'?'notes':bioSec})}
});

/* Notes */
function bioNotes(body){const u=curBio,i=BIO_U.indexOf(u),prev=BIO_U[i-1],next=BIO_U[i+1];
 body.innerHTML=`<h2>Notes</h2><p class="lead">Every lesson in Unit ${u.num} of the CP Biology BCP FlexBook, boiled down. Jump to a lesson:</p>
 <div class="bio-chips">${u.lessons.map(l=>`<button class="bio-chip" data-jump="${bioLid(l.id)}"><b>${esc(l.id)}</b>${esc(l.t)}</button>`).join('')}</div>
 ${u.lessons.map(l=>`<div class="sec bio-lesson" id="${bioLid(l.id)}"><h3>${esc(l.id)} · ${esc(l.t)}</h3><div class="kq"><b>In this lesson:</b> ${bmd(l.goal)}</div>
  ${l.blocks.map(b=>`<h4>${bmd(b[0])}</h4><ul>${b[1].map(x=>`<li>${bmd(x)}</li>`).join('')}</ul>`).join('')}
  <div class="gm-row bio-lrow"><button class="btn" data-bsec="cards" data-l="${esc(l.id)}">Flashcards for ${esc(l.id)}</button><button class="btn" data-bsec="quiz" data-l="${esc(l.id)}">Quiz me on ${esc(l.id)}</button></div></div>`).join('')}
 <div class="bio-next">${prev?`<button class="btn" data-bunit="${bioKey(prev)}">← Unit ${prev.num}: ${esc(prev.name)}</button>`:'<span></span>'}${next?`<button class="btn pri" data-bunit="${bioKey(next)}">Unit ${next.num}: ${esc(next.name)} →</button>`:''}</div>`;
 body.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{const t=document.getElementById(b.dataset.jump);if(t){t.scrollIntoView({block:'start'});const h=t.querySelector('h3');h.setAttribute('tabindex','-1');h.focus({preventScroll:true})}});
}

/* Key terms */
function bioTerms(body){const u=curBio;let known=bioKnown();
 const les=id=>(u.lessons.find(l=>l.id===id)||{}).t||'';
 body.innerHTML=`<h2>Key terms</h2><p class="lead">All ${u.terms.length} terms in Unit ${u.num}. Tick the ones you know; flashcards can then skip them.</p>
 <div class="ctrl" style="margin-top:14px"><input type="search" class="bio-filter" id="btFilter" placeholder="Filter terms (try: ${esc(u.terms[Math.min(3,u.terms.length-1)][1])})" aria-label="Filter terms"><span class="bio-count" id="btCount" aria-live="polite"></span></div>
 <div class="ref"><table class="stack bio-terms"><thead><tr><th>Term</th><th>Meaning</th><th>Lesson</th><th>Know it</th></tr></thead><tbody>${u.terms.map((t,i)=>`<tr data-i="${i}"><td>${esc(t[1])}</td><td>${esc(t[2])}</td><td>${esc(t[0])} ${esc(les(t[0]))}</td><td><label class="bio-known"><input type="checkbox" data-k="${esc(tKey(u,t))}"${known[tKey(u,t)]?' checked':''} aria-label="I know ${esc(t[1])}"></label></td></tr>`).join('')}</tbody></table></div>`;
 const rows=[...body.querySelectorAll('tbody tr')];
 const filt=()=>{const q=$('#btFilter').value.trim().toLowerCase();let n=0;rows.forEach(r=>{const t=u.terms[+r.dataset.i],on=!q||(t[1]+' '+t[2]).toLowerCase().includes(q);r.hidden=!on;if(on)n++});$('#btCount').textContent=q?`${n} of ${u.terms.length} terms`:''};
 $('#btFilter').addEventListener('input',filt);
 body.querySelector('tbody').addEventListener('change',e=>{const c=e.target.closest('[data-k]');if(!c)return;known=bioSetKnown(c.dataset.k,c.checked);drawBioStat()});
}

/* Flashcards */
function bioCards(body){const u=curBio;let deck=[],fi=0,flipped=false,mode='t',only=false;
 body.innerHTML=`<h2>Flashcards</h2><p class="lead">Tap the card (or press space) to flip it. Mark each one "Know it" or "Still learning." Your progress follows your account.</p>
 <div class="cardzone">
 <div class="ctrl"><select id="bfDeck" aria-label="Deck"><option value="all">All Unit ${u.num} lessons</option>${u.lessons.map(l=>`<option value="${esc(l.id)}">${esc(l.id)} ${esc(l.t)}</option>`).join('')}</select>
 <select id="bfMode" aria-label="Show first"><option value="t">Show term first</option><option value="d">Show definition first</option></select>
 <label style="display:flex;gap:6px;align-items:center;font-size:15px"><input type="checkbox" id="bfOnly" style="width:20px;height:20px"> Only cards I'm still learning</label></div>
 <div class="flash" id="bfCard" tabindex="0" role="button" aria-label="Flashcard, press to flip"><div class="t" id="bfTxt"></div><small id="bfHint">tap to flip</small></div>
 <div class="ctrl"><button class="btn" id="bfPrev">Previous</button><button class="btn" id="bfBad">Still learning</button><button class="btn pri" id="bfGood">Know it</button><button class="btn" id="bfNext">Next</button><button class="btn" id="bfShuf">Shuffle</button></div>
 <div class="meter"><i id="bfBar"></i></div><div id="bfStat" style="font-size:14px;color:var(--mut)"></div></div>`;
 const dk=$('#bfDeck');dk.value=u.lessons.some(l=>l.id===bioCardLesson)?bioCardLesson:'all';
 const build=()=>{const k=bioKnown();const L=dk.value;deck=u.terms.filter(t=>(L==='all'||t[0]===L)&&(!only||!k[tKey(u,t)]));fi=0;flipped=false;draw()};
 const draw=()=>{const k=bioKnown(),pool=u.terms.filter(t=>dk.value==='all'||t[0]===dk.value),kn=pool.filter(t=>k[tKey(u,t)]).length;
  $('#bfBar').style.width=(pool.length?kn/pool.length*100:0)+'%';
  if(!deck.length){$('#bfTxt').textContent=only?'You know every card in this deck. Nice!':'No cards here.';$('#bfTxt').className='t';$('#bfHint').textContent='';$('#bfStat').textContent=`${kn} of ${pool.length} known`;return}
  const t=deck[fi],showTerm=(mode==='t')!==flipped;
  $('#bfTxt').textContent=showTerm?t[1]:t[2];$('#bfTxt').className=showTerm?'t':'d';
  $('#bfHint').textContent=flipped?'tap to flip back':'tap to flip';
  $('#bfStat').textContent=`Card ${fi+1} of ${deck.length} · ${kn} of ${pool.length} known${k[tKey(u,t)]?' · you marked this one known':''}`};
 const flip=()=>{if(!deck.length)return;flipped=!flipped;draw()};
 const step=d=>{if(!deck.length)return;fi=(fi+d+deck.length)%deck.length;flipped=false;draw()};
 const mark=on=>{if(!deck.length)return;const t=deck[fi];bioSetKnown(tKey(u,t),on);drawBioStat();if(only&&on){deck.splice(fi,1);if(fi>=deck.length)fi=0;flipped=false;draw()}else step(1)};
 $('#bfCard').onclick=flip;$('#bfCard').onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();flip()}};
 $('#bfPrev').onclick=()=>step(-1);$('#bfNext').onclick=()=>step(1);$('#bfGood').onclick=()=>mark(true);$('#bfBad').onclick=()=>mark(false);
 $('#bfShuf').onclick=()=>{deck=sh(deck);fi=0;flipped=false;draw()};
 dk.onchange=()=>{bioCardLesson=dk.value;build()};$('#bfMode').onchange=e=>{mode=e.target.value;flipped=false;draw()};$('#bfOnly').onchange=e=>{only=e.target.checked;build()};
 build();
}

/* Practice test */
function bioQuiz(body){const u=curBio;
 const qid=i=>u.id+':'+i;
 body.innerHTML=`<h2>Practice test</h2><p class="lead">${u.quiz.length} questions on Unit ${u.num}. You get ${P.correctAnswer} points for every right answer, plus a ${P.goodTestBonus}-point bonus for finishing with ${P.goodTestPct}% or better. Questions you haven't seen come first.</p>
 <div class="ctrl" style="margin-top:12px"><select id="bqLes" aria-label="Lesson"><option value="all">All Unit ${u.num} lessons</option>${u.lessons.map(l=>`<option value="${esc(l.id)}">${esc(l.id)} ${esc(l.t)}</option>`).join('')}</select>
 <select id="bqLen" aria-label="Test length"><option value="10">10 questions</option><option value="20">20 questions</option><option value="999">Every question</option></select>
 <select id="bqMode" aria-label="Which questions"><option value="mix">Unseen first</option><option value="miss">Only ones I missed</option></select>
 <button class="btn pri" id="bqStart">Start test</button></div>
 <div class="qinfo" id="bqInfo"></div><div id="bqBox"></div>`;
 const ls=$('#bqLes');ls.value=u.lessons.some(l=>l.id===bioQuizLesson)?bioQuizLesson:'all';
 const info=()=>{const st=bioStore(),seen=st.get('bioSeen',{}),miss=st.get('bioMissed',{});const idx=u.quiz.map((q,i)=>i).filter(i=>ls.value==='all'||u.quiz[i][0]===ls.value);
  $('#bqInfo').textContent=`${idx.length} questions in this set · ${idx.filter(i=>seen[qid(i)]).length} seen · ${idx.filter(i=>miss[qid(i)]).length} missed`};
 ls.onchange=()=>{bioQuizLesson=ls.value;info()};
 $('#bqStart').onclick=start;info();
 function start(){const st=bioStore(),seen=st.get('bioSeen',{}),miss=st.get('bioMissed',{});
  let idx=u.quiz.map((q,i)=>i).filter(i=>ls.value==='all'||u.quiz[i][0]===ls.value);
  if($('#bqMode').value==='miss'){idx=idx.filter(i=>miss[qid(i)]);if(!idx.length){$('#bqBox').innerHTML='<div class="qend"><h3>Nothing to redo</h3><p>You haven\'t missed any questions in this set. Try "Unseen first."</p></div>';return}}
  const un=sh(idx.filter(i=>!seen[qid(i)])),se=sh(idx.filter(i=>seen[qid(i)]));
  const list=un.concat(se).slice(0,+$('#bqLen').value);
  let k=0,right=0;const wrong=[];
  const ask=()=>{const i=list[k],q=u.quiz[i],opts=sh(q[2].map((t,j)=>({t,ok:j===q[3]})));
   $('#bqBox').innerHTML=`<div class="qcard"><div class="qinfo" style="margin:0 0 6px">Question ${k+1} of ${list.length} · Lesson ${esc(q[0])} · <span id="bqScore">${right} right so far</span></div><div class="stem">${esc(q[1])}</div>${opts.map((o,j)=>`<button class="opt" data-j="${j}">${'ABCD'[j]}. ${esc(o.t)}</button>`).join('')}<div class="expl" id="bqExp" aria-live="polite"></div><div class="gm-row" id="bqNav" hidden><button class="btn pri" id="bqNext">${k+1<list.length?'Next question':'See my score'}</button></div></div>`;
   $('#bqBox').querySelectorAll('.opt').forEach(b=>b.onclick=()=>{const o=opts[+b.dataset.j];
    $('#bqBox').querySelectorAll('.opt').forEach(x=>{x.disabled=true;if(opts[+x.dataset.j].ok)x.classList.add('ok')});
    const s=bioStore(),sn=Object.assign({},s.get('bioSeen',{})),ms=Object.assign({},s.get('bioMissed',{}));sn[qid(i)]=1;
    if(o.ok){right++;delete ms[qid(i)]}else{b.classList.add('no');ms[qid(i)]=1;wrong.push(i)}
    s.set('bioSeen',sn);s.set('bioMissed',ms);
    window.dispatchEvent(new CustomEvent('ga:stat',{detail:{k:'q',ok:o.ok}}));
    $('#bqScore').textContent=`${right} right so far`;
    $('#bqExp').innerHTML=`<b class="${o.ok?'ok':'no'}" style="color:${o.ok?'#1f8a4c':'var(--red)'}">${o.ok?'Correct.':'Not quite.'}</b> ${esc(q[4])}`;
    $('#bqNav').hidden=false;const nb=$('#bqNext');nb.focus();nb.onclick=()=>{k++;if(k<list.length)ask();else done()}})};
  const done=()=>{const pct=list.length?Math.round(right/list.length*100):0;
   window.dispatchEvent(new CustomEvent('ga:stat',{detail:{k:'test',right,total:list.length}}));
   $('#bqBox').innerHTML=`<div class="qend"><h3>${right} of ${list.length} right · ${pct}%</h3><p>${pct>=P.goodTestPct?`You earned the ${P.goodTestBonus}-point bonus for scoring ${P.goodTestPct}% or better.`:`Score ${P.goodTestPct}% or better for a ${P.goodTestBonus}-point bonus.`}</p>
    ${wrong.length?`<h4 style="margin:14px 0 4px">Review what you missed</h4><ul>${wrong.map(i=>{const q=u.quiz[i];return `<li><b>${esc(q[1])}</b><br>Answer: ${esc(q[2][q[3]])}. ${esc(q[4])}</li>`}).join('')}</ul>`:'<p>Perfect score!</p>'}
    <div class="gm-row"><button class="btn pri" id="bqAgain">New test</button>${wrong.length?'<button class="btn" id="bqMiss">Redo the ones I missed</button>':''}<button class="btn" data-bsec="cards">Flashcards</button><button class="btn" data-go="board">Leaderboard</button></div></div>`;
   $('#bqAgain').onclick=()=>{$('#bqMode').value='mix';start()};const m=$('#bqMiss');if(m)m.onclick=()=>{$('#bqMode').value='miss';start()};
   info();$('#bqAgain').focus();window.scrollTo(0,0)};
  ask();info();
 }
}

/* Arcade */
function bioGames(body){const u=curBio;
 body.innerHTML=`<h2>Arcade</h2><p class="lead">Seven games built from Unit ${u.num}: sort terms into categories, match terms to meanings, guess the term from clues, and put biology processes in order. Every point goes on the leaderboard.</p>
 <p style="margin:10px 0 0"><button class="btn" data-go="suggest">Have an idea for a game? Suggest it</button></p>
 <div class="gm-hub"></div><div class="gm-play" hidden><div class="gm-row" style="margin:16px 0 12px"><button class="btn gm-back">← All games</button></div><div class="gm-stage" aria-live="polite"></div></div>`;
 initGames({root:body,data:bioData(u),bio:true});
}

/* Leaderboard */
function bioLb(body){body.innerHTML=`<h2>Leaderboard</h2><p class="lead">Points from every course and unit count toward the same leaderboard.</p><div class="ref" id="bLbBox"></div>`;renderBoard($('#bLbBox'))}

/* ---------- Server calls for names, friends, groups and Rhetoric saves ---------- */
const NEED4='This part of Grade A needs database update 4. Ask an admin to run grade-a-update-4.sql in Supabase.';
function rpcMsg(e){const m=String((e&&e.message)||e||'');
 if(/could not find the function|PGRST202|does not exist/i.test(m))return NEED4;
 if(isNet(e))return "Can't reach the Grade A server. Check your internet and try again.";
 return m.replace(/^ERROR:\s*/,'').replace(/\s*CONTEXT:.*$/s,'')}
Cloud.call=async function(n,a){const r=await sb.rpc(n,a||{});if(r.error)throw new Error(rpcMsg(r.error));return r.data};
Local.call=async function(n,a){a=a||{};
 if(n==='set_my_name'){const v=String(a.new_name||'').trim().replace(/\s+/g,' ').slice(0,40);if(v.length<2)throw new Error('Names need at least 2 characters.');if(/[<>]/.test(v))throw new Error("Names can't contain < or >.");const u=getUsers();if(u[me.email]){u[me.email].name=v;putUsers(u)}return v}
 if(n.startsWith('rhet_')){const k='ga:u:'+me.email+':rhet',L=LS.get(k,[]);
  if(n==='rhet_list')return L.slice().sort((x,y)=>String(y.updated_at).localeCompare(String(x.updated_at)));
  if(n==='rhet_delete'){LS.set(k,L.filter(x=>x.id!==a.rid));return 'deleted'}
  if(n==='rhet_save'){const now=new Date().toISOString();let it=a.rid&&L.find(x=>x.id===a.rid);
   if(it){it.title=a.rtitle||'';it.data=a.rdata||{};it.updated_at=now}else{it={id:a.rid||rid(),kind:a.rkind,title:a.rtitle||'',data:a.rdata||{},created_at:now,updated_at:now};L.push(it)}
   LS.set(k,L);return it.id}}
 throw new Error('Friends, study groups and calls work in the online version of Grade A (the website), not in device-only mode.')};
const rid=()=>(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,()=>(Math.random()*16|0).toString(16)));
const api=(n,a)=>B.call(n,a);
const when=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})};
const ago=s=>{const t=(Date.now()-new Date(s).getTime())/1000;if(t<60)return 'just now';if(t<3600)return Math.floor(t/60)+' min ago';if(t<86400)return Math.floor(t/3600)+' h ago';return new Date(s).toLocaleDateString([], {month:'short',day:'numeric'})};
const initial=n=>esc(String(n||'?').trim().charAt(0).toUpperCase()||'?');
const COURSE_OPTS=[['','Any course'],['apush','AP U.S. History'],['bio','Biology'],['rhet','Rhetoric']];
const courseName=c=>(COURSE_OPTS.find(x=>x[0]===c)||['',''])[1];

/* ---------- Edit your name ---------- */
const nameDlg=$('#gaNameDlg');
function openNameEdit(){if(!me)return;closeMenus();$('#nmInput').value=me.name;$('#nmErr').textContent='';nameDlg.showModal();$('#nmInput').select()}
$('#gaNameOpen').addEventListener('click',openNameEdit);
$('#nmCancel').addEventListener('click',()=>nameDlg.close());
$('#fName').addEventListener('submit',async e=>{e.preventDefault();const b=$('#nmSave');b.disabled=true;$('#nmErr').textContent='';
 try{const n=await api('set_my_name',{new_name:$('#nmInput').value});me.name=n;renderTop(cur);if(cur==='home')drawHome();if(cur==='people')drawPeople();nameDlg.close();toast('Name updated to '+n)}
 catch(err){$('#nmErr').textContent=err.message}finally{b.disabled=false}});

/* ---------- Friends & study groups page ---------- */
let SOC=null,socTimer=null,socLastQ='';
async function loadSocial(){try{SOC=await api('my_social');}catch(e){SOC={error:e.message}}updateSocBadge();return SOC}
function socPending(){if(!SOC||SOC.error)return 0;return (SOC.incoming||[]).length+(SOC.groups||[]).filter(g=>g.my_status==='invited').length}
function updateSocBadge(){const n=socPending();$$('.ga-socn').forEach(el=>{el.textContent=n;el.hidden=!n})}
function drawPeople(){const box=$('#pplBody');
 if(!CLOUD){box.innerHTML=`<div class="ga-note">Friends, study groups and calls work on the Grade A website, where everyone's accounts are shared. This copy is in device-only mode.</div>`;return}
 box.innerHTML='<p class="ga-lead">Loading…</p>';
 loadSocial().then(()=>{if(cur!=='people')return;renderPeople()})}
function renderPeople(){const box=$('#pplBody'),S=SOC;
 if(S.error){box.innerHTML=`<div class="ga-note">${esc(S.error)}</div>`;return}
 const inv=S.groups.filter(g=>g.my_status==='invited'),mine=S.groups.filter(g=>g.my_status==='member');
 box.innerHTML=`
 <section class="soc-card"><h2>Your name</h2><p class="ga-lead" style="margin:4px 0 12px">Other students see <b>${esc(me.name)}</b> on the leaderboard and in groups.</p><button class="btn" data-soc="name">Change my name</button></section>
 ${(S.incoming.length||inv.length)?`<section class="soc-card soc-hot"><h2>Waiting for you</h2><div class="soc-list">
  ${S.incoming.map(p=>`<div class="soc-row"><span class="soc-av">${initial(p.name)}</span><div class="soc-t"><b>${esc(p.name)}</b><small>wants to be friends · ${ago(p.at)}</small></div><button class="btn pri" data-fr-acc="${p.id}">Accept</button><button class="btn" data-fr-dec="${p.id}">Decline</button></div>`).join('')}
  ${inv.map(g=>`<div class="soc-row"><span class="soc-av grp">${initial(g.name)}</span><div class="soc-t"><b>${esc(g.name)}</b><small>${esc(g.invited_by||'Someone')} invited you to this study group${g.course?' · '+esc(courseName(g.course)):''}</small></div><button class="btn pri" data-gr-acc="${g.id}">Join</button><button class="btn" data-gr-dec="${g.id}">Decline</button></div>`).join('')}
 </div></section>`:''}
 <section class="soc-card"><h2>Study groups</h2><p class="ga-lead" style="margin:4px 0 12px">Chat, plan study sessions and meet on a call with audio, video and screen sharing (up to 6 people at once).</p>
  <div class="soc-groups">${mine.map(g=>{const n=(g.members||[]).filter(m=>m.status==='member').length;return `<button class="soc-gcard" data-open-group="${g.id}"><b>${esc(g.name)}</b><span>${g.course?esc(courseName(g.course))+' · ':''}${n} member${n===1?'':'s'}</span>${g.topic?`<small>${esc(g.topic)}</small>`:''}${g.next_session?`<em>Next: ${esc(g.next_session.title)} · ${esc(when(g.next_session.starts_at))}</em>`:''}</button>`}).join('')||'<p class="soc-empty">You\'re not in any study groups yet.</p>'}</div>
  <details class="soc-new"${mine.length?'':' open'}><summary>New study group</summary>
  <form id="fGroupNew" class="soc-form"><label>Name<input id="gnName" maxlength="60" required placeholder="e.g. Bio Unit 5 crew"></label><label>What you'll study<input id="gnTopic" maxlength="300" placeholder="e.g. Cell cycle and meiosis before the test"></label><label>Course<select id="gnCourse">${COURSE_OPTS.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label><p class="ga-err" id="gnErr" role="alert"></p><button class="btn pri">Create group</button></form></details>
 </section>
 <section class="soc-card"><h2>Find students</h2><p class="ga-lead" style="margin:4px 0 12px">Search by name. Only Grade A students with @bcp.org accounts show up.</p>
  <input type="search" id="socQ" class="bio-filter" placeholder="Type at least 2 letters of a name" aria-label="Search students by name" autocomplete="off"><div class="soc-list" id="socRes" aria-live="polite"></div></section>
 <section class="soc-card"><h2>Friends <span class="soc-count">${S.friends.length}</span></h2><div class="soc-list">
  ${S.friends.map(p=>`<div class="soc-row"><span class="soc-av">${initial(p.name)}</span><div class="soc-t"><b>${esc(p.name)}</b><small>${p.total} points</small></div>${mine.length?`<select class="soc-inv" data-inv-to="${p.id}" aria-label="Invite ${esc(p.name)} to a group"><option value="">Invite to a group…</option>${mine.map(g=>`<option value="${g.id}"${(g.members||[]).some(m=>m.id===p.id)?' disabled':''}>${esc(g.name)}${(g.members||[]).some(m=>m.id===p.id)?' (already in)':''}</option>`).join('')}</select>`:''}<button class="btn" data-fr-rm="${p.id}" data-nm="${esc(p.name)}">Remove</button></div>`).join('')||'<p class="soc-empty">No friends yet. Search for classmates above.</p>'}
  ${S.outgoing.length?`<h3 class="soc-sub">Requests you sent</h3>${S.outgoing.map(p=>`<div class="soc-row"><span class="soc-av dim">${initial(p.name)}</span><div class="soc-t"><b>${esc(p.name)}</b><small>waiting · sent ${ago(p.at)}</small></div><button class="btn" data-fr-rm="${p.id}" data-cancel="1">Cancel</button></div>`).join('')}`:''}
 </div></section>`;
 let qt=null;const qi=$('#socQ');qi.addEventListener('input',e=>{clearTimeout(qt);const q=e.target.value.trim();socLastQ=q;qt=setTimeout(()=>doSearch(q),280)});
 if(socLastQ){qi.value=socLastQ;doSearch(socLastQ)}
 $('#fGroupNew').addEventListener('submit',async e=>{e.preventDefault();$('#gnErr').textContent='';const b=e.target.querySelector('button');b.disabled=true;
  try{const id=await api('group_create',{gname:$('#gnName').value,gtopic:$('#gnTopic').value,gcourse:$('#gnCourse').value});toast('Study group created');await loadSocial();show('group',{group:id})}catch(err){$('#gnErr').textContent=err.message}finally{b.disabled=false}});
}
async function doSearch(q){const box=$('#socRes');if(!box)return;if(q.length<2){box.innerHTML='';return}
 try{const R=await api('search_students',{q});if($('#socQ').value.trim()!==q)return;
  box.innerHTML=R.map(p=>`<div class="soc-row"><span class="soc-av">${initial(p.name)}</span><div class="soc-t"><b>${esc(p.name)}</b><small>${p.total} points</small></div>${p.rel==='friend'?'<span class="soc-tag">Friends</span>':p.rel==='sent'?'<span class="soc-tag">Requested</span>':p.rel==='received'?`<button class="btn pri" data-fr-acc="${p.id}">Accept request</button>`:`<button class="btn pri" data-fr-add="${p.id}">Add friend</button>`}</div>`).join('')||`<p class="soc-empty">No students named "${esc(q)}".</p>`}
 catch(e){box.innerHTML=`<p class="ga-err">${esc(e.message)}</p>`}}
async function socAct(fn,ok){try{const r=await fn();if(ok)toast(ok);await loadSocial();if(cur==='people')renderPeople();if(cur==='group')renderGroup();return r}catch(e){toast(e.message)}}
document.addEventListener('click',async e=>{const t=e.target.closest('[data-fr-add],[data-fr-acc],[data-fr-dec],[data-fr-rm],[data-gr-acc],[data-gr-dec],[data-open-group],[data-soc]');if(!t)return;
 const d=t.dataset;
 if(d.soc==='name'){openNameEdit();return}
 if(d.openGroup){show('group',{group:d.openGroup});return}
 t.disabled=true;
 if(d.frAdd){const r=await socAct(()=>api('friend_request',{target:d.frAdd}));if(r)toast(r==='friends'?'You\'re now friends':'Friend request sent')}
 else if(d.frAcc)await socAct(()=>api('friend_respond',{other:d.frAcc,accept:true}),'You\'re now friends');
 else if(d.frDec)await socAct(()=>api('friend_respond',{other:d.frDec,accept:false}),'Request declined');
 else if(d.frRm){if(!d.cancel&&!confirm(`Remove ${d.nm} from your friends?`)){t.disabled=false;return}await socAct(()=>api('friend_remove',{other:d.frRm}),d.cancel?'Request cancelled':'Friend removed')}
 else if(d.grAcc){await socAct(()=>api('group_respond',{g:d.grAcc,accept:true}),'Joined the group');show('group',{group:d.grAcc})}
 else if(d.grDec)await socAct(()=>api('group_respond',{g:d.grDec,accept:false}),'Invite declined');
 t.disabled=false});
document.addEventListener('change',async e=>{const s=e.target.closest('[data-inv-to]');if(!s||!s.value)return;const g=s.value;s.disabled=true;
 const r=await socAct(()=>api('group_invite',{g,target:s.dataset.invTo}));if(r)toast(r==='already'?'Already in that group':'Invite sent');s.disabled=false;s.value=''});

/* ---------- One study group: members, sessions, chat ---------- */
let curGroup=null,grpFeed=null,grpCh=null,grpPoll=null;
function grp(){return SOC&&SOC.groups?SOC.groups.find(g=>g.id===curGroup):null}
async function enterGroup(id){curGroup=id;$('#grpBody').innerHTML='<p class="ga-lead">Loading…</p>';
 await loadSocial();const g=grp();if(!g||g.my_status!=='member'){$('#grpBody').innerHTML='<div class="ga-note">You\'re not a member of this group (or it was deleted). <button class="btn" data-go="people">Back to friends & groups</button></div>';return}
 document.title=g.name+' · Grade A';renderTop('group');await refreshFeed();renderGroup();startGroupLive(id)}
async function refreshFeed(){if(!curGroup)return;try{grpFeed=await api('group_feed',{g:curGroup})}catch(e){grpFeed={error:e.message}}}
function stopGroupLive(){clearInterval(grpPoll);grpPoll=null;if(grpCh&&sb){try{sb.removeChannel(grpCh)}catch(e){}}grpCh=null}
function startGroupLive(id){stopGroupLive();
 grpPoll=setInterval(async()=>{if(cur!=='group'||document.hidden)return;const n=(grpFeed&&grpFeed.messages||[]).length;await refreshFeed();if((grpFeed.messages||[]).length!==n)drawChat(true)},15000);
 if(!sb)return;try{sb.realtime.setAuth&&sb.realtime.setAuth()}catch(e){}
 grpCh=sb.channel('grp:'+id,{config:{private:true,broadcast:{self:false}}});
 grpCh.on('broadcast',{event:'msg'},async()=>{await refreshFeed();drawChat(true)}).on('broadcast',{event:'sess'},async()=>{await refreshFeed();drawSessions()}).subscribe()}
function grpPing(ev){try{grpCh&&grpCh.send({type:'broadcast',event:ev,payload:{at:Date.now()}})}catch(e){}}
function renderGroup(){const g=grp(),box=$('#grpBody');if(!g)return;const owner=g.owner===me.id;
 const members=(g.members||[]),friends=(SOC.friends||[]).filter(f=>!members.some(m=>m.id===f.id));
 box.innerHTML=`<div class="grp-head"><div><p class="ga-kicker">Study group${g.course?' · '+esc(courseName(g.course)):''}</p><h1 class="ga-title">${esc(g.name)}</h1>${g.topic?`<p class="ga-lead">${esc(g.topic)}</p>`:''}</div>
  <div class="grp-acts"><button class="btn pri grp-call" data-call="${g.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 10l5-3v10l-5-3M3 7h12v10H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Start or join the call</button>${owner?'<button class="btn" id="grpEdit">Edit group</button>':''}<button class="btn" id="grpLeave">Leave group</button></div></div>
  <div class="grp-grid"><div>
   <section class="soc-card"><h2>Chat</h2><div class="grp-chat" id="grpChat" aria-live="polite"></div><form id="fChat" class="grp-say"><input id="chatIn" maxlength="2000" placeholder="Message the group" aria-label="Message the group" autocomplete="off"><button class="btn pri">Send</button></form></section>
   <section class="soc-card"><h2>Planned study sessions</h2><div id="grpSess"></div>
    <details class="soc-new"><summary>Plan a session</summary><form id="fSess" class="soc-form"><label>Title<input id="ssTitle" maxlength="100" required placeholder="e.g. Mitosis cram"></label><label>Topics<input id="ssTopic" maxlength="500" placeholder="e.g. PMAT, checkpoints, meiosis vs. mitosis"></label>
    <div class="soc-2"><label>Starts<input type="datetime-local" id="ssAt" required></label><label>Length<select id="ssMin"><option value="30">30 min</option><option value="45">45 min</option><option value="60" selected>1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option></select></label></div><p class="ga-err" id="ssErr" role="alert"></p><button class="btn pri">Add session</button></form></details></section>
  </div><div>
   <section class="soc-card"><h2>Members <span class="soc-count">${members.filter(m=>m.status==='member').length}</span></h2><div class="soc-list">
   ${members.map(m=>`<div class="soc-row"><span class="soc-av${m.status==='invited'?' dim':''}">${initial(m.name)}</span><div class="soc-t"><b>${esc(m.name)}${m.id===me.id?' (you)':''}</b><small>${m.role==='owner'?'Owner':m.status==='invited'?'Invited, hasn\'t joined yet':'Member'}</small></div>${owner&&m.id!==me.id?`<button class="btn" data-rm-mem="${m.id}" data-nm="${esc(m.name)}">${m.status==='invited'?'Cancel invite':'Remove'}</button>`:''}</div>`).join('')}</div>
   <h3 class="soc-sub">Invite a friend</h3>${friends.length?`<div class="soc-inv-row"><select id="grpInvSel" aria-label="Friend to invite">${friends.map(f=>`<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select><button class="btn" id="grpInvBtn">Invite</button></div>`:'<p class="soc-empty">All your friends are here already, or add friends on the <button class="ga-link" data-go="people">Friends & groups</button> page.</p>'}</section>
  </div></div>`;
 drawChat();drawSessions();
 const d=new Date(Date.now()+864e5);d.setMinutes(0,0,0);const pad=n=>String(n).padStart(2,'0');$('#ssAt').value=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
 $('#fChat').addEventListener('submit',async e=>{e.preventDefault();const i=$('#chatIn'),v=i.value.trim();if(!v)return;i.disabled=true;
  try{await api('group_post',{g:curGroup,msg:v});i.value='';grpPing('msg');await refreshFeed();drawChat(true)}catch(err){toast(err.message)}finally{i.disabled=false;i.focus()}});
 $('#fSess').addEventListener('submit',async e=>{e.preventDefault();$('#ssErr').textContent='';const b=e.target.querySelector('button');b.disabled=true;
  try{const at=new Date($('#ssAt').value);if(isNaN(at))throw new Error('Pick a date and time.');
   await api('group_session_add',{g:curGroup,stitle:$('#ssTitle').value,stopic:$('#ssTopic').value,scourse:g.course||'',sstart:at.toISOString(),smin:+$('#ssMin').value});
   grpPing('sess');toast('Session planned');$('#ssTitle').value='';$('#ssTopic').value='';e.target.closest('details').open=false;await refreshFeed();drawSessions();loadSocial()}catch(err){$('#ssErr').textContent=err.message}finally{b.disabled=false}});
 const ib=$('#grpInvBtn');if(ib)ib.onclick=()=>socAct(()=>api('group_invite',{g:curGroup,target:$('#grpInvSel').value}),'Invite sent');
 $('#grpLeave').onclick=async()=>{if(!confirm(owner&&members.filter(m=>m.status==='member').length>1?'Leave this group? Another member will become the owner.':owner?'You\'re the only member, so leaving deletes the group. Continue?':'Leave this group?'))return;
  try{await api('group_leave',{g:curGroup});toast('You left the group');await loadSocial();show('people')}catch(err){toast(err.message)}};
 const eb=$('#grpEdit');if(eb)eb.onclick=async()=>{const n=prompt('Group name',g.name);if(n==null)return;const t=prompt('What the group studies',g.topic||'');if(t==null)return;socAct(()=>api('group_update',{g:curGroup,gname:n,gtopic:t,gcourse:g.course||''}),'Group updated')};
 box.querySelectorAll('[data-rm-mem]').forEach(b=>b.onclick=()=>{if(confirm(`Remove ${b.dataset.nm} from the group?`))socAct(()=>api('group_remove_member',{g:curGroup,target:b.dataset.rmMem}),'Removed')});
}
function drawChat(stick){const el=$('#grpChat');if(!el)return;const F=grpFeed||{};
 if(F.error){el.innerHTML=`<p class="ga-err">${esc(F.error)}</p>`;return}
 const near=el.scrollHeight-el.scrollTop-el.clientHeight<80;
 el.innerHTML=(F.messages||[]).map(m=>`<div class="msg${m.user_id===me.id?' me':''}"><span class="soc-av sm">${initial(m.name)}</span><div><b>${esc(m.name)}</b> <small>${ago(m.created_at)}</small>${m.user_id===me.id||(grp()&&grp().owner===me.id)?`<button class="msg-x" data-del-msg="${m.id}" aria-label="Delete message">×</button>`:''}<p>${esc(m.body)}</p></div></div>`).join('')||'<p class="soc-empty">No messages yet. Say hi!</p>';
 if(stick!==false||near)el.scrollTop=el.scrollHeight;
 el.querySelectorAll('[data-del-msg]').forEach(b=>b.onclick=async()=>{try{await api('group_delete_message',{mid:+b.dataset.delMsg});grpPing('msg');await refreshFeed();drawChat()}catch(e){toast(e.message)}})}
function sessLive(s){const st=new Date(s.starts_at).getTime(),now=Date.now();return now>=st-10*60000&&now<=st+s.minutes*60000}
function drawSessions(){const el=$('#grpSess');if(!el)return;const S=(grpFeed&&grpFeed.sessions)||[];
 el.innerHTML=S.map(s=>{const live=sessLive(s),past=Date.now()>new Date(s.starts_at).getTime()+s.minutes*60000;return `<div class="sess${live?' live':''}${past?' past':''}"><div><b>${esc(s.title)}</b><small>${esc(when(s.starts_at))} · ${s.minutes} min · planned by ${esc(s.by)}</small>${s.topic?`<p>${esc(s.topic)}</p>`:''}</div>${live?`<button class="btn pri" data-call="${curGroup}">Join now</button>`:''}${s.mine||(grp()&&grp().owner===me.id)?`<button class="btn" data-del-sess="${s.id}">Delete</button>`:''}</div>`}).join('')||'<p class="soc-empty">No sessions planned. Plan one so everyone knows when to meet.</p>';
 el.querySelectorAll('[data-del-sess]').forEach(b=>b.onclick=async()=>{try{await api('group_session_delete',{sid:+b.dataset.delSess});grpPing('sess');await refreshFeed();drawSessions();loadSocial()}catch(e){toast(e.message)}})}
document.addEventListener('click',e=>{const c=e.target.closest('[data-call]');if(c){e.preventDefault();show('call',{group:c.dataset.call})}});

/* ---------- Study-group calls: audio, video and screen share, browser to browser (up to 6) ---------- */
const CALL_MAX=6;
const ICE={iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]};
let CALL=null;
const callIcon={
 mic:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 11a7 7 0 0014 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 cam:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 10l5-3v10l-5-3M3 7h12v10H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
 scr:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 20h8M12 16v4M12 13V7M9 10l3-3 3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 end:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2.5a10 10 0 00-7 0V15l-3 1.5z" fill="currentColor"/></svg>',
 off:'<svg class="slash" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'};

function drawCallLobby(gid){const g=grp(),box=$('#callBody');stopGroupLive();
 if(!CLOUD){box.innerHTML='<div class="ga-note">Calls work on the Grade A website, not in device-only mode.</div>';return}
 if(!g){box.innerHTML='<div class="ga-note">You\'re not in this study group. <button class="btn" data-go="people">Friends & groups</button></div>';return}
 if(!navigator.mediaDevices||!window.RTCPeerConnection){box.innerHTML='<div class="ga-note">This browser can\'t do calls. Try a recent Chrome, Edge, Firefox or Safari.</div>';return}
 if(CALL&&CALL.gid===gid){drawCallRoom();return}
 if(CALL)callLeave(true);
 box.innerHTML=`<div class="call-lobby"><p class="ga-kicker">Study group call</p><h1 class="ga-title">${esc(g.name)}</h1>
  <p class="ga-lead">Talk, see each other and share your screen. Up to ${CALL_MAX} people at once. Your browser will ask to use your microphone and camera.</p>
  <div class="call-pre"><video id="prevV" autoplay playsinline muted></video><div class="call-pre-ph" id="prevPh">Camera preview</div></div>
  <div class="call-opts"><label><input type="checkbox" id="preMic" checked> Microphone on</label><label><input type="checkbox" id="preCam" checked> Camera on</label></div>
  <p class="call-who" id="lobbyWho"></p>
  <div class="gm-row"><button class="btn pri" id="callJoin">Join call</button><button class="btn" data-back-group="${gid}">Back to the group</button></div>
  <p class="ga-err" id="callErr" role="alert"></p>
  <details class="call-help"><summary>Trouble connecting?</summary><p>Calls connect browser to browser. If people can't see or hear each other, one of you is probably on a network that blocks it (some school Wi-Fi does). Try a phone hotspot or home Wi-Fi. If your browser says the camera or microphone is blocked, allow it in the address bar's site settings and reload.</p></details></div>`;
 previewStart();
 $('#callJoin').onclick=()=>callJoin(gid,$('#preMic').checked,$('#preCam').checked);
 $('#preCam').onchange=previewStart;
 peekCall(gid);
}
let prevStream=null;
async function previewStart(){previewStop();const v=$('#prevV');if(!v)return;
 if(!$('#preCam').checked){$('#prevPh').hidden=false;$('#prevPh').textContent='Camera off';return}
 try{prevStream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:360}},audio:false});if(!$('#prevV')){previewStop();return}v.srcObject=prevStream;$('#prevPh').hidden=true}
 catch(e){$('#prevPh').hidden=false;$('#prevPh').textContent=camErr(e)}}
function previewStop(){if(prevStream){prevStream.getTracks().forEach(t=>t.stop());prevStream=null}}
function camErr(e){const n=e&&e.name;if(n==='NotAllowedError'||n==='SecurityError')return 'Camera or microphone is blocked. Allow it in your browser\'s site settings.';if(n==='NotFoundError')return 'No camera or microphone found.';if(n==='NotReadableError')return 'Another app is using your camera or microphone.';return 'Couldn\'t start the camera or microphone.'}
let peekCh=null;
function peekCall(gid){if(!sb)return;try{peekCh&&sb.removeChannel(peekCh)}catch(e){}
 peekCh=sb.channel('call:'+gid,{config:{private:true,presence:{key:'peek-'+me.id}}});
 const upd=()=>{const st=peekCh.presenceState(),names=Object.entries(st).filter(([k])=>!k.startsWith('peek-')).map(([k,v])=>(v[0]&&v[0].name)||'Someone');const el=$('#lobbyWho');if(el)el.textContent=names.length?`In the call now: ${names.join(', ')}${names.length>=CALL_MAX?' (full)':''}`:'Nobody is in the call yet. Join and others will see you there.'};
 peekCh.on('presence',{event:'sync'},upd).subscribe(s=>{if(s==='SUBSCRIBED')upd()})}
function stopPeek(){if(peekCh&&sb){try{sb.removeChannel(peekCh)}catch(e){}}peekCh=null}

async function callJoin(gid,wantMic,wantCam){const err=$('#callErr'),btn=$('#callJoin');err.textContent='';btn.disabled=true;btn.textContent='Joining…';
 previewStop();stopPeek();
 let stream=new MediaStream();
 if(wantMic||wantCam){try{stream=await navigator.mediaDevices.getUserMedia({audio:wantMic?{echoCancellation:true,noiseSuppression:true,autoGainControl:true}:false,video:wantCam?{width:{ideal:640},height:{ideal:360},frameRate:{ideal:24}}:false})}
  catch(e){if(wantCam&&wantMic){try{stream=await navigator.mediaDevices.getUserMedia({audio:true});toast('Camera unavailable, joined with audio only')}catch(e2){err.textContent=camErr(e2)+' You can still join to listen.'}}else err.textContent=camErr(e)+' You can still join to listen.'}}
 const g=grp();
 CALL={watch:setInterval(callWatch,2000),gid,name:g?g.name:'Study group',local:stream,cam:stream.getVideoTracks()[0]||null,mic:stream.getAudioTracks()[0]||null,screen:null,peers:new Map(),states:{},ch:null,joinedAt:Date.now()};
 try{sb.realtime.setAuth&&await sb.realtime.setAuth()}catch(e){}
 const ch=sb.channel('call:'+gid,{config:{private:true,presence:{key:me.id},broadcast:{self:false}}});CALL.ch=ch;
 ch.on('broadcast',{event:'sig'},({payload})=>{if(CALL&&payload&&payload.to===me.id)onSignal(payload)})
   .on('broadcast',{event:'st'},({payload})=>{if(!CALL||!payload)return;CALL.states[payload.id]=payload;updTile(payload.id)})
   .on('broadcast',{event:'bye'},({payload})=>{if(CALL&&payload&&CALL.peers.has(payload.id)){dropPeer(payload.id);drawTiles()}})
   .on('presence',{event:'sync'},syncPeers)
   .subscribe(async s=>{if(!CALL||CALL.ch!==ch)return;
    if(s==='SUBSCRIBED'){await ch.track({id:me.id,name:me.name,at:CALL.joinedAt});sendState();drawCallRoom()}
    else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'){const m='Couldn\'t connect to the call. Check your internet, or make sure you\'re still in this group.';callLeave(true);drawCallLobby(gid);const e2=$('#callErr');if(e2)e2.textContent=m}});
 history.replaceState(gaState(),'',location.pathname+location.search);
}
function others(){if(!CALL||!CALL.ch)return[];const st=CALL.ch.presenceState();return Object.entries(st).filter(([k])=>k!==me.id&&!k.startsWith('peek-')).map(([k,v])=>Object.assign({id:k},v[0]||{}))}
function syncPeers(){if(!CALL)return;const list=others();
 const ahead=list.filter(p=>(p.at||0)<CALL.joinedAt||((p.at||0)===CALL.joinedAt&&p.id<me.id)).length;
 if(ahead>=CALL_MAX){toast(`This call is full (${CALL_MAX} people). Try again soon.`);const gid=CALL.gid;callLeave(true);show('group',{group:gid});return}
 for(const p of list){if(!CALL.peers.has(p.id))makePeer(p.id,p.name);else CALL.peers.get(p.id).name=p.name||CALL.peers.get(p.id).name}
 const now=Date.now();for(const [id,p] of CALL.peers){if(list.some(x=>x.id===id))p.missing=0;else if(!p.missing)p.missing=now}
 drawTiles();sendState()}
function callWatch(){if(!CALL)return;const now=Date.now();
 for(const [id,p] of [...CALL.peers]){
  if(p.missing&&now-p.missing>6000){dropPeer(id);drawTiles();continue}
  const st=p.pc.connectionState;
  if((st==='new'||st==='failed')&&now-p.born>6000&&now-(p.kick||0)>6000&&p.pc.signalingState==='stable'&&!p.makingOffer){p.kick=now;p.makingOffer=true;
   p.pc.setLocalDescription().then(()=>sendSig({to:id,desc:p.pc.localDescription.toJSON()})).catch(()=>{}).finally(()=>{p.makingOffer=false})}
  else if(st==='closed'){dropPeer(id);makePeer(id,p.name);drawTiles()}}}
function sendSig(m){try{CALL&&CALL.ch&&CALL.ch.send({type:'broadcast',event:'sig',payload:Object.assign({from:me.id},m)})}catch(e){}}
function sendState(){if(!CALL||!CALL.ch)return;try{CALL.ch.send({type:'broadcast',event:'st',payload:{id:me.id,mic:!!(CALL.mic&&CALL.mic.enabled),cam:!!(CALL.cam&&CALL.cam.enabled),screen:!!CALL.screen}})}catch(e){}}
function outVideo(){return CALL.screen||CALL.cam}
function makePeer(id,name){const pc=new RTCPeerConnection(ICE);
 const p={id,name:name||'Someone',pc,polite:me.id<id,makingOffer:false,ignoreOffer:false,stream:new MediaStream(),aSender:null,vSender:null,born:Date.now(),missing:0};
 CALL.peers.set(id,p);
 if(CALL.mic)p.aSender=pc.addTrack(CALL.mic,CALL.local);
 const v=outVideo();if(v)p.vSender=pc.addTrack(v,CALL.local);
 pc.ontrack=e=>{const tr=e.track;p.stream.getTracks().filter(t=>t.kind===tr.kind&&t!==tr).forEach(t=>p.stream.removeTrack(t));if(!p.stream.getTracks().includes(tr))p.stream.addTrack(tr);tr.onunmute=()=>updTile(id);tr.onended=()=>updTile(id);attach(id)};
 pc.onicecandidate=({candidate})=>{if(candidate)sendSig({to:id,cand:candidate.toJSON()})};
 pc.onnegotiationneeded=async()=>{try{p.makingOffer=true;await pc.setLocalDescription();sendSig({to:id,desc:pc.localDescription.toJSON()})}catch(e){console.warn(e)}finally{p.makingOffer=false}};
 pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'){try{pc.restartIce()}catch(e){}}updTile(id)};
 return p}
async function onSignal(m){let p=CALL.peers.get(m.from);if(p&&p.pc.connectionState==='closed'){dropPeer(m.from);p=null}if(!p){const o=others().find(x=>x.id===m.from);p=makePeer(m.from,o&&o.name);drawTiles()}p.missing=0;const pc=p.pc;
 try{if(m.desc){const offer=m.desc.type==='offer',collision=offer&&(p.makingOffer||pc.signalingState!=='stable');p.ignoreOffer=!p.polite&&collision;if(p.ignoreOffer)return;
   await pc.setRemoteDescription(m.desc);if(offer){await pc.setLocalDescription();sendSig({to:m.from,desc:pc.localDescription.toJSON()})}}
  else if(m.cand){try{await pc.addIceCandidate(m.cand)}catch(e){if(!p.ignoreOffer)console.warn(e)}}}catch(e){console.warn('call signal',e)}}
function dropPeer(id){const p=CALL.peers.get(id);if(!p)return;try{p.pc.close()}catch(e){}CALL.peers.delete(id);delete CALL.states[id]}
async function setOutVideo(track){for(const p of CALL.peers.values()){if(p.vSender)await p.vSender.replaceTrack(track).catch(()=>{});else if(track)p.vSender=p.pc.addTrack(track,CALL.local)}}

function drawCallRoom(){const box=$('#callBody');if(!CALL)return;
 box.innerHTML=`<div class="call-room"><div class="call-top"><b>${esc(CALL.name)}</b><span id="callCount"></span></div><div class="call-grid" id="callGrid"></div>
  <div class="call-bar" role="toolbar" aria-label="Call controls">
   <button class="call-btn" id="cbMic" aria-pressed="false">${callIcon.mic}${callIcon.off}<span>Mic</span></button>
   <button class="call-btn" id="cbCam" aria-pressed="false">${callIcon.cam}${callIcon.off}<span>Camera</span></button>
   <button class="call-btn" id="cbScr" aria-pressed="false">${callIcon.scr}<span>Share screen</span></button>
   <button class="call-btn end" id="cbEnd">${callIcon.end}<span>Leave</span></button></div></div>`;
 $('#cbMic').onclick=toggleMic;$('#cbCam').onclick=toggleCam;$('#cbScr').onclick=toggleScreen;
 $('#cbEnd').onclick=()=>{const gid=CALL.gid;callLeave();show('group',{group:gid})};
 drawTiles();updBar()}
function tileHTML(id,name,mine){return `<div class="call-tile${mine?' me':''}" data-tile="${esc(id)}"><video autoplay playsinline${mine?' muted':''}></video><div class="call-ph"><span class="soc-av lg">${initial(name)}</span></div><div class="call-nm"><span class="mic-off" hidden>${callIcon.mic}${callIcon.off}</span>${esc(name)}${mine?' (you)':''}<i class="call-st"></i></div></div>`}
function drawTiles(){const grid=$('#callGrid');if(!grid||!CALL)return;
 const want=[me.id,...CALL.peers.keys()];
 grid.querySelectorAll('[data-tile]').forEach(t=>{if(!want.includes(t.dataset.tile))t.remove()});
 if(!grid.querySelector(`[data-tile="${me.id}"]`))grid.insertAdjacentHTML('afterbegin',tileHTML(me.id,me.name,true));
 for(const p of CALL.peers.values())if(!grid.querySelector(`[data-tile="${CSS.escape(p.id)}"]`))grid.insertAdjacentHTML('beforeend',tileHTML(p.id,p.name,false));
 grid.dataset.n=want.length;$('#callCount').textContent=`${want.length} of ${CALL_MAX} in the call`;
 attach(me.id);for(const id of CALL.peers.keys())attach(id)}
function attach(id){const t=document.querySelector(`#callGrid [data-tile="${CSS.escape(id)}"]`);if(!t)return;const v=t.querySelector('video');
 const s=id===me.id?new MediaStream([outVideo()].filter(Boolean)):CALL.peers.get(id)&&CALL.peers.get(id).stream;
 if(id===me.id){if(!v.srcObject||v.srcObject.getVideoTracks()[0]!==outVideo())v.srcObject=s}else if(s&&v.srcObject!==s)v.srcObject=s;
 const pr=v.play();if(pr&&pr.catch)pr.catch(()=>{});updTile(id)}
function updTile(id){const t=document.querySelector(`#callGrid [data-tile="${CSS.escape(id)}"]`);if(!t||!CALL)return;
 let camOn,micOn,scr,status='';
 if(id===me.id){camOn=!!(outVideo()&&outVideo().enabled&&outVideo().readyState==='live');micOn=!!(CALL.mic&&CALL.mic.enabled);scr=!!CALL.screen}
 else{const s=CALL.states[id]||{},p=CALL.peers.get(id),vt=p&&p.stream.getVideoTracks()[0];camOn=!!(vt&&vt.readyState==='live'&&(s.cam!==false||s.screen));micOn=s.mic!==false;scr=!!s.screen;
  const cs=p&&p.pc.connectionState;status=cs==='connected'?'':cs==='failed'?'Can\'t connect':cs==='disconnected'?'Reconnecting…':'Connecting…'}
 t.classList.toggle('nocam',!camOn);t.classList.toggle('scr',scr);t.classList.toggle('mirror',id===me.id&&!scr);
 t.querySelector('.mic-off').hidden=micOn;t.querySelector('.call-st').textContent=status?' · '+status:''}
function updBar(){if(!CALL)return;const m=$('#cbMic'),c=$('#cbCam'),s=$('#cbScr');if(!m)return;
 const micOn=!!(CALL.mic&&CALL.mic.enabled),camOn=!!(CALL.cam&&CALL.cam.enabled);
 m.classList.toggle('off',!micOn);m.setAttribute('aria-pressed',String(!micOn));m.querySelector('span').textContent=micOn?'Mute':'Unmute';m.setAttribute('aria-label',micOn?'Mute microphone':'Unmute microphone');
 c.classList.toggle('off',!camOn);c.setAttribute('aria-pressed',String(!camOn));c.querySelector('span').textContent=camOn?'Stop video':'Start video';
 s.classList.toggle('on',!!CALL.screen);s.setAttribute('aria-pressed',String(!!CALL.screen));s.querySelector('span').textContent=CALL.screen?'Stop sharing':'Share screen';
 if(!navigator.mediaDevices.getDisplayMedia)s.hidden=true;updTile(me.id)}
async function toggleMic(){if(!CALL)return;
 if(!CALL.mic){try{const s=await navigator.mediaDevices.getUserMedia({audio:true});CALL.mic=s.getAudioTracks()[0];CALL.local.addTrack(CALL.mic);for(const p of CALL.peers.values())p.aSender=p.pc.addTrack(CALL.mic,CALL.local)}catch(e){toast(camErr(e));return}}
 else CALL.mic.enabled=!CALL.mic.enabled;updBar();sendState()}
async function toggleCam(){if(!CALL)return;
 if(!CALL.cam){try{const s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:360}}});CALL.cam=s.getVideoTracks()[0];CALL.local.addTrack(CALL.cam);if(!CALL.screen)await setOutVideo(CALL.cam)}catch(e){toast(camErr(e));return}}
 else CALL.cam.enabled=!CALL.cam.enabled;attach(me.id);updBar();sendState()}
async function toggleScreen(){if(!CALL)return;
 if(CALL.screen){stopScreen();return}
 try{const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15}},audio:false});CALL.screen=s.getVideoTracks()[0];CALL.screen.onended=stopScreen;await setOutVideo(CALL.screen);attach(me.id);updBar();sendState();toast('You\'re sharing your screen')}
 catch(e){if(e&&e.name!=='NotAllowedError')toast('Couldn\'t share your screen.')}}
async function stopScreen(){if(!CALL||!CALL.screen)return;const t=CALL.screen;CALL.screen=null;t.onended=null;t.stop();await setOutVideo(CALL.cam||null);attach(me.id);updBar();sendState()}
function callLeave(quiet){if(!CALL)return;const c=CALL;clearInterval(c.watch);try{c.ch&&c.ch.send({type:'broadcast',event:'bye',payload:{id:me.id}})}catch(e){}CALL=null;
 for(const p of c.peers.values()){try{p.pc.close()}catch(e){}}
 [c.local&&c.local.getTracks(),c.screen?[c.screen]:[],c.cam?[c.cam]:[],c.mic?[c.mic]:[]].flat().filter(Boolean).forEach(t=>{try{t.stop()}catch(e){}});
 if(c.ch&&sb){try{c.ch.untrack()}catch(e){}try{sb.removeChannel(c.ch)}catch(e){}}
 if(!quiet)toast('You left the call')}
window.addEventListener('pagehide',()=>{callLeave(true);previewStop()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-back-group]');if(b){e.preventDefault();show('group',{group:b.dataset.backGroup})}});
window.__gaCall=()=>CALL;

/* ---------- Rhetoric course: debate & speech tools ---------- */
const RH=window.RHET||{bible:[],motions:[],drills:[],extemp:[],formats:{},cardRubric:[],sessionTopics:[],sources:[],jargon:[]};
const RH_TABS=[['bible','Debate Bible'],['drills','Drills'],['round','Practice round'],['rounds','My rounds'],['motions','Motions'],['cards','Cards'],['extemp','Extemp'],['articles','Speech reader'],['stats','Grades vs effort'],['sessions','Study sessions']];
let rhSec='bible',RIT=null,rhRound=null,rhExt=null;
const ARCH=['Fairness vs. Inequity','Pragmatism vs. Ideology','Prevention vs. Reaction','Freedom vs. Security','Competence vs. Negligence','Innovation vs. Tradition','Localism vs. Centralization','Community vs. Individualism','Economic Growth vs. Stewardship','Simplicity vs. Nuance'];
const pick=a=>a[Math.floor(Math.random()*a.length)];
const mmss=s=>{s=Math.max(0,Math.round(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const today=()=>new Date().toISOString();
async function rhItems(force){if(!RIT||force){try{RIT=await api('rhet_list')}catch(e){RIT=[];toast(e.message)}}return RIT}
async function rhSave(it){const id=await api('rhet_save',{rid:it.id||null,rkind:it.kind,rtitle:it.title||'',rdata:it.data||{}});it.id=id;it.updated_at=today();if(!it.created_at)it.created_at=it.updated_at;
 if(RIT){const i=RIT.findIndex(x=>x.id===id);if(i>=0)RIT[i]=it;else RIT.unshift(it)}return it}
async function rhDel(id){await api('rhet_delete',{rid:id});if(RIT)RIT=RIT.filter(x=>x.id!==id)}
const rhSaveSoon=debounce(it=>rhSave(it).catch(e=>toast(e.message)),900);

/* ---- shell ---- */
function enterRhet(sec,o={}){curCourse='rhet';
 $('#rhNav').innerHTML=RH_TABS.map(([k,l])=>`<button class="ga-ntab" data-rsec="${k}">${l}</button>`).join('');
 openRhet(sec||'bible',{push:false,anim:o.anim})}
function openRhet(sec,o={}){if(!RH_TABS.some(t=>t[0]===sec))sec='bible';
 if(rhSec!==sec)timerStopAll();rhSec=sec;$('#v-rhet').dataset.sec=sec;
 $$('#rhNav .ga-ntab').forEach(b=>{const on=b.dataset.rsec===sec;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 const body=$('#rhBody');body.classList.remove('ga-in');void body.offsetWidth;body.classList.add('ga-in');
 ({bible:rhBible,drills:rhDrills,round:rhRoundPage,rounds:rhRounds,motions:rhMotions,cards:rhCards,extemp:rhExtemp,articles:rhArticles,stats:rhStats,sessions:rhSessions})[sec](body);
 const label=RH_TABS.find(t=>t[0]===sec)[1];document.title=label+' · Rhetoric · Grade A';
 if(o.push!==false)history.pushState(gaState(),'',location.pathname+location.search);
 if(!o.keepScroll)window.scrollTo(0,0);
 if(o.anim!==false)playIntro(label,'Rhetoric','rhet');
 const bc=$('#gaCrumbs b:last-child');if(bc)bc.textContent=label}
document.addEventListener('click',e=>{const s=e.target.closest('[data-rsec]');if(s){e.preventDefault();openRhet(s.dataset.rsec)}});

/* ---- timers ---- */
const TIMERS=new Set();
function timerStopAll(){TIMERS.forEach(t=>t.stop());TIMERS.clear()}
let actx=null;function beep(n=2){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();for(let i=0;i<n;i++){const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=880;o.connect(g);g.connect(actx.destination);const t=actx.currentTime+i*.35;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.25,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.25);o.start(t);o.stop(t+.3)}}catch(e){}}
function makeTimer(el,secs,opt={}){let left=secs,total=secs,run=false,t0=0,iv=null,used=0;
 el.classList.add('rh-timer');el.innerHTML=`<div class="rt-face" aria-live="off"><b class="rt-time">${mmss(left)}</b><small class="rt-lab">${esc(opt.label||'')}</small></div><div class="rt-btns"><button class="btn pri rt-go">Start</button><button class="btn rt-reset">Reset</button></div>`;
 const face=el.querySelector('.rt-time'),go=el.querySelector('.rt-go');
 const draw=()=>{face.textContent=(left<0?'+':'')+mmss(Math.abs(left));el.classList.toggle('warn',left<=30&&left>0);el.classList.toggle('over',left<=0)};
 const tick=()=>{const now=Date.now(),d=(now-t0)/1000;t0=now;used+=d;const before=left;left-=d;if(before>30&&left<=30)beep(1);if(before>0&&left<=0){beep(3);if(opt.onEnd)opt.onEnd()}draw()};
 const T={start(){if(run)return;run=true;t0=Date.now();iv=setInterval(tick,250);go.textContent='Pause';TIMERS.add(T);if(opt.onStart)opt.onStart()},
  pause(){if(!run)return;tick();run=false;clearInterval(iv);go.textContent='Resume'},
  stop(){run=false;clearInterval(iv)},reset(s){T.stop();total=s||total;left=total;go.textContent='Start';draw()},
  set(s,label){T.reset(s);el.querySelector('.rt-lab').textContent=label||''},get used(){return used},get running(){return run}};
 go.onclick=()=>run?T.pause():T.start();el.querySelector('.rt-reset').onclick=()=>T.reset();draw();return T}

/* ---- recordings: kept on this device (IndexedDB) ---- */
const RecDB={db:null,async open(){if(this.db)return this.db;return this.db=await new Promise((res,rej)=>{const r=indexedDB.open('gradeA-recordings',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('rec',{keyPath:'id'});s.createIndex('ref','ref')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})},
 async tx(mode,fn){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('rec',mode),s=t.objectStore('rec');const out=fn(s);t.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);t.onerror=()=>rej(t.error)})},
 put(r){return this.tx('readwrite',s=>s.put(r))},del(id){return this.tx('readwrite',s=>s.delete(id))},
 async list(ref){const db=await this.open();return new Promise((res,rej)=>{const q=db.transaction('rec').objectStore('rec').index('ref').getAll(ref);q.onsuccess=()=>res((q.result||[]).filter(r=>r.user===me.id).sort((a,b)=>a.at-b.at));q.onerror=()=>rej(q.error)})}};
function recorder(el,ref,label){let mr=null,chunks=[],t0=0,iv=null,stream=null;
 el.classList.add('rh-rec');
 el.innerHTML=`<div class="rr-row"><button class="btn rr-go"><i class="rr-dot"></i>Record</button><span class="rr-t" aria-live="polite"></span><small class="rr-note">Recordings stay on this device.</small></div><div class="rr-list"></div>`;
 const go=el.querySelector('.rr-go'),tt=el.querySelector('.rr-t'),list=el.querySelector('.rr-list');
 const draw=async()=>{let L=[];try{L=await RecDB.list(ref)}catch(e){}
  list.innerHTML=L.map(r=>{const u=URL.createObjectURL(r.blob);return `<div class="rr-item"><span>${esc(r.label||'Recording')} · ${mmss(r.dur)} · ${new Date(r.at).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span><audio controls preload="none" src="${u}"></audio><a class="btn" href="${u}" download="${esc((r.label||'recording').replace(/[^\w -]+/g,''))}.${r.ext}">Download</a><button class="btn" data-rdel="${r.id}">Delete</button></div>`}).join('');
  list.querySelectorAll('[data-rdel]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this recording?'))return;await RecDB.del(b.dataset.rdel);draw()})};
 const stop=()=>{if(mr&&mr.state!=='inactive')mr.stop()};
 go.onclick=async()=>{if(mr&&mr.state==='recording'){stop();return}
  if(!window.MediaRecorder||!navigator.mediaDevices){toast('This browser can\'t record audio.');return}
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}catch(e){toast(camErr(e));return}
  const type=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
  mr=new MediaRecorder(stream,type?{mimeType:type}:undefined);chunks=[];t0=Date.now();
  mr.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  mr.onstop=async()=>{clearInterval(iv);stream.getTracks().forEach(t=>t.stop());go.innerHTML='<i class="rr-dot"></i>Record';go.classList.remove('on');tt.textContent='';
   const blob=new Blob(chunks,{type:mr.mimeType||type||'audio/webm'}),ext=/mp4/.test(blob.type)?'m4a':/ogg/.test(blob.type)?'ogg':'webm';
   try{await RecDB.put({id:rid(),ref,user:me.id,label:typeof label==='function'?label():label,blob,ext,at:Date.now(),dur:(Date.now()-t0)/1000});toast('Recording saved on this device')}catch(e){toast('Couldn\'t save the recording: '+e.message)}draw()};
  mr.start(1000);go.innerHTML='<i class="rr-dot"></i>Stop recording';go.classList.add('on');iv=setInterval(()=>tt.textContent='Recording '+mmss((Date.now()-t0)/1000),500)};
 draw();return{stop,get on(){return !!(mr&&mr.state==='recording')}}}

/* ---- self-grade widget (grade 1-10 + minutes) ---- */
function gradeForm(it,mins){const d=it.data;return `<div class="rh-grade"><label>How did it go? <b class="rg-val">${d.grade||'–'}</b>/10<input type="range" min="1" max="10" step="1" value="${d.grade||6}" class="rg-in" aria-label="Your grade from 1 to 10"></label><label>Minutes of work<input type="number" min="0" max="600" class="rg-min" value="${d.minutes!=null?d.minutes:Math.round(mins||0)}"></label></div>`}
function bindGrade(box,it,on){const r=box.querySelector('.rg-in'),v=box.querySelector('.rg-val'),m=box.querySelector('.rg-min');
 r.oninput=()=>{v.textContent=r.value;it.data.grade=+r.value;on&&on()};m.oninput=()=>{it.data.minutes=Math.max(0,+m.value||0);on&&on()};if(!it.data.grade){it.data.grade=+r.value}if(it.data.minutes==null)it.data.minutes=+m.value||0}

/* ---- Debate Bible ---- */
function rhBible(body){body.innerHTML=`<h2>Debate Bible</h2><p class="lead">${esc(RH.credit)}</p>
 <div class="bio-chips">${RH.bible.map(l=>`<button class="bio-chip" data-jump="rb-${l.id}">${esc(l.t)}</button>`).join('')}</div>
 ${RH.bible.map(l=>`<div class="sec bio-lesson" id="rb-${l.id}"><h3>${esc(l.t)}</h3>${l.blocks.map(b=>`<h4>${bmd(b[0])}</h4><ul>${b[1].map(x=>`<li>${bmd(x)}</li>`).join('')}</ul>`).join('')}</div>`).join('')}
 <div class="bio-next"><span></span><button class="btn pri" data-rsec="drills">Practice it: Drills →</button></div>`;
 body.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{const t=document.getElementById(b.dataset.jump);if(t)t.scrollIntoView({block:'start'})})}

/* ---- Drills ---- */
function rhDrills(body){const kinds=[...new Set(RH.drills.map(d=>d.kind))];
 body.innerHTML=`<h2>Drills</h2><p class="lead">Short speaking drills from the Debate Bible. Record yourself, play it back, then check yourself honestly. Your score goes into Grades vs effort.</p>
 <div class="bio-chips" id="drK"><button class="bio-chip on" data-k="">All</button>${kinds.map(k=>`<button class="bio-chip" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
 <div class="rh-cards" id="drList"></div><div id="drRun"></div>`;
 const list=k=>{$('#drList').innerHTML=RH.drills.filter(d=>!k||d.kind===k).map(d=>`<button class="rh-card" data-drill="${d.id}"><small>${esc(d.kind)} · ${mmss(d.sec)}</small><b>${esc(d.t)}</b><span>${esc(d.p.slice(0,110))}${d.p.length>110?'…':''}</span></button>`).join('')};
 list('');$('#drK').onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;$$('#drK .bio-chip').forEach(x=>x.classList.toggle('on',x===b));list(b.dataset.k)};
 $('#drList').onclick=e=>{const b=e.target.closest('[data-drill]');if(b)runDrill(RH.drills.find(d=>d.id===b.dataset.drill))}}
function runDrill(d){const box=$('#drRun');timerStopAll();const it={kind:'drill',title:d.t,data:{drill:d.id,kind:d.kind,at:today(),checks:[]}};
 let extra='';if(d.id==='archetype'){it.data.motion=pick(RH.motions)[2];it.data.arch=pick(ARCH);extra=`<div class="rh-draw"><b>Motion:</b> ${esc(it.data.motion)}<br><b>Archetype:</b> ${esc(it.data.arch)}</div>`}
 else if(d.id==='overview'||d.id==='impromptu'||d.id==='cxask'){it.data.motion=pick(RH.motions)[2];extra=`<div class="rh-draw"><b>Motion:</b> ${esc(it.data.motion)} <button class="btn" id="drRe">Draw another</button></div>`}
 box.innerHTML=`<div class="rh-panel" id="drPanel"><div class="rh-ph"><small>${esc(d.kind)} drill</small><h3>${esc(d.t)}</h3><button class="btn" id="drClose">Close</button></div><p class="rh-prompt">${esc(d.p)}</p>${extra}
  <div class="rh-two"><div id="drTimer"></div><div id="drRec"></div></div>
  <h4>Check yourself</h4><div class="rh-checks">${d.check.map((c,i)=>`<label><input type="checkbox" data-ci="${i}"> ${esc(c)}</label>`).join('')}</div>
  <div id="drGrade"></div><div class="gm-row"><button class="btn pri" id="drSave">Save this drill</button></div></div>`;
 const T=makeTimer($('#drTimer'),d.sec,{label:'speaking time'});recorder($('#drRec'),'drill:'+d.id,()=>d.t);
 const re=$('#drRe');if(re)re.onclick=()=>{it.data.motion=pick(RH.motions)[2];re.parentElement.innerHTML=`<b>Motion:</b> ${esc(it.data.motion)} <button class="btn" id="drRe">Draw another</button>`;runDrillRebind()};
 function runDrillRebind(){const r=$('#drRe');if(r)r.onclick=()=>{it.data.motion=pick(RH.motions)[2];r.parentElement.innerHTML=`<b>Motion:</b> ${esc(it.data.motion)} <button class="btn" id="drRe">Draw another</button>`;runDrillRebind()}}
 const setG=()=>{const n=$$('#drPanel [data-ci]').filter(c=>c.checked).length;it.data.checks=$$('#drPanel [data-ci]').map(c=>c.checked);it.data.grade=Math.max(1,Math.round(n/d.check.length*10));$('#drPanel .rg-in').value=it.data.grade;$('#drPanel .rg-val').textContent=it.data.grade};
 $('#drGrade').innerHTML=gradeForm(it,0);bindGrade($('#drGrade'),it);$$('#drPanel [data-ci]').forEach(c=>c.onchange=setG);
 $('#drClose').onclick=()=>{timerStopAll();box.innerHTML=''};
 $('#drSave').onclick=async()=>{if(!it.data.minutes)it.data.minutes=Math.max(1,Math.round(T.used/60));try{await rhSave(it);toast('Drill saved');timerStopAll();box.innerHTML=''}catch(e){toast(e.message)}};
 box.scrollIntoView({block:'start'})}

/* ---- Flow editor ---- */
function flowEditor(el,it,cols,onChange){const F=it.data.flow=it.data.flow||{rows:[]};if(!F.rows.length)for(let i=0;i<4;i++)F.rows.push(cols.map(()=>''));
 F.rows.forEach(r=>{while(r.length<cols.length)r.push('')});
 const draw=()=>{el.innerHTML=`<div class="flow-wrap"><table class="flow"><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}<th class="fx"></th></tr></thead><tbody>${F.rows.map((r,i)=>`<tr>${cols.map((c,j)=>`<td><textarea rows="2" data-r="${i}" data-c="${j}" aria-label="${esc(c)}, row ${i+1}">${esc(r[j]||'')}</textarea></td>`).join('')}<td class="fx"><button class="flow-x" data-delrow="${i}" aria-label="Delete row ${i+1}">×</button></td></tr>`).join('')}</tbody></table></div><div class="gm-row"><button class="btn" data-addrow>Add argument row</button><small class="rr-note">Each row is one argument. Write each speech's answer in its column.</small></div>`;
  el.querySelectorAll('textarea').forEach(a=>{grow(a);a.oninput=()=>{F.rows[+a.dataset.r][+a.dataset.c]=a.value;grow(a);onChange()}});
  el.querySelectorAll('[data-delrow]').forEach(b=>b.onclick=()=>{const i=+b.dataset.delrow;if(F.rows[i].some(x=>x.trim())&&!confirm('Delete this row?'))return;F.rows.splice(i,1);draw();onChange()});
  el.querySelector('[data-addrow]').onclick=()=>{F.rows.push(cols.map(()=>''));draw();onChange();const t=el.querySelectorAll('tbody tr:last-child textarea')[0];t&&t.focus()}};
 const grow=a=>{a.style.height='auto';a.style.height=Math.min(320,a.scrollHeight+2)+'px'};draw()}

/* ---- Practice round ---- */
function rhRoundPage(body){if(rhRound){drawRound(body,rhRound);return}
 const f0='parli';
 body.innerHTML=`<h2>Practice round</h2><p class="lead">Set up a round, then run it with speech timers, a flow and a recording for every speech. When you're done, grade yourself; it's saved in My rounds.</p>
 <form id="fRound" class="soc-form rh-setup"><label>Format<select id="rfFmt">${Object.entries(RH.formats).map(([k,f])=>`<option value="${k}"${k===f0?' selected':''}>${esc(f.name)}</option>`).join('')}</select></label>
 <label>Motion or resolution<textarea id="rfMot" rows="2" required placeholder="Pick one below or type your own"></textarea></label>
 <div class="gm-row"><button type="button" class="btn" id="rfRand">Random NYPDL motion</button><button type="button" class="btn" data-rsec="motions">Browse motions</button></div>
 <div class="soc-2"><label>Your side<select id="rfSide"><option>Government / Aff</option><option>Opposition / Neg</option></select></label><label>Partner (optional)<input id="rfPart" maxlength="60"></label></div>
 <div class="soc-2"><label>Opponents (optional)<input id="rfOpp" maxlength="80"></label><label>Judge (optional)<input id="rfJudge" maxlength="60"></label></div>
 <button class="btn pri">Start round</button></form>`;
 if(window.__rhMotion){$('#rfMot').value=window.__rhMotion;window.__rhMotion=null}
 $('#rfRand').onclick=()=>{$('#rfMot').value=pick(RH.motions)[2]};
 $('#fRound').onsubmit=async e=>{e.preventDefault();const fmt=$('#rfFmt').value,mot=$('#rfMot').value.trim();if(!mot){toast('Add a motion first');return}
  const it={kind:'round',title:mot.slice(0,300),data:{format:fmt,motion:mot,side:$('#rfSide').value,partner:$('#rfPart').value,opp:$('#rfOpp').value,judge:$('#rfJudge').value,at:today(),started:Date.now(),result:'',notes:'',flow:{rows:[]}}};
  try{await rhSave(it);rhRound=it;drawRound(body,it)}catch(err){toast(err.message)}}}
function drawRound(body,it){const d=it.data,F=RH.formats[d.format]||RH.formats.parli,cols=F.speeches.map(s=>s[0]);
 body.innerHTML=`<div class="rh-ph"><div><small>${esc(F.name)} · ${esc(d.side)} · ${new Date(d.at).toLocaleDateString()}</small><h2 style="margin:4px 0">${esc(d.motion)}</h2>${d.partner||d.opp||d.judge?`<p class="lead" style="margin:0">${[d.partner&&'Partner: '+esc(d.partner),d.opp&&'Vs. '+esc(d.opp),d.judge&&'Judge: '+esc(d.judge)].filter(Boolean).join(' · ')}</p>`:''}</div><button class="btn" id="rdClose">Close round</button></div>
 <div class="rh-two"><div><h4>Timer</h4><div class="bio-chips" id="rdSp"><button class="bio-chip" data-sp="prep">Prep · ${F.prep} min</button>${F.speeches.map((s,i)=>`<button class="bio-chip" data-sp="${i}" title="${esc(s[1])}">${esc(s[0])} · ${s[2]}</button>`).join('')}</div><div id="rdTimer"></div></div>
 <div><h4>Record a speech</h4><select id="rdRecSp" aria-label="Which speech to record">${F.speeches.map((s,i)=>`<option value="${i}">${esc(s[0])}: ${esc(s[1])}</option>`).join('')}</select><div id="rdRec"></div></div></div>
 <h4>Flow</h4><div id="rdFlow"></div>
 <h4>After the round</h4><div class="soc-form"><label>Result<select id="rdRes"><option value="">No decision yet</option><option value="W"${d.result==='W'?' selected':''}>Won</option><option value="L"${d.result==='L'?' selected':''}>Lost</option></select></label>
 <label>Notes: what worked, what to fix next time<textarea id="rdNotes" rows="3">${esc(d.notes||'')}</textarea></label><div id="rdGrade"></div></div>
 <div class="gm-row"><button class="btn pri" id="rdSave">Save round</button><span class="rr-note" id="rdSaved"></span></div>`;
 const save=()=>{$('#rdSaved').textContent='Saving…';rhSaveSoon(it);setTimeout(()=>{const s=$('#rdSaved');if(s)s.textContent='Saved'},1400)};
 const T=makeTimer($('#rdTimer'),F.prep*60,{label:'Prep'});
 $('#rdSp').onclick=e=>{const b=e.target.closest('[data-sp]');if(!b)return;$$('#rdSp .bio-chip').forEach(x=>x.classList.toggle('on',x===b));const i=b.dataset.sp;if(i==='prep')T.set(F.prep*60,'Prep');else{T.set(F.speeches[+i][2]*60,F.speeches[+i][1]);$('#rdRecSp').value=i}};
 recorder($('#rdRec'),'round:'+it.id,()=>{const s=F.speeches[+$('#rdRecSp').value];return s[0]+' · '+d.motion.slice(0,40)});
 flowEditor($('#rdFlow'),it,cols,save);
 $('#rdGrade').innerHTML=gradeForm(it,(Date.now()-(d.started||Date.now()))/60000);bindGrade($('#rdGrade'),it,save);
 $('#rdRes').onchange=e=>{d.result=e.target.value;save()};$('#rdNotes').oninput=e=>{d.notes=e.target.value;save()};
 $('#rdSave').onclick=async()=>{try{await rhSave(it);toast('Round saved')}catch(e){toast(e.message)}};
 $('#rdClose').onclick=async()=>{timerStopAll();try{await rhSave(it)}catch(e){}rhRound=null;openRhet('rounds',{anim:false})}}

/* ---- My rounds ---- */
async function rhRounds(body){body.innerHTML='<h2>My rounds</h2><p class="lead">Loading…</p>';const L=(await rhItems()).filter(x=>x.kind==='round');if(rhSec!=='rounds')return;
 const w=L.filter(r=>r.data.result==='W').length,l=L.filter(r=>r.data.result==='L').length;
 body.innerHTML=`<h2>My rounds</h2><p class="lead">${L.length} round${L.length===1?'':'s'} saved${w+l?` · record ${w}–${l}`:''}. Flows and grades follow your account; recordings stay on the device you recorded them on.</p>
 <div class="gm-row"><button class="btn pri" id="rrNew">New practice round</button></div>
 <div class="ref"><table class="stack"><thead><tr><th>Date</th><th>Motion</th><th>Side</th><th>Result</th><th>Grade</th><th></th></tr></thead><tbody>${L.map(r=>`<tr><td>${new Date(r.data.at||r.created_at).toLocaleDateString()}</td><td>${esc(r.data.motion||r.title)}</td><td>${esc(r.data.side||'')}</td><td>${r.data.result==='W'?'Won':r.data.result==='L'?'Lost':'—'}</td><td>${r.data.grade?r.data.grade+'/10':'—'}</td><td><button class="btn" data-open-round="${r.id}">Open</button> <button class="btn" data-del-round="${r.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="6">No rounds yet. Start one in Practice round.</td></tr>'}</tbody></table></div>`;
 $('#rrNew').onclick=()=>{rhRound=null;openRhet('round')};
 body.querySelectorAll('[data-open-round]').forEach(b=>b.onclick=()=>{rhRound=L.find(r=>r.id===b.dataset.openRound);openRhet('round')});
 body.querySelectorAll('[data-del-round]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this round and its flow?'))return;try{await rhDel(b.dataset.delRound);rhRounds(body)}catch(e){toast(e.message)}})}

/* ---- Motions ---- */
async function rhMotions(body){const mine=(await rhItems()).filter(x=>x.kind==='motion');if(rhSec!=='motions')return;
 const groups={};RH.motions.forEach(m=>{(groups[m[0]]=groups[m[0]]||[]).push(m)});
 body.innerHTML=`<h2>Motion bank</h2><p class="lead">Parli motions from the NYPDL, word for word, plus any you add. ${RH.abbr.map(a=>`<b>${a[0]}</b> = ${esc(a[1])}`).join(' · ')}</p>
 <div class="gm-row"><button class="btn pri" id="mbRand">Draw 3 random motions</button></div><div id="mbDraw"></div>
 <h3>Your motions</h3><form id="fMot" class="rh-inline"><input id="mbNew" maxlength="300" placeholder="Add a motion (e.g. THW ban homework)" aria-label="New motion"><button class="btn">Add</button></form>
 <div class="mb-list">${mine.map(m=>`<div class="mb-item"><p>${esc(m.title)}</p><button class="btn" data-use="${esc(m.title)}">Practice</button><button class="btn" data-delmot="${m.id}">Delete</button></div>`).join('')||'<p class="soc-empty">None yet.</p>'}</div>
 ${Object.entries(groups).map(([src,L])=>`<h3>${esc(src)}</h3><div class="mb-list">${L.map(m=>`<div class="mb-item"><small>${esc(m[1])}</small><p>${esc(m[2])}</p><button class="btn" data-use="${esc(m[2])}">Practice</button></div>`).join('')}</div>`).join('')}`;
 $('#mbRand').onclick=()=>{const all=RH.motions.map(m=>m[2]).concat(mine.map(m=>m.title));const three=sh(all.slice()).slice(0,3);$('#mbDraw').innerHTML=`<div class="mb-list hot">${three.map(m=>`<div class="mb-item"><p>${esc(m)}</p><button class="btn pri" data-use="${esc(m)}">Practice this</button></div>`).join('')}</div>`};
 body.onclick=e=>{const u=e.target.closest('[data-use]');if(u){window.__rhMotion=u.dataset.use;rhRound=null;openRhet('round');return}
  const dm=e.target.closest('[data-delmot]');if(dm){rhDel(dm.dataset.delmot).then(()=>rhMotions(body)).catch(er=>toast(er.message))}};
 $('#fMot').onsubmit=async e=>{e.preventDefault();const v=$('#mbNew').value.trim();if(v.length<5){toast('Type the whole motion');return}try{await rhSave({kind:'motion',title:v.slice(0,300),data:{}});rhMotions(body)}catch(er){toast(er.message)}}}

/* ---- Cards ---- */
async function rhCards(body,edit){const L=(await rhItems()).filter(x=>x.kind==='card');if(rhSec!=='cards')return;
 const it=edit||{kind:'card',title:'',data:{tag:'',cite:'',text:'',checks:{},notes:''}},d=it.data;
 body.innerHTML=`<h2>Card grader</h2><p class="lead">Paste a card you cut. Grade it against the rubric; the automatic checks catch the easy misses. Graded cards are saved to your account.</p>
 <div class="rh-two"><div class="soc-form"><label>Tag<input id="cgTag" maxlength="400" value="${esc(d.tag)}" placeholder="One-sentence claim"></label><label>Cite<input id="cgCite" maxlength="600" value="${esc(d.cite)}" placeholder="Author, qualifications, date, publication, link"></label><label>Card text<textarea id="cgText" rows="9" placeholder="Paste the evidence">${esc(d.text)}</textarea></label></div>
 <div><h4>Automatic checks</h4><ul class="cg-auto" id="cgAuto"></ul><h4>Rubric</h4><div class="rh-checks">${RH.cardRubric.map(([k,l])=>`<label><input type="checkbox" data-rk="${k}"${d.checks[k]?' checked':''}> ${esc(l)}</label>`).join('')}</div>
 <p class="cg-score">Grade: <b id="cgScore"></b></p><label class="soc-form">Notes<textarea id="cgNotes" rows="2">${esc(d.notes||'')}</textarea></label>
 <div class="gm-row"><button class="btn pri" id="cgSave">${it.id?'Save changes':'Save graded card'}</button>${it.id?'<button class="btn" id="cgNew">New card</button>':''}</div></div></div>
 <h3>Graded cards <span class="soc-count">${L.length}</span></h3><div class="ref"><table class="stack"><thead><tr><th>Tag</th><th>Cite</th><th>Grade</th><th></th></tr></thead><tbody>${L.map(c=>`<tr><td>${esc(c.data.tag||c.title)}</td><td>${esc((c.data.cite||'').slice(0,80))}</td><td>${c.data.grade}/10</td><td><button class="btn" data-ec="${c.id}">Open</button> <button class="btn" data-dc="${c.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="4">No graded cards yet.</td></tr>'}</tbody></table></div>`;
 const auto=()=>{d.tag=$('#cgTag').value;d.cite=$('#cgCite').value;d.text=$('#cgText').value;
  const tw=d.tag.trim().split(/\s+/).filter(Boolean).length,yr=(d.cite.match(/\b(19|20)\d{2}\b/g)||[]).map(Number),now=new Date().getFullYear(),cw=d.text.trim().split(/\s+/).filter(Boolean).length;
  const jar=RH.jargon.filter(j=>new RegExp('\\b'+j+'\\b','i').test(d.tag+' '+d.text));
  const tagWords=d.tag.toLowerCase().match(/[a-z]{5,}/g)||[],hit=tagWords.filter(w=>d.text.toLowerCase().includes(w)).length;
  const rows=[[tw>=5&&/[.!?]$|\w$/.test(d.tag.trim()),tw?`Tag is ${tw} words${tw<5?': too short to be a full claim':''}`:'Add a tag'],
   [yr.length>0,yr.length?`Cite has a year (${Math.max(...yr)})${now-Math.max(...yr)>5?`: that's ${now-Math.max(...yr)} years old, check it's still true`:''}`:'No year found in the cite'],
   [/[,;]/.test(d.cite)&&d.cite.length>25,'Cite looks '+(d.cite.length>25?'complete enough':'too short: add author, qualifications, date and source')],
   [cw>=40,cw?`Card is ${cw} words${cw<40?': probably too short to warrant the tag':''}`:'Paste the card text'],
   [tagWords.length===0||hit/tagWords.length>=.3,tagWords.length?`${hit} of ${tagWords.length} key tag words appear in the card`:'Key tag words appear in the card'],
   [jar.length===0,jar.length?`Jargon a lay judge may not know: ${jar.join(', ')}`:'No debate jargon found']];
  $('#cgAuto').innerHTML=rows.map(([ok,t])=>`<li class="${ok?'ok':'no'}">${ok?'✓':'!'} ${esc(t)}</li>`).join('')};
 const score=()=>{RH.cardRubric.forEach(([k])=>d.checks[k]=!!body.querySelector(`[data-rk="${k}"]`).checked);const n=Object.values(d.checks).filter(Boolean).length;d.grade=Math.max(1,Math.round(n/RH.cardRubric.length*10));$('#cgScore').textContent=`${d.grade}/10 (${n} of ${RH.cardRubric.length} rubric checks)`};
 ['#cgTag','#cgCite','#cgText'].forEach(s=>$(s).oninput=auto);body.querySelectorAll('[data-rk]').forEach(c=>c.onchange=score);$('#cgNotes').oninput=e=>d.notes=e.target.value;auto();score();
 $('#cgSave').onclick=async()=>{auto();score();if(!d.tag.trim()&&!d.text.trim()){toast('Add a tag or card text first');return}it.title=(d.tag||d.text).slice(0,300);try{await rhSave(it);toast('Card saved');rhCards(body)}catch(e){toast(e.message)}};
 const nw=$('#cgNew');if(nw)nw.onclick=()=>rhCards(body);
 body.querySelectorAll('[data-ec]').forEach(b=>b.onclick=()=>{rhCards(body,L.find(c=>c.id===b.dataset.ec));window.scrollTo(0,0)});
 body.querySelectorAll('[data-dc]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this card?'))return;await rhDel(b.dataset.dc).catch(e=>toast(e.message));rhCards(body)})}

/* ---- Extemp ---- */
const EXT_RUBRIC=[['joke','Attention-getter from a student\'s point of view, linked to the topic'],['sos','Said why an American audience should care'],['q','Read the question exactly and answered it directly'],['thesis','Umbrella thesis with three parallel subpoints'],['src','Used 7 dated sources (1 intro, 2 per subpoint)'],['type','Matched the question type (yes/no = proof; how should = solutions)'],['callback','Called the joke back in the subpoints and conclusion'],['time','Finished between 6:30 and 7:15']];
async function rhExtemp(body){if(rhExt){extRun(body,rhExt);return}
 const L=(await rhItems()).filter(x=>x.kind==='extemp');if(rhSec!=='extemp')return;const areas=[...new Set(RH.extemp.map(q=>q[0]))];
 body.innerHTML=`<h2>Extemp</h2><p class="lead">Draw three questions, pick one, prep for 30 minutes with the outline and source links, then give a 7-minute speech and record it.</p>
 <div class="gm-row"><select id="exArea" aria-label="Area"><option value="">US and international</option>${areas.map(a=>`<option>${esc(a)}</option>`).join('')}</select><button class="btn pri" id="exDraw">Draw 3 questions</button></div><div id="exPick"></div>
 <h3>Your extemp speeches <span class="soc-count">${L.length}</span></h3><div class="ref"><table class="stack"><thead><tr><th>Date</th><th>Question</th><th>Grade</th><th></th></tr></thead><tbody>${L.map(x=>`<tr><td>${new Date(x.data.at).toLocaleDateString()}</td><td>${esc(x.title)}</td><td>${x.data.grade?x.data.grade+'/10':'—'}</td><td><button class="btn" data-ox="${x.id}">Open</button> <button class="btn" data-dx="${x.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="4">None yet.</td></tr>'}</tbody></table></div>
 <h3>Question bank</h3><p class="lead">${RH.extemp.length} questions. These are written to stay relevant; check the news for the latest facts before you speak.</p>
 ${areas.map(a=>`<h4>${esc(a)}</h4><div class="mb-list">${RH.extemp.filter(q=>q[0]===a).map(q=>`<div class="mb-item"><small>${esc(q[1])}</small><p>${esc(q[2])}</p><button class="btn" data-exq="${esc(q[2])}">Prep this</button></div>`).join('')}</div>`).join('')}`;
 $('#exDraw').onclick=()=>{const a=$('#exArea').value,pool=RH.extemp.filter(q=>!a||q[0]===a),three=sh(pool.slice()).slice(0,3);
  $('#exPick').innerHTML=`<p class="lead">Pick one:</p><div class="mb-list hot">${three.map(q=>`<div class="mb-item"><small>${esc(q[0])} · ${esc(q[1])}</small><p>${esc(q[2])}</p><button class="btn pri" data-exq="${esc(q[2])}">Prep this one</button></div>`).join('')}</div>`};
 body.onclick=e=>{const q=e.target.closest('[data-exq]');if(q){startExt(body,q.dataset.exq);return}
  const o=e.target.closest('[data-ox]');if(o){rhExt=L.find(x=>x.id===o.dataset.ox);extRun(body,rhExt);return}
  const dx=e.target.closest('[data-dx]');if(dx&&confirm('Delete this extemp speech?'))rhDel(dx.dataset.dx).then(()=>rhExtemp(body)).catch(er=>toast(er.message))}}
function startExt(body,q){const meta=RH.extemp.find(x=>x[2]===q);
 rhExt={kind:'extemp',title:q,data:{q,keys:meta?meta[3]:q,at:today(),started:Date.now(),outline:{},checks:{}}};extRun(body,rhExt)}
const EXT_OUT=[['joke','Joke / attention-getter (student\'s point of view)'],['link','Link the joke to the topic'],['src0','Intro source (outlet + full date)'],['sos','Why Americans should care'],['thesis','Umbrella thesis: answer + 3 parallel reasons'],['sp1','Subpoint 1: claim, 2 dated sources, analysis, transition'],['sp2','Subpoint 2: claim, 2 dated sources, analysis, transition'],['sp3','Subpoint 3: claim, 2 dated sources, analysis'],['concl','Conclusion: answer, recap, joke callback']];
function extRun(body,it){const d=it.data;d.outline=d.outline||{};d.checks=d.checks||{};const yn=/^(will|can|is|are|does|do|should|has|have)\b/i.test(d.q)&&!/^how\b/i.test(d.q),how=/^how\b/i.test(d.q);
 body.innerHTML=`<div class="rh-ph"><div><small>Extemp · ${new Date(d.at).toLocaleDateString()}</small><h2 style="margin:4px 0">${esc(d.q)}</h2></div><button class="btn" id="exClose">Close</button></div>
 <div class="ga-note">${how?'<b>"How" question:</b> your three subpoints are <b>solutions</b>. In each, one source shows the problem and one shows the fix working somewhere. Pattern: problem → solution → reform → result.':yn?'<b>Yes/no question:</b> answer directly ("Yes." / "No."). Every subpoint proves the answer with both sources. No concessions, no "solutions" section.':'Answer the question directly in your thesis, then prove it three ways.'} Aim for about 1,100 words; intro 1:00–1:45.</div>
 <div class="rh-two"><div><h4>Prep (30 minutes)</h4><div id="exPrep"></div></div><div><h4>Speech (7 minutes)</h4><div id="exSpeak"></div></div></div>
 <h4>Find sources</h4><p class="rr-note">Opens a search for this topic on each outlet. Write down the exact date for every source.</p><div class="bio-chips">${RH.sources.map(([n,u])=>`<a class="bio-chip" target="_blank" rel="noopener" href="${u}${encodeURIComponent(d.keys)}">${esc(n)}</a>`).join('')}</div>
 <h4>Outline</h4><div class="soc-form ex-out">${EXT_OUT.map(([k,l])=>`<label>${esc(l)}<textarea rows="${k.startsWith('sp')?4:2}" data-ok="${k}">${esc(d.outline[k]||'')}</textarea></label>`).join('')}</div>
 <h4>Record your speech</h4><div id="exRec"></div>
 <h4>Check yourself</h4><div class="rh-checks">${EXT_RUBRIC.map(([k,l])=>`<label><input type="checkbox" data-xk="${k}"${d.checks[k]?' checked':''}> ${esc(l)}</label>`).join('')}</div><div id="exGrade"></div>
 <div class="gm-row"><button class="btn pri" id="exSave">Save</button><span class="rr-note" id="exSaved"></span></div>`;
 const save=()=>{if(!it.id&&!Object.values(d.outline).some(x=>x&&x.trim()))return;$('#exSaved').textContent='Saving…';rhSaveSoon(it);setTimeout(()=>{const s=$('#exSaved');if(s)s.textContent='Saved'},1400)};
 makeTimer($('#exPrep'),30*60,{label:'Prep time'});makeTimer($('#exSpeak'),7*60,{label:'Speaking time'});
 recorder($('#exRec'),'extemp:'+(it.id||d.at),()=>'Extemp · '+d.q.slice(0,50));
 body.querySelectorAll('[data-ok]').forEach(a=>a.oninput=()=>{d.outline[a.dataset.ok]=a.value;save()});
 $('#exGrade').innerHTML=gradeForm(it,(Date.now()-(d.started||Date.now()))/60000);bindGrade($('#exGrade'),it,save);
 body.querySelectorAll('[data-xk]').forEach(c=>c.onchange=()=>{d.checks[c.dataset.xk]=c.checked;const n=Object.values(d.checks).filter(Boolean).length;d.grade=Math.max(1,Math.round(n/EXT_RUBRIC.length*10));body.querySelector('.rg-in').value=d.grade;body.querySelector('.rg-val').textContent=d.grade;save()});
 $('#exSave').onclick=async()=>{try{await rhSave(it);toast('Extemp saved')}catch(e){toast(e.message)}};
 $('#exClose').onclick=async()=>{timerStopAll();if(it.id||Object.values(d.outline).some(x=>x&&x.trim()))await rhSave(it).catch(()=>{});rhExt=null;rhExtemp(body)}}

/* ---- Speech reader: long articles in chunks ---- */
function chunkText(t,size=90){const sents=String(t).replace(/\s+/g,' ').trim().match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g)||[];const out=[];let cur='';
 for(const s of sents){if(cur&&(cur+s).split(' ').length>size){out.push(cur.trim());cur=''}cur+=s}if(cur.trim())out.push(cur.trim());return out}
async function rhArticles(body,open){const L=(await rhItems()).filter(x=>x.kind==='article');if(rhSec!=='articles')return;
 if(open){readArticle(body,open);return}
 const built=RH.bible.map(b=>({id:'bible-'+b.id,title:'Debate Bible: '+b.t,text:b.blocks.map(x=>x[1].join(' ')).join(' ').replace(/\*\*/g,'')}));
 body.innerHTML=`<h2>Speech reader</h2><p class="lead">Long speeches and articles, broken into bite-size chunks. Read each chunk out loud, record it if you want, and move on. Great for delivery practice and for learning a speech.</p>
 <form id="fArt" class="soc-form"><label>Title<input id="arT" maxlength="200" placeholder="e.g. My 1AC, or an article"></label><label>Paste the full text<textarea id="arX" rows="6" required></textarea></label><label>Chunk size<select id="arS"><option value="60">Short (~60 words)</option><option value="90" selected>Medium (~90 words)</option><option value="140">Long (~140 words)</option></select></label><button class="btn pri">Add and start reading</button></form>
 <h3>Your articles</h3><div class="mb-list">${L.map(a=>{const n=chunkText(a.data.text,a.data.size).length,dn=Math.min(n,a.data.pos||0);return `<div class="mb-item"><p><b>${esc(a.title)}</b><br><small>${n} chunks · ${dn} done</small></p><button class="btn pri" data-ra="${a.id}">${dn?'Continue':'Read'}</button><button class="btn" data-rd="${a.id}">Delete</button></div>`}).join('')||'<p class="soc-empty">Nothing yet. Paste a speech above.</p>'}</div>
 <h3>Practice texts</h3><div class="mb-list">${built.map(a=>`<div class="mb-item"><p><b>${esc(a.title)}</b></p><button class="btn" data-rb="${a.id}">Read</button></div>`).join('')}</div>`;
 $('#fArt').onsubmit=async e=>{e.preventDefault();const x=$('#arX').value.trim();if(x.split(/\s+/).length<20){toast('Paste a longer text (at least a paragraph)');return}
  const it={kind:'article',title:($('#arT').value.trim()||x.slice(0,60)+'…').slice(0,300),data:{text:x.slice(0,120000),size:+$('#arS').value,pos:0,minutes:0,at:today()}};
  try{await rhSave(it);readArticle(body,it)}catch(er){toast(er.message)}};
 body.querySelectorAll('[data-ra]').forEach(b=>b.onclick=()=>readArticle(body,L.find(a=>a.id===b.dataset.ra)));
 body.querySelectorAll('[data-rd]').forEach(b=>b.onclick=async()=>{if(confirm('Delete this article?')){await rhDel(b.dataset.rd).catch(e=>toast(e.message));rhArticles(body)}});
 body.querySelectorAll('[data-rb]').forEach(b=>b.onclick=()=>{const a=built.find(x=>x.id===b.dataset.rb);readArticle(body,{kind:'article',title:a.title,data:{text:a.text,size:90,pos:0,at:today()},temp:true})})}
function readArticle(body,it){const d=it.data,C=chunkText(d.text,d.size||90);let i=Math.min(d.pos||0,C.length-1),t0=Date.now();
 const draw=()=>{body.innerHTML=`<div class="rh-ph"><div><small>Speech reader · chunk ${i+1} of ${C.length}</small><h2 style="margin:4px 0">${esc(it.title)}</h2></div><button class="btn" id="arBack">All articles</button></div>
  <div class="meter"><i style="width:${(i+1)/C.length*100}%"></i></div>
  <div class="ar-chunk" tabindex="0">${esc(C[i])}</div>
  <div class="gm-row"><button class="btn" id="arPrev"${i?'':' disabled'}>← Previous</button><button class="btn pri" id="arNext">${i+1<C.length?'Next chunk →':'Finish'}</button><small class="rr-note">${C[i].split(' ').length} words · about ${Math.round(C[i].split(' ').length/2.5)} seconds out loud</small></div>
  <div id="arRec"></div>`;
  recorder($('#arRec'),'article:'+(it.id||it.title),()=>`${it.title.slice(0,40)} · chunk ${i+1}`);
  $('#arPrev').onclick=()=>{i--;step()};$('#arNext').onclick=()=>{if(i+1<C.length){i++;step()}else finish()};$('#arBack').onclick=()=>{persist();rhArticles(body)}};
 const persist=()=>{d.pos=Math.max(d.pos||0,i);d.minutes=(d.minutes||0)+(Date.now()-t0)/60000;t0=Date.now();if(!it.temp)rhSaveSoon(it)};
 const step=()=>{persist();draw();window.scrollTo(0,0)};
 const finish=()=>{d.pos=C.length;persist();toast('Finished the whole piece!');rhArticles(body)};draw()}

/* ---- Grades vs effort ---- */
async function rhStats(body){const L=(await rhItems()).filter(x=>x.data&&x.data.grade);if(rhSec!=='stats')return;
 const K={round:['Rounds','#2f6fb8'],drill:['Drills','#c8a24a'],extemp:['Extemp','#e0485c'],session:['Sessions','#5fb07f'],card:['Cards','#8a6fd1']};
 const pts=L.map(x=>({k:x.kind,g:+x.data.grade,m:+x.data.minutes||0,t:new Date(x.data.at||x.created_at).getTime(),title:x.title})).filter(p=>p.g).sort((a,b)=>a.t-b.t);
 const wk=Date.now()-7*864e5,thisWeek=pts.filter(p=>p.t>=wk),avg=a=>a.length?(a.reduce((s,p)=>s+p.g,0)/a.length):0;
 const last=pts.slice(-10),prev=pts.slice(-20,-10);
 const n=pts.length,mx=pts.reduce((s,p)=>s+p.m,0)/(n||1),my=avg(pts),sxy=pts.reduce((s,p)=>s+(p.m-mx)*(p.g-my),0),sxx=pts.reduce((s,p)=>s+(p.m-mx)**2,0),syy=pts.reduce((s,p)=>s+(p.g-my)**2,0),r=sxx&&syy?sxy/Math.sqrt(sxx*syy):0;
 const read=n<5?'Log at least 5 graded activities to see a pattern.':r>.3?'For you, more time on an activity tends to go with a higher grade. The effort is paying off.':r<-.3?'Your longest sessions tend to get lower grades. Try shorter, more focused practice.':'So far there\'s no clear link between time spent and grades. Quality of practice may matter more than length.';
 body.innerHTML=`<h2>Grades vs effort</h2><p class="lead">Based on your own grades for rounds, drills, extemp, cards and study sessions. Be honest; it only helps you.</p>
 <div class="ga-stats rh-kpi"><div><b>${thisWeek.reduce((s,p)=>s+p.m,0)}</b><span>minutes this week</span></div><div><b>${thisWeek.length}</b><span>activities this week</span></div><div><b>${last.length?avg(last).toFixed(1):'–'}</b><span>average grade, last 10</span></div><div><b>${prev.length?(avg(last)-avg(prev)>=0?'+':'')+(avg(last)-avg(prev)).toFixed(1):'–'}</b><span>change vs. the 10 before</span></div></div>
 <p class="ga-note">${esc(read)}</p>
 <div class="rh-two"><div><h4>Effort vs grade</h4><svg class="rh-chart" id="chSc" viewBox="0 0 400 260" role="img" aria-label="Scatter plot of minutes versus grade"></svg></div><div><h4>Weekly: minutes (bars) and average grade (line)</h4><svg class="rh-chart" id="chWk" viewBox="0 0 400 260" role="img" aria-label="Weekly minutes and average grade"></svg></div></div>
 <div class="rh-legend">${Object.values(K).map(([l,c])=>`<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>
 <h3>Log practice</h3><form id="fLog" class="soc-form rh-inline"><select id="lgT" aria-label="What you practiced">${RH.sessionTopics.map(t=>`<option>${esc(t)}</option>`).join('')}</select><input type="number" id="lgM" min="1" max="600" value="30" aria-label="Minutes"><span>min</span><input type="number" id="lgG" min="1" max="10" value="7" aria-label="Grade 1 to 10"><span>/10</span><input id="lgN" maxlength="200" placeholder="Note (optional)" aria-label="Note"><button class="btn pri">Log it</button></form>
 <h3>History</h3><div class="ref"><table class="stack"><thead><tr><th>Date</th><th>Type</th><th>What</th><th>Minutes</th><th>Grade</th></tr></thead><tbody>${pts.slice().reverse().slice(0,60).map(p=>`<tr><td>${new Date(p.t).toLocaleDateString()}</td><td>${(K[p.k]||[p.k])[0]}</td><td>${esc(p.title)}</td><td>${p.m}</td><td>${p.g}/10</td></tr>`).join('')||'<tr><td colspan="5">Nothing graded yet.</td></tr>'}</tbody></table></div>`;
 // scatter
 const W=400,H=260,P={l:36,r:10,t:10,b:30},maxM=Math.max(30,...pts.map(p=>p.m));const X=m=>P.l+(m/maxM)*(W-P.l-P.r),Y=g=>H-P.b-((g-1)/9)*(H-P.t-P.b);
 const axes=(svg,xl,yl)=>`<line x1="${P.l}" y1="${H-P.b}" x2="${W-P.r}" y2="${H-P.b}" class="ax"/><line x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H-P.b}" class="ax"/><text x="${W/2}" y="${H-6}" class="axl">${xl}</text><text x="12" y="${H/2}" class="axl" transform="rotate(-90 12 ${H/2})">${yl}</text>`;
 $('#chSc').innerHTML=axes(0,'minutes','grade')+[1,5,10].map(g=>`<text x="${P.l-6}" y="${Y(g)+4}" class="tk" text-anchor="end">${g}</text>`).join('')+`<text x="${W-P.r}" y="${H-P.b+14}" class="tk" text-anchor="end">${maxM}</text>`+(n>=2&&sxx?(()=>{const b=sxy/sxx,a=my-b*mx;return `<line x1="${X(0)}" y1="${Y(Math.min(10,Math.max(1,a)))}" x2="${X(maxM)}" y2="${Y(Math.min(10,Math.max(1,a+b*maxM)))}" class="trend"/>`})():'')+pts.map(p=>`<circle cx="${X(p.m)}" cy="${Y(p.g)}" r="5" fill="${(K[p.k]||['','#888'])[1]}" opacity=".8"><title>${esc(p.title)}: ${p.m} min, ${p.g}/10</title></circle>`).join('');
 // weekly
 const weeks=[];for(let i=7;i>=0;i--){const s=Date.now()-(i+1)*7*864e5,e=s+7*864e5,w=pts.filter(p=>p.t>=s&&p.t<e);weeks.push({m:w.reduce((a,p)=>a+p.m,0),g:w.length?avg(w):null,lab:new Date(e).toLocaleDateString([], {month:'numeric',day:'numeric'})})}
 const mm=Math.max(30,...weeks.map(w=>w.m)),bw=(W-P.l-P.r)/weeks.length;const YM=m=>H-P.b-(m/mm)*(H-P.t-P.b);
 $('#chWk').innerHTML=axes(0,'week ending','')+weeks.map((w,i)=>`<rect x="${P.l+i*bw+4}" y="${YM(w.m)}" width="${bw-8}" height="${H-P.b-YM(w.m)}" class="bar"><title>${w.m} minutes</title></rect><text x="${P.l+i*bw+bw/2}" y="${H-P.b+14}" class="tk" text-anchor="middle">${w.lab}</text>`).join('')+`<polyline class="gl" points="${weeks.map((w,i)=>w.g==null?null:`${P.l+i*bw+bw/2},${Y(w.g)}`).filter(Boolean).join(' ')}"/>`+weeks.map((w,i)=>w.g==null?'':`<circle cx="${P.l+i*bw+bw/2}" cy="${Y(w.g)}" r="4" class="gd"><title>avg grade ${w.g.toFixed(1)}</title></circle>`).join('')+`<text x="${W-P.r}" y="${P.t+10}" class="tk" text-anchor="end">${mm} min</text>`;
 $('#fLog').onsubmit=async e=>{e.preventDefault();const t=$('#lgT').value;try{await rhSave({kind:'session',title:t+($('#lgN').value?': '+$('#lgN').value:''),data:{topic:t,minutes:Math.max(1,+$('#lgM').value||0),grade:Math.min(10,Math.max(1,+$('#lgG').value||1)),note:$('#lgN').value,at:today()}});toast('Logged');rhStats(body)}catch(er){toast(er.message)}}}

/* ---- Study sessions ---- */
async function rhSessions(body){if(CLOUD&&!SOC)await loadSocial();if(rhSec!=='sessions')return;
 const groups=(SOC&&SOC.groups||[]).filter(g=>g.my_status==='member');
 body.innerHTML=`<h2>Study sessions</h2><p class="lead">Focus on one topic with a timer and a goal. When you finish, grade yourself; it counts toward Grades vs effort. To study with others, plan a session in a study group and meet on its call.</p>
 <form id="fSolo" class="soc-form"><div class="soc-2"><label>Topic<select id="soT">${RH.sessionTopics.map(t=>`<option>${esc(t)}</option>`).join('')}</select></label><label>Length<select id="soL"><option value="15">15 min</option><option value="25" selected>25 min</option><option value="45">45 min</option><option value="60">60 min</option></select></label></div>
 <label>Goal for this session<input id="soG" maxlength="200" placeholder="e.g. Redo my 2NR with one clear story"></label><button class="btn pri">Start session</button></form><div id="soRun"></div>
 <h3>Study groups</h3>${!CLOUD?'<p class="soc-empty">Study groups work on the Grade A website.</p>':groups.length?`<div class="soc-groups">${groups.map(g=>`<button class="soc-gcard" data-open-group="${g.id}"><b>${esc(g.name)}</b><span>${g.course?esc(courseName(g.course)):'Any course'}</span>${g.next_session?`<em>Next: ${esc(g.next_session.title)} · ${esc(when(g.next_session.starts_at))}</em>`:'<small>No session planned</small>'}</button>`).join('')}</div>`:'<p class="soc-empty">You\'re not in a study group yet. <button class="ga-link" data-go="people">Make one with your friends</button>.</p>'}`;
 $('#fSolo').onsubmit=e=>{e.preventDefault();const t=$('#soT').value,g=$('#soG').value.trim(),len=+$('#soL').value;
  const it={kind:'session',title:t+(g?': '+g:''),data:{topic:t,goal:g,planned:len,at:today()}};
  $('#soRun').innerHTML=`<div class="rh-panel"><div class="rh-ph"><div><small>Study session · ${esc(t)}</small><h3>${esc(g||'Focus time')}</h3></div></div><div id="soTimer"></div><label class="soc-form">Notes<textarea id="soN" rows="3" placeholder="What you worked on, what to do next"></textarea></label><div id="soGrade"></div><div class="gm-row"><button class="btn pri" id="soDone">Finish and save</button></div></div>`;
  const T=makeTimer($('#soTimer'),len*60,{label:t});T.start();$('#soGrade').innerHTML=gradeForm(it,0);bindGrade($('#soGrade'),it);it.data.minutes=null;
  $('#soDone').onclick=async()=>{T.stop();const mInput=$('#soGrade .rg-min');it.data.minutes=+mInput.value>0?+mInput.value:Math.max(1,Math.round(T.used/60));it.data.note=$('#soN').value;try{await rhSave(it);toast('Session saved');$('#soRun').innerHTML=''}catch(er){toast(er.message)}};
  $('#soRun').scrollIntoView({block:'start'})}}

/* ---------- announcements: the bell every student sees ---------- */
let ANN=[],annNotified=0,annTimer=null;
const annTime=a=>new Date(a.created_at).getTime()||0;
const fmtDate=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})};
const unreadAnn=()=>ANN.filter(a=>annTime(a)>((PROF&&PROF.lastAnn)||0));
async function loadAnn(){try{ANN=await B.annList()}catch(e){}drawBell()}
function drawBell(){
 const un=unreadAnn(),n=un.length,b=$('#gaBellN');b.textContent=n>9?'9+':String(n);b.hidden=!n;
 $('#gaBell').setAttribute('aria-label',n?`Announcements, ${n} new`:'Announcements');
 const newest=un.reduce((m,a)=>Math.max(m,annTime(a)),0);
 if(newest>annNotified){annNotified=newest;const bell=$('#gaBell');bell.classList.remove('ring');void bell.offsetWidth;bell.classList.add('ring');toast(n===1?'New announcement: tap the bell':`${n} new announcements: tap the bell`)}
}
function renderBellList(){const last=(PROF&&PROF.lastAnn)||0;
 $('#gaBellList').innerHTML=ANN.length?ANN.map(a=>`<div class="ga-ann${annTime(a)>last?' new':''}"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${esc(a.by_name||'Admin')} · ${esc(fmtDate(a.created_at))}</small></div>`).join(''):'<div class="ga-empty">No announcements yet.</div>'}
$('#gaBell').addEventListener('click',async e=>{e.stopPropagation();closePanel();const menu=$('#gaBellMenu'),opening=menu.hidden;toggleMenu($('#gaBell'),menu);if(!opening)return;
 renderBellList();await loadAnn();renderBellList();
 const newest=ANN.reduce((m,a)=>Math.max(m,annTime(a)),0);
 if(PROF&&newest>(PROF.lastAnn||0)){PROF.lastAnn=newest;(B.savePrefs.now||B.savePrefs).call(B);annNotified=Math.max(annNotified,newest);drawBell()}});
function startAnnPolling(){clearInterval(annTimer);annTimer=setInterval(()=>{if(me&&document.visibilityState==='visible')loadAnn()},90000)}
document.addEventListener('visibilitychange',()=>{if(me&&document.visibilityState==='visible')loadAnn()});

/* ---------- games admins have turned off ---------- */
let HIDDEN=new Set();
async function loadGames(){try{const L=await B.gameSettings();HIDDEN=new Set(L.filter(x=>x.enabled===false).map(x=>x.game_id))}catch(e){}}
async function loadShared(){await Promise.all([loadOfficial(),loadGames(),loadApproved()]);loadAnn();startAnnPolling();loadPending();checkMyReviews()}

/* ---------- admin page ---------- */
function twoStep(btn,label,fn){if(btn.dataset.armed){delete btn.dataset.armed;fn();return}
 btn.dataset.armed='1';const t=btn.textContent;btn.textContent=label;btn.classList.add('adm-danger');
 setTimeout(()=>{if(btn.isConnected&&btn.dataset.armed){delete btn.dataset.armed;btn.textContent=t;btn.classList.remove('adm-danger')}},4000)}
function drawAdmin(){if(!isAdmin())return;drawAdmSug();renderAdmAnn();loadAnn().then(renderAdmAnn);renderAdmGames();renderAdmOfficial();loadOverview()}
function renderAdmAnn(){$('#admAnnList').innerHTML=ANN.length?ANN.map(a=>`<div class="adm-item"><div class="t"><b>${esc(a.title)}</b><span>${esc(a.by_name||'Admin')} · ${esc(fmtDate(a.created_at))}</span><p>${esc(a.body)}</p></div><button class="btn" data-ann-del="${esc(a.id)}">Delete</button></div>`).join(''):'<p class="adm-sub">Nothing sent yet.</p>'}
function renderAdmGames(){$('#admGames').innerHTML=GAMES.map(g=>{const on=!HIDDEN.has(g.id);return `<div class="adm-item"><div class="t"><b>${esc(g.name)}${g.bio&&g.bio.name?` <span style="font-weight:600;color:var(--mut)">(Biology: ${esc(g.bio.name)})</span>`:''}</b><span>${esc(g.grp)} · ${on?'Students can play it':'Hidden from students'}</span></div><button class="adm-sw" role="switch" aria-checked="${on}" aria-label="${esc(g.name)} on for students" data-game-sw="${g.id}"></button></div>`}).join('')}
function renderAdmOfficial(){$('#admOfficial').innerHTML=OFFICIAL.length?OFFICIAL.map(c=>`<div class="adm-item"><div class="t"><b>${esc(c.n)}</b><span>${esc((c.t||[]).join(', '))} · added by ${esc(c.by||'an admin')}</span><p>${esc(c.why||'')}</p></div><button class="btn" data-off-rm="${esc(c.id)}">Remove</button></div>`).join(''):'<p class="adm-sub">None yet. Publish one from Unit 5 → Games → Category builder.</p>'}
async function loadOverview(){
 $('#admAdmins').innerHTML='<p class="adm-sub">Loading…</p>';$('#admStudents').innerHTML='<p class="adm-sub">Loading…</p>';
 let o;try{o=await B.adminOverview()}catch(e){const m=`<p class="ga-err">${esc(e.message)}</p>`;$('#admAdmins').innerHTML=m;$('#admStudents').innerHTML=m;return}
 const users=o.users||[],pending=o.pending||[],admins=users.filter(u=>u.is_admin);
 $('#admAdmins').innerHTML=admins.map(u=>`<div class="adm-item"><div class="t"><b>${esc(u.name)}${u.id===me.id?' (you)':''}<span class="adm-pill">Admin</span></b><span>${esc(u.email||'')}</span></div><button class="btn" data-adm-rm="${esc(u.email||'')}">Remove admin</button></div>`).join('')
  +pending.map(p=>p.signed_up?`<div class="adm-item"><div class="t"><b>${esc(p.email)}<span class="adm-pill wait">Signed up</span></b><span>Check it's really them, then make them an admin</span></div><button class="btn pri" data-adm-ok="${esc(p.email)}">Make admin</button><button class="btn" data-adm-rm="${esc(p.email)}">Cancel</button></div>`:`<div class="adm-item"><div class="t"><b>${esc(p.email)}<span class="adm-pill wait">Hasn't signed up yet</span></b><span>After they sign up, come back here and press Make admin</span></div><button class="btn" data-adm-rm="${esc(p.email)}">Cancel</button></div>`).join('')
  ||'<p class="adm-sub">No admins found.</p>';
 $('#admStudents').innerHTML=`<p class="adm-sub">${users.length} account${users.length===1?'':'s'} on Grade A.</p><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Points</th><th>Questions</th><th>Games</th><th>Joined</th></tr></thead><tbody>${users.map(u=>`<tr><td>${esc(u.name)}${u.is_admin?'<span class="adm-pill">Admin</span>':''}</td><td>${esc(u.email||'')}</td><td><b>${u.total|0}</b></td><td>${u.q|0}</td><td>${u.games|0}</td><td>${esc(new Date(u.created_at).toLocaleDateString())}</td></tr>`).join('')}</tbody></table>`;
}
$('#fAnn').addEventListener('submit',async e=>{e.preventDefault();const err=$('#admAnnErr'),title=$('#admAnnTitle').value.trim(),body=$('#admAnnBody').value.trim();err.textContent='';
 if(!title)return fail(err,'Add a title.');if(!body)return fail(err,'Write the message.');
 try{await busy(e.submitter||$('#fAnn .btn'),'Sending…',()=>B.annSend(title,body))}catch(x){return fail(err,x.message)}
 $('#admAnnTitle').value='';$('#admAnnBody').value='';note(err,'Sent. Every student will see it under the bell.');
 await loadAnn();const newest=ANN.reduce((m,a)=>Math.max(m,annTime(a)),0);if(PROF&&newest){PROF.lastAnn=newest;annNotified=newest;B.savePrefs();drawBell()}renderAdmAnn()});
$('#fAdmin').addEventListener('submit',async e=>{e.preventDefault();const err=$('#admAdminErr'),email=norm($('#admEmail').value);err.textContent='';
 if(!EMAIL_RE.test(email))return fail(err,`Admins need an @${GA_CONFIG.domain} email, because only @${GA_CONFIG.domain} emails can have Grade A accounts.`);
 let r;try{r=await busy(e.submitter||$('#fAdmin .btn'),'Adding…',()=>B.setAdmin(email,true))}catch(x){return fail(err,x.message)}
 $('#admEmail').value='';note(err,r==='invited'?`${email} is invited. After they sign up, press Make admin next to their email to finish.`:`${email} is now an admin. They'll see the Admin page next time they open Grade A.`);loadOverview()});
$('#v-admin').addEventListener('click',async e=>{
 const d=e.target.closest('[data-ann-del]');if(d){twoStep(d,'Click again to delete',async()=>{d.disabled=true;try{await B.annDelete(d.dataset.annDel);await loadAnn();renderAdmAnn();toast('Announcement deleted')}catch(x){d.disabled=false;toast(x.message)}});return}
 const r=e.target.closest('[data-adm-rm]');if(r){const email=r.dataset.admRm,self=email===me.email;twoStep(r,self?'Click again to remove yourself':'Click again to confirm',async()=>{r.disabled=true;try{await B.setAdmin(email,false);if(self){toast('You are no longer an admin');setTimeout(()=>location.reload(),900);return}toast('Admin removed');loadOverview()}catch(x){r.disabled=false;$('#admAdminErr').classList.remove('ok');$('#admAdminErr').textContent=x.message}});return}
 const s=e.target.closest('[data-game-sw]');if(s){const id=s.dataset.gameSw,on=!HIDDEN.has(id);s.disabled=true;try{await B.setGame(id,!on);if(on)HIDDEN.add(id);else HIDDEN.delete(id);renderAdmGames();toast(`${GAMES.find(g=>g.id===id).name} ${on?'hidden from students':'is back on'}`);const n=$(`[data-game-sw="${id}"]`);n&&n.focus()}catch(x){s.disabled=false;toast(x.message)}return}
 const o=e.target.closest('[data-off-rm]');if(o){twoStep(o,'Click again to remove',async()=>{o.disabled=true;try{await removeOfficial(o.dataset.offRm);renderAdmOfficial();toast('Category removed')}catch(x){o.disabled=false;toast(x.message)}});return}
});

/* ---------- suggestions: students suggest, admins review, approved content goes live ---------- */
const SUG_KINDS=[['game','Game idea','A new study game you wish existed'],['question','Practice question','A multiple-choice question for the practice test'],['term','Key term','A term and what it means, for flashcards and games'],['event','Timeline event','Something that happened, for the timeline games'],['other','Something else','A fix, a feature, anything']];
const SUG_NAME=Object.fromEntries(SUG_KINDS.map(k=>[k[0],k[1]]));
const CHS=[['12','Ch 12 · Sectional crisis'],['13','Ch 13 · Civil War'],['14','Ch 14 · Reconstruction'],['15','The West']];
const CH_NAME=Object.fromEntries(CHS);
const LIVE_KINDS=['question','term','event'];
let sgKind='game',MYSUGS=[],PENDING=0,pendingToasted=false,sugTab='pending';

/* approved questions, terms and events are added to the unit's data before it starts */
function buildExtra(rows){const x={questions:[],terms:[],events:[]};
 (rows||[]).forEach(r=>{const d=r.data||{};
  if(r.kind==='question'&&Array.isArray(d.opts)&&d.opts.length===4)x.questions.push([String(d.ch||'12'),String(r.title),'',d.opts.map(String),Math.min(3,Math.max(0,parseInt(d.ans,10)||0)),String(d.ex||'Written by a student and approved by an admin.'),null,'student']);
  else if(r.kind==='term'&&d.def)x.terms.push([String(d.ch||'12'),String(r.title),String(d.def)]);
  else if(r.kind==='event'&&isFinite(+d.year))x.events.push([+d.year,String(d.date||d.year),String(r.title)])});
 return x}
async function loadApproved(){try{window.GA.extra=buildExtra(await B.approved())}catch(e){}}
async function loadPending(){if(!isAdmin())return;try{PENDING=(await B.sugByStatus('pending')).length}catch(e){PENDING=0}drawAdminBadge();
 if(PENDING&&!pendingToasted){pendingToasted=true;setTimeout(()=>toast(`${PENDING} suggestion${PENDING===1?'':'s'} waiting for review`),2200)}}
function drawAdminBadge(){$('#gaAdminBtn').textContent='Admin page'+(PENDING?` (${PENDING} to review)`:'');$('#homeAdminBtn').textContent='Open the admin page'+(PENDING?` · ${PENDING} suggestion${PENDING===1?'':'s'} to review`:'')}
async function checkMyReviews(){try{MYSUGS=await B.sugMine()}catch(e){return}
 const last=(PROF&&PROF.lastSug)||0,fresh=MYSUGS.filter(s=>s.status!=='pending'&&s.reviewed_at&&new Date(s.reviewed_at).getTime()>last);
 if(fresh.length)setTimeout(()=>toast(fresh.length===1?`Your suggestion "${String(fresh[0].title).slice(0,40)}" was ${fresh[0].status==='approved'?'approved':'not approved'}`:`${fresh.length} of your suggestions were reviewed: see Suggest something`),3400)}
function markSugsSeen(){const newest=MYSUGS.reduce((m,s)=>Math.max(m,s.reviewed_at?new Date(s.reviewed_at).getTime():0),0);if(PROF&&newest>(PROF.lastSug||0)){PROF.lastSug=newest;(B.savePrefs.now||B.savePrefs).call(B)}}

function sugPreview(s){const d=s.data||{};
 if(s.kind==='game')return `<p>${esc(d.how||'')}</p>`;
 if(s.kind==='question')return `<ol class="sg-opts" type="A">${(d.opts||[]).map((o,i)=>`<li class="${String(i)===String(d.ans)?'ok':''}">${esc(o)}${String(i)===String(d.ans)?' ✓':''}</li>`).join('')}</ol>${d.ex?`<p><b>Why:</b> ${esc(d.ex)}</p>`:''}<span class="sg-meta">${esc(CH_NAME[d.ch]||'')}</span>`;
 if(s.kind==='term')return `<p>${esc(d.def||'')}</p><span class="sg-meta">${esc(CH_NAME[d.ch]||'')}</span>`;
 if(s.kind==='event')return `<span class="sg-meta">${esc(d.date&&String(d.date)!==String(d.year)?d.date+' · ':'')}${esc(d.year)}</span>`;
 return `<p>${esc(d.details||'')}</p>`}
const statusPill=s=>s.status==='approved'?`<span class="sg-st ok">${LIVE_KINDS.includes(s.kind)?'Approved · live in Grade A':'Approved'}</span>`:s.status==='rejected'?'<span class="sg-st no">Not approved</span>':'<span class="sg-st wait">Waiting for review</span>';

/* the Suggest page */
function sgFieldsHTML(k){const ch=`<label class="ga-field">Chapter<select id="sgCh">${CHS.map(c=>`<option value="${c[0]}">${esc(c[1])}</option>`).join('')}</select></label>`;
 if(k==='game')return `<label class="ga-field">Name of the game<input id="sgTitle" maxlength="120" placeholder="e.g. Battle Map Showdown"></label><label class="ga-field">How would it work?<textarea id="sgHow" rows="4" maxlength="2000" placeholder="What do players do, and how does it help them study?"></textarea></label>`;
 if(k==='question')return `<label class="ga-field">Question<textarea id="sgTitle" rows="3" maxlength="300" placeholder="e.g. Which of the following best explains why the Compromise of 1850 failed to settle the slavery question?"></textarea></label>${[0,1,2,3].map(i=>`<label class="ga-field">Choice ${'ABCD'[i]}<input id="sgO${i}" maxlength="300"></label>`).join('')}<label class="ga-field">Correct answer<select id="sgAns"><option value="">Pick one</option>${[0,1,2,3].map(i=>`<option value="${i}">Choice ${'ABCD'[i]}</option>`).join('')}</select></label><label class="ga-field">Why is it right?<span class="ga-hint">Shown after students answer</span><textarea id="sgEx" rows="3" maxlength="1000"></textarea></label>${ch}`;
 if(k==='term')return `<label class="ga-field">Term<input id="sgTitle" maxlength="120" placeholder="e.g. Ostend Manifesto"></label><label class="ga-field">What it means<textarea id="sgDef" rows="3" maxlength="1000" placeholder="One or two sentences, the way you'd write a flashcard"></textarea></label>${ch}`;
 if(k==='event')return `<label class="ga-field">What happened<input id="sgTitle" maxlength="200" placeholder="e.g. Ostend Manifesto urges buying or seizing Cuba"></label><div class="adm-row"><label class="ga-field" style="flex:1">Year<input id="sgYear" type="number" min="1787" max="1935" placeholder="1854"></label><label class="ga-field" style="flex:2">Exact date<span class="ga-hint">Optional</span><input id="sgDate" maxlength="40" placeholder="e.g. Oct 1854"></label></div>`;
 return `<label class="ga-field">Title<input id="sgTitle" maxlength="120" placeholder="What's it about?"></label><label class="ga-field">Details<textarea id="sgDetails" rows="4" maxlength="2000"></textarea></label>`}
function drawSuggestForm(){
 $('#sgKinds').innerHTML=SUG_KINDS.map(k=>`<button type="button" role="radio" aria-checked="${k[0]===sgKind}" data-sg-kind="${k[0]}"><b>${esc(k[1])}</b><span>${esc(k[2])}</span></button>`).join('');
 $('#sgFields').innerHTML=sgFieldsHTML(sgKind);$('#sgErr').textContent='';
}
function drawMine(){$('#sgMine').innerHTML=MYSUGS.length?MYSUGS.map(s=>`<div class="adm-item sg-item"><div class="t"><b><span class="sg-kind">${esc(SUG_NAME[s.kind]||s.kind)}</span>${esc(s.title)}</b>${sugPreview(s)}${statusPill(s)}${s.admin_note?`<span class="sg-note">Note from an admin: ${esc(s.admin_note)}</span>`:''}</div>${s.status==='pending'?`<button class="btn" data-sg-del="${esc(s.id)}">Delete</button>`:''}</div>`).join(''):'<p class="adm-sub">You haven\'t suggested anything yet.</p>'}
async function drawSuggest(){drawSuggestForm();$('#sgMine').innerHTML='<p class="adm-sub">Loading…</p>';try{MYSUGS=await B.sugMine()}catch(e){$('#sgMine').innerHTML=`<p class="ga-err">${esc(e.message)}</p>`;return}drawMine();markSugsSeen()}
$('#sgKinds').addEventListener('click',e=>{const b=e.target.closest('[data-sg-kind]');if(!b)return;sgKind=b.dataset.sgKind;drawSuggestForm();const f=$('#sgFields input,#sgFields textarea');f&&f.focus()});
$('#fSuggest').addEventListener('submit',async e=>{e.preventDefault();const err=$('#sgErr');err.textContent='';const v=id=>{const el=$('#'+id);return el?el.value.trim():''};
 const title=v('sgTitle');let data={};
 if(sgKind==='game'){if(!title)return fail(err,'Give your game a name.');if(v('sgHow').length<15)return fail(err,'Explain how the game would work (at least a sentence).');data={how:v('sgHow')}}
 else if(sgKind==='question'){const opts=[0,1,2,3].map(i=>v('sgO'+i));if(title.length<10)return fail(err,'Write out the full question.');if(opts.some(o=>!o))return fail(err,'Fill in all four choices.');if(new Set(opts.map(o=>o.toLowerCase())).size<4)return fail(err,'Each choice needs to be different.');if(v('sgAns')==='')return fail(err,'Pick which choice is correct.');data={opts,ans:+v('sgAns'),ex:v('sgEx'),ch:v('sgCh')}}
 else if(sgKind==='term'){if(!title)return fail(err,'Add the term.');if(v('sgDef').length<5)return fail(err,'Add what the term means.');data={def:v('sgDef'),ch:v('sgCh')}}
 else if(sgKind==='event'){const y=parseInt(v('sgYear'),10);if(title.length<4)return fail(err,'Describe what happened.');if(!(y>=1787&&y<=1935))return fail(err,'Add a year between 1787 and 1935.');data={year:y,date:v('sgDate')||String(y)}}
 else{if(!title)return fail(err,'Add a title.');if(v('sgDetails').length<5)return fail(err,'Add some details.');data={details:v('sgDetails')}}
 try{await busy(e.submitter||$('#fSuggest .btn.pri'),'Sending…',()=>B.sugAdd(sgKind,title,data))}catch(x){return fail(err,x.message)}
 drawSuggestForm();note($('#sgErr'),'Sent! An admin will review it. You can see its status below.');
 try{MYSUGS=await B.sugMine()}catch(x){}drawMine()});
$('#sgMine').addEventListener('click',e=>{const b=e.target.closest('[data-sg-del]');if(!b)return;twoStep(b,'Click again to delete',async()=>{b.disabled=true;try{await B.sugDelete(b.dataset.sgDel);MYSUGS=await B.sugMine();drawMine()}catch(x){b.disabled=false;toast(x.message)}})});

/* admin review */
async function drawAdmSug(){
 const tabs=[['pending',`Waiting${PENDING?` (${PENDING})`:''}`],['approved','Approved'],['rejected','Not approved']];
 $('#admSugTabs').innerHTML=tabs.map(([k,l])=>`<button role="tab" aria-selected="${k===sugTab}" data-sug-tab="${k}">${l}</button>`).join('');
 $('#admSugList').innerHTML='<p class="adm-sub">Loading…</p>';
 let rows;try{rows=await B.sugByStatus(sugTab)}catch(e){$('#admSugList').innerHTML=`<p class="ga-err">${esc(e.message)}</p>`;return}
 if(sugTab==='pending'){PENDING=rows.length;drawAdminBadge();const t=$('[data-sug-tab="pending"]');if(t)t.textContent=`Waiting${PENDING?` (${PENDING})`:''}`}
 $('#admSugList').innerHTML=rows.length?rows.map(s=>`<div class="adm-item sg-item" data-sid="${esc(s.id)}"><div class="t"><b><span class="sg-kind">${esc(SUG_NAME[s.kind]||s.kind)}</span>${esc(s.title)}</b><span>From ${esc(s.by_name||'a student')} · ${esc(fmtDate(s.created_at))}</span>${sugPreview(s)}${s.admin_note?`<span class="sg-note">Note: ${esc(s.admin_note)}</span>`:''}
   ${s.status==='pending'?`<label class="ga-field sg-noteinput">Note to the student<span class="ga-hint">Optional</span><input maxlength="300" data-sug-note placeholder="e.g. Great question! Fixed a typo."></label>`:''}</div>
   <div class="sg-actions">${s.status!=='approved'?`<button class="btn pri" data-sug-act="approved">Approve</button>`:''}${s.status==='pending'?`<button class="btn" data-sug-act="rejected">Reject</button>`:''}${s.status==='approved'?`<button class="btn" data-sug-act="rejected">${LIVE_KINDS.includes(s.kind)?'Take it down':'Undo approval'}</button>`:''}${s.status==='rejected'?`<button class="btn" data-sug-del-adm>Delete</button>`:''}</div></div>`).join('')
  :`<p class="adm-sub">${sugTab==='pending'?'Nothing waiting. You\'re all caught up.':'None yet.'}</p>`}
$('#admSugTabs').addEventListener('click',e=>{const b=e.target.closest('[data-sug-tab]');if(!b)return;sugTab=b.dataset.sugTab;drawAdmSug()});
$('#admSugList').addEventListener('click',async e=>{const card=e.target.closest('[data-sid]');if(!card)return;const id=card.dataset.sid;
 const a=e.target.closest('[data-sug-act]');
 if(a){const st=a.dataset.sugAct,noteEl=card.querySelector('[data-sug-note]'),noteTxt=noteEl?noteEl.value.trim():'';const kind=(card.querySelector('.sg-kind')||{}).textContent||'';
  card.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await B.sugReview(id,st,noteTxt);toast(st==='approved'?(['Practice question','Key term','Timeline event'].includes(kind)?'Approved. It goes live for everyone the next time they open Grade A.':'Approved'):sugTab==='approved'?'Taken down':'Rejected');if(sugTab==='pending'){PENDING=Math.max(0,PENDING-1);drawAdminBadge()}drawAdmSug()}
  catch(x){card.querySelectorAll('button').forEach(b=>b.disabled=false);toast(x.message)}return}
 const d=e.target.closest('[data-sug-del-adm]');if(d){twoStep(d,'Click again to delete',async()=>{d.disabled=true;try{await B.sugDelete(id);drawAdmSug()}catch(x){d.disabled=false;toast(x.message)}})}});

/* ---------- public API used by the unit page ---------- */
window.GA={data:null,extra:{questions:[],terms:[],events:[]},isAdmin,official,addOfficial,removeOfficial,checkCategory,awardCategory,go,me:()=>me,cloud:CLOUD};

/* ===================== GRADE A — home, combined bell, messages, profile ===================== */
const todayKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function markStudyDay(){if(!PROF)return;const t=todayKey();PROF.days=Array.isArray(PROF.days)?PROF.days:[];if(!PROF.days.includes(t)){PROF.days.push(t);PROF.days=PROF.days.slice(-120);B.savePrefs()}}
function streakOf(days){const s=new Set(days||[]);let n=0;const d=new Date();if(!s.has(todayKey(d)))d.setDate(d.getDate()-1);while(s.has(todayKey(d))){n++;d.setDate(d.getDate()-1)}return n}
function placeLabel(){
 if(cur==='unit')return{title:'APUSH Unit 5',sub:(SEC[curSec]||['Timeline'])[0]};
 if(cur==='bunit'&&curBio)return{title:`Biology Unit ${curBio.num}`,sub:(BIO_SECS.find(s=>s[0]===bioSec)||['','Notes'])[1]};
 if(cur==='rhet')return{title:'Rhetoric',sub:(RH_TABS.find(t=>t[0]===rhSec)||['','Debate Bible'])[1]};
 return null}
function rememberPlace(){if(!PROF||!['unit','bunit','rhet'].includes(cur))return;const l=placeLabel();if(!l)return;const st=gaState();PROF.last={ga:st.ga,sec:st.sec,unit:st.unit,course:st.course,title:l.title,sub:l.sub,at:Date.now()};markStudyDay();B.savePrefs()}

/* ---------- home ---------- */
drawHome=function(){
 if(!PROF||!me)return;const s=PROF.stats,streak=streakOf(PROF.days),L=PROF.last;
 $('#homeHi').textContent=`Hi, ${String(me.name).split(' ')[0]}`;
 $('#homeStats').innerHTML=`<div class="ga-chip"><b>${totalOf(s)}</b><span>Total points</span></div>`
  +`<div class="ga-chip"><b id="homeRank">#…</b><span>Your rank</span></div>`
  +`<div class="ga-chip red"><b>${streak}</b><span>Day streak</span></div>`;
 const rb=$('#homeResume');
 rb.innerHTML=L?`<span class="k">Jump back in</span><div><b>${esc(L.title)}</b> <span class="sub">${esc(L.sub)}</span></div><span class="ga-sp"></span><button class="btn" data-resume>Continue</button>`:'';
 rb.hidden=!L;
 $('#courseGrid').innerHTML=cardsHTML(COURSES,'course');
 drawHomeBoard();
 if(CLOUD)loadSocial();
 getBoard().then(rows=>{const R=ranking('all',rows),pos=R.findIndex(x=>x.id===me.id)+1;const a=$('#homeRank');if(a)a.textContent=pos?'#'+pos:'–'}).catch(()=>{const a=$('#homeRank');if(a)a.textContent='–'});
}
function drawHomeBoard(){const box=$('#homeBoard');if(!box)return;
 getBoard().then(rows=>{const R=ranking('all',rows);const top=R.slice(0,8);const mine=R.findIndex(x=>x.id===me.id);
  const row=(x,i)=>`<tr class="${x.id===me.id?'ga-me':''}"><td><span class="ga-rk${i<3?' r'+(i+1):''}">${i+1}</span></td><td>${esc(x.name)}${x.id===me.id?' (you)':''}</td><td><b>${x.total}</b></td></tr>`;
  let body=top.map(row).join('');
  if(mine>=8)body+=`<tr><td colspan="3" style="text-align:center;color:var(--mut)">⋯</td></tr>`+row(R[mine],mine);
  box.innerHTML=R.length?`<table><thead><tr><th>#</th><th>Student</th><th>Points</th></tr></thead><tbody>${body}</tbody></table>`:'<p class="lb-how" style="padding:14px">No points yet. Take a practice test or play a game to get on the board.</p>';
 }).catch(()=>{box.innerHTML='<p class="lb-how" style="padding:14px">Can\'t load the leaderboard right now.</p>'});
}
$('#v-home').addEventListener('click',e=>{const r=e.target.closest('[data-resume]');if(r&&PROF&&PROF.last){const Lp=PROF.last;if(Lp.course)curCourse=Lp.course;show(Lp.ga,{sec:Lp.sec,unit:Lp.unit})}});

/* ---------- combined bell: announcements + new group messages ---------- */
let MSG=[],msgSeenInit=false;
const seenMsgs=()=>{if(PROF){PROF.seenMsgs=PROF.seenMsgs||{};return PROF.seenMsgs}return{}};
function newMsgCount(){return MSG.filter(m=>m.unseen).length}
async function refreshMsgState(){
 if(!CLOUD||!SOC||SOC.error){MSG=[];return}
 const groups=(SOC.groups||[]).filter(g=>g.my_status==='member');
 const seen=seenMsgs();
 const out=await Promise.all(groups.map(async g=>{
  try{const f=await api('group_feed',{g:g.id});const msgs=(f.messages||[]);const last=msgs[msgs.length-1];if(!last)return null;
   const unseen=last.id>(seen[g.id]||0)&&last.user_id!==me.id;
   return{id:g.id,name:g.name,last:last.id,by:last.name,body:last.body,at:last.created_at,unseen};}catch(e){return null}}));
 MSG=out.filter(Boolean).sort((a,b)=>new Date(b.at)-new Date(a.at));
 updateMsgBadges();
}
function updateMsgBadges(){const n=newMsgCount();
 const t=$('#gaMsgN');if(t){t.textContent=n>9?'9+':String(n);t.hidden=!n}
 drawBell();
}
drawBell=function(){
 const un=unreadAnn(),na=un.length,nm=newMsgCount(),n=na+nm,b=$('#gaBellN');
 if(b){b.textContent=n>9?'9+':String(n);b.hidden=!n}
 $('#gaBell').setAttribute('aria-label',n?`Notifications, ${n} new`:'Notifications');
 const newest=un.reduce((m,a)=>Math.max(m,annTime(a)),0);
 if(newest>annNotified){annNotified=newest;const bell=$('#gaBell');bell.classList.remove('ring');void bell.offsetWidth;bell.classList.add('ring');toast(na===1?'New announcement':`${na} new announcements`)}
};
renderBellList=function(){const last=(PROF&&PROF.lastAnn)||0;
 const anns=ANN.length?ANN.map(a=>`<div class="ga-ann${annTime(a)>last?' new':''}"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${esc(a.by_name||'Admin')} · ${esc(fmtDate(a.created_at))}</small></div>`).join(''):'<div class="ga-empty" style="padding:10px 14px">No announcements yet.</div>';
 let msgs;
 if(!CLOUD)msgs='<div class="ga-empty" style="padding:10px 14px">Messages are in the online version.</div>';
 else if(!msgSeenInit)msgs='<div class="ga-empty" style="padding:10px 14px">Loading…</div>';
 else msgs=MSG.length?MSG.map(m=>`<button class="ga-msgrow${m.unseen?' new':''}" data-open-group="${esc(m.id)}"><b>${esc(m.name)}</b><span class="pv">${esc(m.by)}: ${esc(m.body)}</span><small>${esc(ago(m.at))}</small></button>`).join(''):'<div class="ga-empty" style="padding:10px 14px">No messages yet. Start a study group.</div>';
 $('#gaBellList').innerHTML=`<div class="ga-bellhead">Announcements</div>${anns}<div class="ga-bellhead">Messages</div>${msgs}`;
};
/* when the bell opens, also refresh messages */
$('#gaBell').addEventListener('click',async()=>{if($('#gaBellMenu').hidden)return;if(CLOUD){if(!SOC||SOC.error)await loadSocial();await refreshMsgState();msgSeenInit=true;renderBellList()}});
/* open a group straight from the bell */
document.addEventListener('click',e=>{const b=e.target.closest('.ga-bellmenu [data-open-group]');if(!b)return;closeMenus();curGroup=b.dataset.openGroup;show('group',{group:curGroup})});

/* mark a group's messages seen whenever its feed is shown */
{const _rf=refreshFeed;refreshFeed=async function(){await _rf();if(cur==='group'&&curGroup&&grpFeed&&grpFeed.messages&&grpFeed.messages.length){const mx=Math.max(...grpFeed.messages.map(m=>m.id|0));const sm=seenMsgs();if((sm[curGroup]||0)<mx){sm[curGroup]=mx;B.savePrefs();const hit=MSG.find(m=>m.id===curGroup);if(hit)hit.unseen=false;updateMsgBadges()}}}}

/* ---------- messages button + socials badge ---------- */
{const _usb=updateSocBadge;updateSocBadge=function(){_usb();if(CLOUD&&!msgSeenInit&&SOC&&!SOC.error){msgSeenInit=true;refreshMsgState()}}}

/* ---------- change password ---------- */
const pwDlg=$('#gaPwDlg');
$('#gaPwOpen').addEventListener('click',()=>{if(!me)return;closeMenus();['#pwOld','#pwNew','#pwNew2'].forEach(s=>$(s).value='');$('#pwErr').textContent='';pwDlg.showModal();$('#pwOld').focus()});
$('#pwCancel').addEventListener('click',()=>pwDlg.close());
$('#fPw').addEventListener('submit',async e=>{e.preventDefault();const err=$('#pwErr');err.textContent='';
 const cur0=$('#pwOld').value,nw=$('#pwNew').value,nw2=$('#pwNew2').value;
 if(nw.length<8)return fail(err,'New password needs at least 8 characters.');
 if(nw!==nw2)return fail(err,'The new passwords don\'t match.');
 const btn=$('#fPw .btn.pri');btn.disabled=true;
 try{
  if(CLOUD){const {error}=await sb.auth.signInWithPassword({email:me.email,password:cur0});if(error)throw new Error(/invalid login/i.test(error.message)?'Your current password is wrong.':authMsg(error));await B.updatePassword(nw);}
  else{const r=getUsers()[me.email];if(!r||!(await checkLocalPw(r,cur0)))throw new Error('Your current password is wrong.');await B.updatePassword(nw);}
  pwDlg.close();toast('Password changed');
 }catch(x){fail(err,x.message)}finally{btn.disabled=false}
});

/* ---------- keep state in sync as you navigate ---------- */
{const _show=show;show=function(v,o={}){_show(v,o);document.body.classList.toggle('ga-signed',!!me&&cur!=='auth');rememberPlace()}}
{const _os=openSec;openSec=function(id,o={}){_os(id,o);if(cur==='unit')rememberPlace()}}
{const _ob=openBio;openBio=function(sec,o={}){_ob(sec,o);if(cur==='bunit')rememberPlace()}}
{const _or=openRhet;openRhet=function(sec,o={}){_or(sec,o);if(cur==='rhet')rememberPlace()}}

/* ---------- boot ---------- */
$('#gaMode').textContent=CLOUD?'':' · device-only mode (connect Supabase in config.js to share accounts and the leaderboard)';
(async()=>{
 let u=null,bootErr='';
 try{u=await B.init()}catch(e){bootErr=CLOUD?authMsg(e):String((e&&e.message)||e)}
 $('#gaBoot').hidden=true;
 if(u){migrateLegacy();await loadShared();const st=history.state||{};if(st.course)curCourse=st.course;const v=st.ga&&st.ga!=='auth'?st.ga:'home';show(v,{push:false,sec:st.sec,unit:st.unit,group:st.group,anim:false});history.replaceState(gaState(),'',location.pathname)}
 else{show('auth',{push:false});history.replaceState({ga:'auth'},'',location.pathname);if(bootErr)fail($('#siErr'),bootErr)}
 const flash=SS.get('ga:flash');if(flash){SS.del('ga:flash');$('#gaFlash').textContent=flash;$('#gaFlash').hidden=false}
})();
})();
