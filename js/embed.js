/* 医療機器道場 — 人工呼吸器・蘇生モニターの組み込み
   どちらも完成度の高い既存アプリ（apps/*.html）をそのまま使う。
   道場側の見出しやタブは付けず、上のバーの下いっぱいに表示して、そのアプリ自身の見出し・タブ・音のボタンを使う。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$}=D;
const vScores=()=>{let n=0;try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^vdojo-(?!ch$|guide$|hh$|snd$)/.test(k)&&+localStorage.getItem(k)>0)n++}}catch(e){}return n};
const APPS=[
  {id:'vent',name:'人工呼吸器',file:'apps/vent.html',tabs:['learn','cases','free'],def:'learn',progress:()=>`シナリオ ${vScores()} 本クリア`},
  {id:'defib',name:'蘇生モニター（除細動器）',file:'apps/defib.html',tabs:['study','megacode','instructor','link','monitor'],def:'study',theme:'dark',progress:()=>''}
];
const setTop=()=>{const h=document.querySelector('header.top');document.documentElement.style.setProperty('--toph',(h?h.offsetHeight:57)+'px')};
APPS.forEach(A=>D.register({id:A.id,name:A.name,progress:A.progress,
  enter(app,sub){
    const tab=A.tabs.includes(sub)?sub:A.def;
    const root=document.documentElement,prevTheme=root.getAttribute('data-theme');
    root.dataset.embed=A.id;if(A.theme)root.setAttribute('data-theme',A.theme);
    setTop();window.addEventListener('resize',setTop);
    const fr=el(`<iframe class="emb" title="${esc(A.name)}" src="${A.file}?v=${window.DOJO_V||''}${tab?'#'+tab:''}" allow="autoplay; fullscreen"></iframe>`);
    app.appendChild(fr);window.scrollTo(0,0);
    // 中で画面を移ったら、外の URL も合わせる（再読み込みや共有で同じ画面に戻れるように）
    fr.addEventListener('load',()=>{try{const w=fr.contentWindow;const sync=()=>{const h=w.location.hash.slice(1);const id=A.tabs.includes(h)?h:'';history.replaceState(null,'','#'+A.id+(id?'-'+id:''))};w.addEventListener('hashchange',sync)}catch(e){}});
    return{leave(){try{fr.src='about:blank'}catch(e){}delete root.dataset.embed;if(A.theme){prevTheme==null?root.removeAttribute('data-theme'):root.setAttribute('data-theme',prevTheme)}window.removeEventListener('resize',setTop)}};
  }}));
})();
