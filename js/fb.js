/* 医療機器道場 — 自分のサーバーで一般公開するときの「Google ログイン＋共有データ」
   Claude のアーティファクトの外（GitHub Pages など）では window.claude がないので、
   同じ使い方（claude.use('db' | 'room' | 'user')）を Firebase（Google 認証＋Firestore）で用意する。
   - js/firebase-config.js に設定が入っていて、window.claude がないときだけ動く
   - アプリ本体（成績の共有・指導者モード・蘇生モニターの複数端末・シナリオ共有）は書き換えずにそのまま動く
   - 権限：Firestore の roles/<uid> に {role:'admin'} があれば指導者（Editor 相当）。ルールは firestore.rules */
(function(){
'use strict';
var CFG=window.DOJO_FIREBASE||null;
if(window.claude||!CFG||!CFG.apiKey)return;
var V='10.12.5',base='https://www.gstatic.com/firebasejs/'+V+'/';
function load(src){return new Promise(function(ok,ng){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=ng;document.head.appendChild(s)})}
var sdk=window.firebase?Promise.resolve():load(base+'firebase-app-compat.js').then(function(){return Promise.all([load(base+'firebase-auth-compat.js'),load(base+'firebase-firestore-compat.js')])});
var ready=sdk.then(function(){
  if(!firebase.apps||!firebase.apps.length)firebase.initializeApp(CFG);
  return new Promise(function(ok){var first=true;firebase.auth().onAuthStateChanged(function(u){if(first){first=false;ok(u)}else location.reload()})});
}).catch(function(e){console.warn('Firebase を読み込めませんでした',e);return null});

var role=null,roleP=null;
function getRole(u){if(roleP)return roleP;roleP=firebase.firestore().doc('roles/'+u.uid).get().then(function(s){role=s.exists?(s.data().role||null):null;return role}).catch(function(){role=null;return null});return roleP}
var isAdmin=function(){return role==='admin'||role==='owner'};

/* ---------- user ---------- */
function makeUser(u){
  var fs=firebase.firestore();
  fs.doc('profiles/'+u.uid).set({name:u.displayName||'',t:Date.now()},{merge:true}).catch(function(){});
  return Object.freeze({
    id:function(){return Promise.resolve(u.uid)},
    me:function(){return Promise.resolve({id:u.uid,name:u.displayName||'',color:'#1d5cc0'})},
    isOwner:function(){return getRole(u).then(function(r){return r==='owner'})},
    canEdit:function(){return getRole(u).then(function(){return isAdmin()})},
    can:function(n){return Promise.resolve(n==='data.write'?true:null)},
    profiles:function(ids){var out={};return Promise.all((ids||[]).map(function(id){return fs.doc('profiles/'+id).get().then(function(s){out[id]={id:id,name:s.exists?(s.data().name||''):''}}).catch(function(){out[id]={id:id,name:''}})})).then(function(){return out})},
    search:function(){return Promise.resolve([])}
  });
}
/* ---------- db：Firestore の compat API がほぼ同じ形 ---------- */
function makeDb(){var fs=firebase.firestore();return Object.freeze({doc:function(p){return fs.doc(p)},collection:function(p){return fs.collection(p)}})}

/* ---------- room：Firestore で presence（心拍つき）と短いイベント ---------- */
function makeRoom(u){
  var fs=firebase.firestore(),me=Math.random().toString(36).slice(2,18),rooms={};
  function Room(name){
    var col=fs.collection('rooms').doc(name),peersC=col.collection('peers'),evC=col.collection('events'),pres={},since=Date.now()-2000,listeners=[],peerFns=[],last=[],snapPeers=Object.freeze([]),timer=null,unsP=null,unsE=null,left=false;
    function write(){if(left)return Promise.resolve();return peersC.doc(me).set({by:u.uid,presence:pres,t:Date.now()}).catch(function(){})}
    var pend=null;function soon(){if(pend)return pend;pend=new Promise(function(ok){setTimeout(function(){pend=null;write().then(ok)},400)});return pend}
    timer=setInterval(write,60000);write(); // 生存確認は60秒ごと（変化はすぐ送る）
    function startPeers(){if(unsP)return;unsP=peersC.onSnapshot(function(q){
      var now=Date.now(),arr=[];q.forEach(function(d){var v=d.data();if(!v||now-(v.t||0)>150000)return;arr.push(Object.freeze({peer:d.id,by:v.by||null,isMe:v.by===u.uid,sameTab:d.id===me,kind:'viewer',guest:false,presence:Object.freeze(v.presence||{}),updatedAt:v.t||now}))});
      var ids=function(a){return a.map(function(p){return p.peer})},old=ids(last),nw=ids(arr);
      var ch={peers:Object.freeze(arr),joined:arr.filter(function(p){return old.indexOf(p.peer)<0}),left:last.filter(function(p){return nw.indexOf(p.peer)<0}),updated:arr.filter(function(p){var o=last.find(function(x){return x.peer===p.peer});return o&&o.updatedAt!==p.updatedAt})};
      last=arr;snapPeers=ch.peers;peerFns.forEach(function(f){try{f(ch)}catch(e){}})},function(){})}
    function startEv(){if(unsE)return;unsE=evC.where('ms','>',since).orderBy('ms').onSnapshot(function(q){q.docChanges().forEach(function(c){if(c.type!=='added')return;var v=c.doc.data();
      listeners.forEach(function(l){if(l.t===v.topic){try{l.f(Object.freeze({topic:v.topic,data:v.data,peer:v.peer,by:v.by,isMe:v.by===u.uid,sameTab:v.peer===me,kind:'viewer',guest:false}))}catch(e){}}})})},function(){})}
    var R={name:name,
      emit:function(topic,data){if(!isAdmin())return Promise.reject({code:'not_permitted',message:'送る権限がありません'});
        return evC.add({topic:topic,data:data===undefined?null:data,by:u.uid,peer:me,ms:Date.now()}).then(function(ref){setTimeout(function(){ref.delete().catch(function(){})},60000)})},
      on:function(topic,f){var l={t:topic,f:f};listeners.push(l);startEv();return function(){listeners=listeners.filter(function(x){return x!==l})}},
      presence:function(patch){Object.keys(patch||{}).forEach(function(k){if(patch[k]===null)delete pres[k];else pres[k]=patch[k]});return soon()},
      peers:function(){return snapPeers},
      onPeers:function(f){peerFns.push(f);startPeers();return function(){peerFns=peerFns.filter(function(x){return x!==f})}},
      connected:function(){return !left},
      onConnection:function(f){setTimeout(function(){f(!left)},0);return function(){}},
      leave:function(){left=true;clearInterval(timer);unsP&&unsP();unsE&&unsE();delete rooms[name];return peersC.doc(me).delete().catch(function(){})}};
    addEventListener('pagehide',function(){if(!left)peersC.doc(me).delete().catch(function(){})});
    return R;
  }
  // ロビーは実際に使われるまで作らない（使っていない端末が書き込み続けないように）
  var lobbyR=null;function lob(){return lobbyR||(lobbyR=Room('lobby'))}
  return Object.freeze({emit:function(t,d){return lob().emit(t,d)},on:function(t,f){return lob().on(t,f)},presence:function(p){return lob().presence(p)},peers:function(){return lobbyR?lobbyR.peers():Object.freeze([])},onPeers:function(f){return lob().onPeers(f)},connected:function(){return true},onConnection:function(f){setTimeout(function(){f(true)},0);return function(){}},
    join:function(name){if(!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name))return Promise.reject({code:'invalid_argument'});return Promise.resolve(rooms[name]||(rooms[name]=Room('r-'+name)))},
    canSendToClaudeSession:function(){return Promise.resolve('off')},sendToClaudeSession:function(){return Promise.reject({code:'claude_unavailable'})}});
}

var cache={};
window.claude={use:function(n){
  if(cache[n])return cache[n];
  cache[n]=ready.then(function(u){if(!u)return null;return getRole(u).then(function(){
    if(n==='user')return makeUser(u);if(n==='db')return makeDb();if(n==='room')return makeRoom(u);return null})});
  return cache[n];
}};

/* ---------- 上の道場バーに「Google でログイン」 ---------- */
window.DojoAuth={ready:ready,
  signIn:function(){ready.then(function(){var p=new firebase.auth.GoogleAuthProvider();firebase.auth().signInWithPopup(p).catch(function(){firebase.auth().signInWithRedirect(p)})})},
  signOut:function(){ready.then(function(){firebase.auth().signOut()})}};
document.addEventListener('DOMContentLoaded',function(){
  var top=document.querySelector('header.top');if(!top)return;
  var b=document.createElement('button');b.type='button';b.className='snd auth';b.textContent='Google でログイン';top.appendChild(b);
  ready.then(function(u){if(u){b.innerHTML='<span class="lg">'+String(u.displayName||'ログイン中').replace(/[<>&"]/g,'')+'（</span>ログアウト<span class="lg">）</span>';b.onclick=window.DojoAuth.signOut}else{b.onclick=window.DojoAuth.signIn;
    // 記録は工房トップの引き継ぎで保存されるので、ここでのログインは指導者とつなぐときだけ要る
    var on=false;try{on=!!(localStorage.getItem('koubou-share')&&(localStorage.getItem('ksync-uid')||localStorage.getItem('bsync-uid')))}catch(e){}
    if(on){b.textContent='指導者とつなぐ';b.title='記録は工房の引き継ぎで保存されています。指導者とつなぐときだけ Google でログインします'}}});
});
})();
