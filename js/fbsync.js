/* 医療機器道場 — Google でログインしたときに、記録を別の端末へ引き継ぐ
   自分のサーバーで公開する版（js/fb.js が動いているとき）だけ働く。アーティファクトの中では何もしない。
   - 端末に保存している記録（点数・段位・講義の既読・復習リスト・人工呼吸器の点数・自作の症例など）を
     Firestore の progress/<uid> に {kv:{キー:値}, ts:{キー:更新時刻}} として保存する
   - ログインしたとき・保存するときに、クラウドの分と端末の分を合わせる
       点数：高い方／段位：合格を優先し点数は高い方／既読などの印：付いている方／それ以外：新しく書いた方
   - 前に別のアカウントでログインしていた端末では、その人の記録を消してからクラウドの分を入れる
   - 道場の中の人工呼吸器・蘇生モニター（iframe）が書いた分は storage イベントで拾う */
(function(){
'use strict';
var A=window.DojoAuth;if(!A||!window.localStorage)return;
var LS=window.localStorage;
// 引き継ぐキー（部屋コード・音の設定・内部用は除く。蘇生モニターの成績 rmdStats は自分で同期している）
var KEEP=/^(kikidojo:(?!instCode$|sound$|__)|vdojo-|rmdScen$)/;
var MAX=/^(kikidojo:best:|vdojo-(?!ch$|snd$|hh$|guide$|tutorial$))/;
var DAN=/^kikidojo:dan:(?!name$|migr10$)/;
var FLAG=/^(kikidojo:(lec:|seen:|dan:migr10$)|vdojo-(tutorial|guide)$)/;
var TSK='kikidojo:__ts',OWN='kikidojo:__uid';
var rawSet=Storage.prototype.setItem,rawRem=Storage.prototype.removeItem;
var ts={};try{ts=JSON.parse(LS.getItem(TSK)||'{}')||{}}catch(e){ts={}}
var ref=null,dirty=false,timer=null,applying=false,busy=null;

function saveTs(){try{rawSet.call(LS,TSK,JSON.stringify(ts))}catch(e){}}
function touch(k){if(applying||!KEEP.test(k))return;ts[k]=Date.now();saveTs();dirty=true;schedule()}
Storage.prototype.setItem=function(k,v){rawSet.call(this,k,v);if(this===LS)touch(String(k))};
Storage.prototype.removeItem=function(k){rawRem.call(this,k);if(this===LS)touch(String(k))};
// iframe（人工呼吸器・蘇生モニター）や別のタブが書いた分
addEventListener('storage',function(e){if(e.storageArea===LS&&e.key&&e.key!==TSK&&e.key!==OWN)touch(e.key)});

function localKeys(){var a=[];for(var i=0;i<LS.length;i++){var k=LS.key(i);if(k&&KEEP.test(k))a.push(k)}return a}
function num(v){var n=parseFloat(v);return isNaN(n)?null:n}
function obj(v){try{return JSON.parse(v)}catch(e){return null}}
function truthy(v){if(v==null)return false;var p=obj(v);return p===null?!!v&&v!=='0'&&v!=='false':!!p}
// a＝端末、b＝クラウド（どちらも文字列か null）
function merge(k,a,b,ta,tb){
  if(a===b)return a;
  if(MAX.test(k)){var x=num(a),y=num(b);if(x==null)return b;if(y==null)return a;return y>x?b:a}
  if(DAN.test(k)){var p=obj(a),q=obj(b);if(!p)return q?b:a;if(!q)return a;
    var hi=(Number(q.score)||0)>(Number(p.score)||0)?q:p;
    return JSON.stringify(Object.assign({},hi,{score:Math.max(Number(p.score)||0,Number(q.score)||0),pass:!!(p.pass||q.pass)}))}
  if(FLAG.test(k))return truthy(a)?a:truthy(b)?b:a;
  return tb>ta?b:a;
}
// クラウドの分を端末に合わせ込む。端末の値が変わったら true
function pull(rem,other){
  var kv=(rem&&rem.kv)||{},rts=(rem&&rem.ts)||{},keys={},changed=false;
  applying=true;
  if(other){localKeys().forEach(function(k){rawRem.call(LS,k)});ts={};changed=true}
  localKeys().forEach(function(k){keys[k]=1});Object.keys(kv).forEach(function(k){if(KEEP.test(k))keys[k]=1});Object.keys(ts).forEach(function(k){if(KEEP.test(k))keys[k]=1});
  Object.keys(keys).forEach(function(k){
    var a=LS.getItem(k),b=Object.prototype.hasOwnProperty.call(kv,k)?kv[k]:null,ta=ts[k]||0,tb=rts[k]||0;
    if(b!=null&&typeof b!=='string')b=JSON.stringify(b);
    var m=merge(k,a,b,ta,tb);
    if(m!==a){try{if(m==null)rawRem.call(LS,k);else rawSet.call(LS,k,m)}catch(e){}changed=true}
    if(Math.max(ta,tb))ts[k]=Math.max(ta,tb);
  });
  applying=false;saveTs();
  return changed;
}
function snapshot(){var kv={},t={};
  localKeys().forEach(function(k){kv[k]=LS.getItem(k);t[k]=ts[k]||0});
  Object.keys(ts).forEach(function(k){if(KEEP.test(k)&&!(k in kv)){kv[k]=null;t[k]=ts[k]}});
  return {kv:kv,ts:t,at:Date.now()}}
// 保存：先にクラウドの最新を取り込んでから書く（別の端末で進めた分を消さないため）
function upload(){
  if(!ref||!dirty)return Promise.resolve(false);
  if(busy)return busy.then(upload);
  dirty=false;
  busy=ref.get().then(function(s){var ch=pull(s.exists?s.data():null,false);return ref.set(snapshot()).then(function(){return ch})})
    .catch(function(e){dirty=true;console.warn('記録の保存に失敗しました',e);return false})
    .then(function(ch){busy=null;return ch});
  return busy;
}
function schedule(){if(!ref)return;clearTimeout(timer);timer=setTimeout(upload,4000)}
addEventListener('pagehide',function(){upload()});
document.addEventListener('visibilitychange',function(){if(document.hidden)upload()});

window.DojoSync={state:'off',flush:upload};
A.ready.then(function(u){
  if(!u||!window.firebase)return;
  ref=firebase.firestore().doc('progress/'+u.uid);window.DojoSync.state='syncing';
  var owner=null;try{owner=LS.getItem(OWN)}catch(e){}
  return ref.get().then(function(s){
    var changed=pull(s.exists?s.data():null,!!(owner&&owner!==u.uid));
    try{rawSet.call(LS,OWN,u.uid)}catch(e){}
    dirty=true;
    return upload().then(function(){
      window.DojoSync.state='ok';
      // アプリは起動時に記録を読んでいるので、引き継いだ分を見せるため1回だけ読み直す
      var once=false;try{once=sessionStorage.getItem('dojoSynced')==='1'}catch(e){}
      if(changed&&!once){try{sessionStorage.setItem('dojoSynced','1')}catch(e){}location.reload();return}
      try{sessionStorage.removeItem('dojoSynced')}catch(e){}
      var b=document.querySelector('header.top .auth');if(b)b.title='記録はこのアカウントに保存され、別の端末でも引き継がれます';
    });
  }).catch(function(e){window.DojoSync.state='error';console.warn('記録の引き継ぎに失敗しました',e)});
});
})();
