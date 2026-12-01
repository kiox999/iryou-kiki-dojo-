/* 別のタブに移ったら音を止める（戻ったら再開）。AudioContext をすべて把握して、見えない間は suspend する。
   rAF が止まると、流しっぱなしの音が最後の状態のまま鳴り続けてしまうため。iframe の中のアプリも同じ。 */
(function(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC||AC.__guard)return;const L=[];
  function G(o){const c=o?new AC(o):new AC();L.push(c);return c}G.prototype=AC.prototype;G.__guard=1;
  try{window.AudioContext=G;if(window.webkitAudioContext)window.webkitAudioContext=G}catch(e){}
  const hide=()=>L.forEach(c=>{if(c.state==='running'){c.__wasOn=1;c.suspend().catch(()=>{})}});
  const show=()=>L.forEach(c=>{if(c.__wasOn){c.__wasOn=0;c.resume().catch(()=>{})}});
  document.addEventListener('visibilitychange',()=>document.hidden?hide():show());
  window.addEventListener('pagehide',hide);window.addEventListener('blur',()=>{if(document.hidden)hide()});})();
/* 医療機器道場 — 組み込みアプリ（人工呼吸器・蘇生モニター）の画面をスマホ・タブレット用に作り分ける層
   機能やシナリオには触らず、並べ方と切り替えだけを足す。
   - 端末の種類：道場の中なら親ページの data-ui をそのまま使う。単独で開いたときは自分で判定する
   - html[data-ui] と html[data-vl]（pc / cockpit / tabs）を付ける
     cockpit：タブレット。画面いっぱいに固定し、左に機器、右にモニターと切り替え
     tabs   ：スマホ、または道場のシナリオの中に入っているとき（inset）。1画面ずつタブで切り替え
   window.AppLayer(cfg) で使う。cfg の中身は各アプリの最後に書く */
(()=>{
'use strict';
function detect(){
  try{const p=window.parent!==window&&window.parent.document.documentElement.dataset.ui;if(p)return p}catch(e){}
  const W=innerWidth,H=innerHeight,ipad=navigator.maxTouchPoints>1&&/Mac|iPad/.test(navigator.platform||navigator.userAgent||'');
  const touch=matchMedia('(pointer:coarse)').matches||ipad;
  if(touch)return Math.min(W,H)<600?'phone':'tablet';
  return W<720?'phone':'pc';
}
const R=document.documentElement,inset=/inset/.test(location.search);
window.AppLayer=function(cfg){
  const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
  let nav=null,pnav=null,strip=null,menuBtn=null,moved=[];
  const kind=()=>{const u=R.dataset.ui;return u==='pc'?'pc':(u==='tablet'&&!inset)?'cockpit':'tabs'};
  function apply(){
    const u=detect();R.dataset.ui=u;const k=kind();R.dataset.vl=k;if(inset)R.dataset.inset='';
    // 処置の中に入れておくもの（血ガスなど）：PC では元の場所に戻す
    (cfg.intoAct||[]).forEach(sel=>{const x=$(sel),a=$(cfg.act);if(!x||!a)return;
      if(k!=='pc'){if(x.parentNode!==a){moved.push([x,x.parentNode,x.nextSibling]);a.appendChild(x)}}
      else{const m=moved.find(v=>v[0]===x);if(m){m[1].insertBefore(x,m[2]);moved=moved.filter(v=>v!==m)}}});
    cfg.onApply&&cfg.onApply(k,u);
  }
  // ---- 下（inset のときは上）のタブ：tabs の画面で使う ----
  function build(){
    if(!cfg.tabs)return;
    nav=document.createElement('nav');nav.className='vl-nav';nav.setAttribute('aria-label','表示の切り替え');
    nav.innerHTML=cfg.tabs.map(([k,l])=>`<button type="button" data-k="${k}">${l}<i></i></button>`).join('');
    const host=$(cfg.wrap);host.prepend(nav);
    nav.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)setTab(b.dataset.k)});
    pnav=document.createElement('nav');pnav.className='vl-pnav';pnav.setAttribute('aria-label','右の表示の切り替え');
    pnav.innerHTML=cfg.panes.map(([k,l])=>`<button type="button" data-k="${k}">${l}<i></i></button>`).join('');
    host.prepend(pnav);
    pnav.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)setPane(b.dataset.k)});
    if(cfg.vit){strip=document.createElement('div');strip.className='vl-strip';strip.setAttribute('aria-hidden','true');
      strip.innerHTML=cfg.vit.map(([l,,c])=>`<span class="${c}">${l} <b>--</b></span>`).join('');host.prepend(strip);
      setInterval(()=>{if(R.dataset.vl!=='tabs')return;cfg.vit.forEach(([,sel],i)=>{const s=$(sel);strip.children[i].querySelector('b').textContent=s?s.textContent.trim()||'--':'--'})},500)}
    setTab(cfg.tabs[0][0]);setPane(cfg.panes[0][0]);
    // 新しい記録が来たら印をつける
    (cfg.watch||[]).forEach(([sel,k])=>{const x=$(sel);if(!x)return;new MutationObserver(()=>notify(k)).observe(x,{childList:true,subtree:sel.includes('abg')})});
  }
  function setTab(k){document.body.dataset.vm=k;nav&&nav.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-current',b.dataset.k===k);if(b.dataset.k===k)b.classList.remove('new')});if(R.dataset.vl==='tabs')window.scrollTo(0,0);cfg.onTab&&cfg.onTab(k)}
  function setPane(k){document.body.dataset.vp=k;pnav&&pnav.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-current',b.dataset.k===k);if(b.dataset.k===k)b.classList.remove('new')})}
  function notify(k){[nav,pnav].forEach(n=>{if(!n)return;const b=n.querySelector(`[data-k="${k}"]`);const cur=n===nav?document.body.dataset.vm:document.body.dataset.vp;if(b&&cur!==k)b.classList.add('new')})}
  // ---- 上のバー：題名と時間以外は「⋯」の中へ（バーの中身が描き直されても追いかける） ----
  function barMenu(){
    const bar=$(cfg.bar);if(!bar)return;
    const fix=()=>{
      if(bar.querySelector(':scope>.vl-menu')&&bar.querySelector(':scope>.vl-more')){const loose=[...bar.children].filter(x=>!x.matches('.vl-menu,.vl-more,'+cfg.keepInBar));if(!loose.length)return}
      ob.disconnect();
      let menu=bar.querySelector(':scope>.vl-menu');if(!menu){menu=document.createElement('div');menu.className='vl-menu'}
      [...bar.children].forEach(x=>{if(!x.matches('.vl-menu,.vl-more,'+cfg.keepInBar))menu.appendChild(x)});
      bar.appendChild(menu);
      if(!bar.querySelector(':scope>.vl-more')){menuBtn=document.createElement('button');menuBtn.type='button';menuBtn.className='vl-more';menuBtn.textContent='⋯';menuBtn.setAttribute('aria-label','メニュー');
        menuBtn.addEventListener('click',e=>{e.stopPropagation();bar.classList.toggle('vl-open')});}
      bar.appendChild(bar.querySelector(':scope>.vl-more')||menuBtn);
      ob.observe(bar,{childList:true});
    };
    const ob=new MutationObserver(fix);ob.observe(bar,{childList:true});fix();
    document.addEventListener('click',e=>{if(bar.classList.contains('vl-open')&&!e.target.closest('.vl-menu select,.vl-more'))bar.classList.remove('vl-open')});
  }
  function start(){apply();build();barMenu();addEventListener('resize',apply);
    try{if(window.parent!==window)window.parent.addEventListener('dojo:ui',apply)}catch(e){}
    if(cfg.css){const st=document.createElement('style');st.textContent=cfg.css;document.head.appendChild(st)}}
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
  return{setTab,setPane,notify,kind};
};
// 道場に戻る（道場の中で、上の道場バーを隠したとき用）
// 組み込まれた側から親のページを直接動かすと、ブラウザの制限で無視されることがある。親に頼んで親自身に移動してもらう
window.AppLayer.home=()=>{try{window.parent.postMessage({dojoNav:'home'},'*')}catch(e){}};
// 先に判定だけしておく（CSS がすぐ効くように）
R.dataset.ui=detect();
})();
