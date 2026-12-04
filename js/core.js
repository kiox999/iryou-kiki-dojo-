/* 医療機器道場 — 共通の土台
   すべての機器モジュールが共有する：患者モデル・シミュレーション時計・モニター・
   キーパッド・ダイアログ・シナリオ実行枠・トップ画面・ルーター */
/* 別のタブに移ったら音を止める（戻ったら再開）。AudioContext をすべて把握して、見えない間は suspend する。
   rAF が止まると、流しっぱなしの音が最後の状態のまま鳴り続けてしまうため。iframe の中のアプリも同じ。 */
(function(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC||AC.__guard)return;const L=[];
  function G(o){const c=o?new AC(o):new AC();L.push(c);return c}G.prototype=AC.prototype;G.__guard=1;
  try{window.AudioContext=G;if(window.webkitAudioContext)window.webkitAudioContext=G}catch(e){}
  const hide=()=>L.forEach(c=>{if(c.state==='running'){c.__wasOn=1;c.suspend().catch(()=>{})}});
  const show=()=>L.forEach(c=>{if(c.__wasOn){c.__wasOn=0;c.resume().catch(()=>{})}});
  document.addEventListener('visibilitychange',()=>document.hidden?hide():show());
  window.addEventListener('pagehide',hide);window.addEventListener('blur',()=>{if(document.hidden)hide()});})();
(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const el=html=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild};
const store={
  get(k,d){try{const v=localStorage.getItem('kikidojo:'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem('kikidojo:'+k,JSON.stringify(v))}catch(e){}}
};
/* ---------- 端末の判定（スマホ・タブレット・PC で画面を作り分ける） ----------
   タッチ操作が主の端末：短い辺が 600px 未満ならスマホ、それ以上ならタブレット。
   マウス操作の端末：幅 720px 未満ならスマホの画面、それ以外は PC。 */
function detectUI(){
  const W=innerWidth,H=innerHeight;
  const ipad=navigator.maxTouchPoints>1&&/Mac|iPad/.test(navigator.platform||navigator.userAgent||'');
  const touch=matchMedia('(pointer:coarse)').matches||ipad;
  if(touch)return Math.min(W,H)<600?'phone':'tablet';
  return W<720?'phone':'pc';
}
const UI={get kind(){return document.documentElement.dataset.ui||'pc'},get phone(){return this.kind==='phone'},get tablet(){return this.kind==='tablet'},get pc(){return this.kind==='pc'}};
function applyUI(){const k=detectUI(),r=document.documentElement;if(r.dataset.ui!==k){r.dataset.ui=k;window.dispatchEvent(new CustomEvent('dojo:ui',{detail:k}))}}
applyUI();addEventListener('resize',applyUI);addEventListener('orientationchange',()=>setTimeout(applyUI,200));
const fmt=(v,d=1)=>(Math.round(v*10**d)/10**d).toFixed(d);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mmss=s=>{s=Math.max(0,Math.floor(s));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};

/* ---------- 音 ---------- */
let actx=null,soundOn=store.get('sound',true);
function setSound(v){soundOn=!!v;store.set('sound',soundOn);window.dispatchEvent(new Event('dojo:sound'))}
/* 全体の音量（0〜1、端末に保存）。AudioContext の出力先を音量つまみに差し替える。ほかの画面で変えても storage イベントで追従 */
const VOLK='kikidojo:vol';
function volGet(){try{const v=parseFloat(localStorage.getItem(VOLK));return isFinite(v)?Math.min(1,Math.max(0,v)):.8}catch(e){return .8}}
function volWrap(ac){try{if(!ac||ac.__vol)return ac;const real=ac.destination,g=ac.createGain();g.gain.value=volGet()**2;g.connect(real);
  Object.defineProperty(ac,'destination',{value:g,configurable:true});ac.__vol=g;
  addEventListener('storage',e=>{if(e.key===VOLK)g.gain.setTargetAtTime(volGet()**2,ac.currentTime,.03)})}catch(e){}return ac}
function setVol(v){v=Math.min(1,Math.max(0,v));try{localStorage.setItem(VOLK,String(v))}catch(e){}if(actx&&actx.__vol)actx.__vol.gain.setTargetAtTime(v*v,actx.currentTime,.03);window.dispatchEvent(new Event('dojo:sound'))}
document.addEventListener('pointerdown',()=>{try{actx=actx||volWrap(new (window.AudioContext||window.webkitAudioContext)());if(actx.state==='suspended')actx.resume()}catch(e){}});
function beep(f=880,d=.12,v=.05){
  if(!soundOn||!actx)return;
  try{const o=actx.createOscillator(),g=actx.createGain();o.type='square';o.frequency.value=f;g.gain.value=v;o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+d)}catch(e){}
}

/* ---------- トースト・ダイアログ ---------- */
let toastTimer=0;
function toast(msg){
  let t=$('.toast');if(!t){t=el('<div class="toast" role="status"></div>');document.body.appendChild(t)}
  t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},2600);
}
function modal({title='',html='',actions=[{label:'OK',value:true,primary:true}],dismiss=true}){
  return new Promise(res=>{
    const ov=el(`<div class="ov"><div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      ${title?`<h2>${esc(title)}</h2>`:''}<div class="dlg-b">${html}</div>
      <div class="acts">${actions.map((a,i)=>`<button class="btn ${a.primary?'pri':''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div></div>`);
    const close=v=>{ov.remove();document.removeEventListener('keydown',key);res(v)};
    const key=e=>{if(e.key==='Escape'&&dismiss)close(null)};
    ov.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)close(actions[+b.dataset.i].value);else if(e.target===ov&&dismiss)close(null)});
    document.addEventListener('keydown',key);
    document.body.appendChild(ov);
    const p=ov.querySelector('.btn.pri')||ov.querySelector('.btn');p&&p.focus();
  });
}
function keypad(title,val,{unit='mL/h',decimals=1,min=0,max=999}={}){
  return new Promise(res=>{
    let s=val>0?String(+(+val).toFixed(decimals)):'',fresh=true;
    const keys=['7','8','9','4','5','6','1','2','3','0',decimals?'.':'',"⌫"];
    const ov=el(`<div class="ov"><div class="dlg kp" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2><div class="kp-d"><span class="kp-v"></span><small>${esc(unit)}</small></div>
      <div class="kp-k">${keys.map(k=>k?`<button data-k="${k}">${k}</button>`:'<span></span>').join('')}</div>
      <div class="kp-err"></div>
      <div class="acts"><button class="btn" data-a="c">キャンセル</button><button class="btn pri" data-a="ok">確定</button></div></div></div>`);
    const v=$('.kp-v',ov),err=$('.kp-err',ov);
    const show=()=>{v.textContent=s||'0'};
    const press=k=>{
      err.textContent='';
      if(fresh&&k!=='⌫')s='';fresh=false;
      if(k==='⌫'){s=s.slice(0,-1)}
      else if(k==='.'){if(!s.includes('.'))s=(s||'0')+'.'}
      else{const dp=s.split('.')[1];if(dp!==undefined&&dp.length>=decimals)return;if(s==='0')s='';if(s.replace('.','').length>=5)return;s+=k}
      show();
    };
    const ok=()=>{const n=parseFloat(s||'0');if(!(n>=min&&n<=max)){err.textContent=`${min}〜${max} の範囲で入力してください`;return}close(n)};
    const close=r=>{ov.remove();document.removeEventListener('keydown',key);res(r)};
    const key=e=>{if(/^[0-9.]$/.test(e.key))press(e.key);else if(e.key==='Backspace')press('⌫');else if(e.key==='Enter')ok();else if(e.key==='Escape')close(null)};
    ov.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.k)press(b.dataset.k);else if(b.dataset.a==='ok')ok();else if(b.dataset.a==='c')close(null)});
    document.addEventListener('keydown',key);document.body.appendChild(ov);show();$('.btn.pri',ov).focus();
  });
}

/* ---------- シミュレーション時計 ---------- */
class Sim{
  constructor(){this.t=0;this.speed=1;this.paused=false;this.subs=[];this.renders=[];this.raf=0;this.last=null;this.alive=false}
  on(f){this.subs.push(f)}
  onRender(f){this.renders.push(f)}
  start(){
    if(this.alive)return;this.alive=true;this.last=null;
    const loop=ts=>{
      if(!this.alive)return;
      if(this.last==null)this.last=ts;
      const rdt=Math.min(.25,(ts-this.last)/1000);this.last=ts;
      if(!this.paused){
        const sdt=rdt*this.speed,n=Math.max(1,Math.ceil(sdt/.2)),h=sdt/n;
        for(let i=0;i<n&&this.alive;i++){this.t+=h;for(const f of this.subs)f(h,this.t)}
      }
      for(const f of this.renders)f(this.t,this.paused?0:rdt);
      if(this.alive)this.raf=requestAnimationFrame(loop);
    };
    this.raf=requestAnimationFrame(loop);
  }
  stop(){this.alive=false;cancelAnimationFrame(this.raf)}
}

/* ---------- 患者モデル ----------
   循環：血管作動薬は「体内量A(µg)」→ 等価投与量 → 効果部位（遅れ30秒）→ MAP。
         ノルアドレナリンは半減期を約90秒として扱う。
   呼吸（resp を渡したときだけ）：吸入酸素濃度 fio2・PEEP 様効果・死腔洗い出し・再呼吸から
         肺胞気式 → 毛細管血 → シャント混合で SpO2、CO2 は時定数4分で目標値へ。
   いずれも教育用の簡略モデル。 */
const K_NAD=Math.LN2/90;
const sat=p=>1/(23400/(p*p*p+150*p)+1);
const invSat=s=>{let lo=5,hi=600;for(let i=0;i<40;i++){const m=(lo+hi)/2;sat(m)<s?lo=m:hi=m}return(lo+hi)/2};
class Patient{
  constructor(o={}){
    Object.assign(this,{label:'患者',weight:60,dx:'',baseMap:75,baseHr:90,spo2:96,rr:18,line:'中心静脈カテーテル',resp:null},o);
    this.A=0;this.ce=0;this.fluid=0;this.noise=0;this.hist=[];this.histS=[];this.histT=0;this.eq=0;
    this.fio2=.21;this.peep=0;this.washout=0;this.rebreathe=0;
    this.adj={map:0,hr:0,sp:0};this.spo2Base=this.spo2; // 指導者が加える変化
    if(this.resp){
      const r=this.resp={shunt:.05,grad:10,pif:30,rrBase:18,copd:0,co2Base:40,hco3:24,sv:.7,...this.resp};
      this.co2=r.co2Base;this.rr=r.rrBase;this.respCalc();this.spo2=this.spTarget;
    }
    this.calc();this.hist.push(this.map);this.histS.push(this.spo2);
  }
  give(mcg){if(mcg>0)this.A+=mcg}
  giveFluid(ml){if(ml>0)this.fluid+=ml}
  setSteady(g){this.A=g*this.weight/60/K_NAD;this.ce=g;this.eq=g;this.calc();this.hist=[this.map]}
  respCalc(){
    const r=this.resp;
    const PA=Math.max(0,this.fio2*713-this.co2/.8);
    const sh=clamp(r.shunt-this.peep*.04+Math.max(0,-this.adj.sp)*.012-Math.max(0,this.adj.sp)*.006,.02,.9);
    const sc=sat(Math.max(18,PA-r.grad));
    this.sa=(1-sh)*sc+sh*r.sv;this.spTarget=this.sa*100;
  }
  tick(dt){
    this.A=Math.max(0,this.A*Math.exp(-K_NAD*dt));
    this.eq=this.A*K_NAD*60/this.weight;
    this.ce+=(this.eq-this.ce)*(1-Math.exp(-dt/30));
    this.noise+=((Math.random()-.5)*1.2-this.noise*.08)*Math.min(1,dt);
    if(this.resp){
      const r=this.resp;
      const tgt=r.co2Base+r.copd*Math.max(0,this.spo2-90)+this.rebreathe*10-this.washout*(r.co2Base>45?4:2);
      this.co2+=(tgt-this.co2)*(1-Math.exp(-dt/240));
      this.respCalc();
      this.spo2+=(this.spTarget-this.spo2)*(1-Math.exp(-dt/20));
      let rr=r.rrBase-Math.min(1,this.washout)*(r.wob||0)-(this.spo2>=92?2:0)+(this.spo2<85?4:0);
      if(this.co2>75)rr-=(this.co2-75)*.35;
      this.rr+=(clamp(rr,6,50)-this.rr)*(1-Math.exp(-dt/30));
    }
    else{const tg=clamp(this.spo2Base+this.adj.sp,50,100);this.spo2+=(tg-this.spo2)*(1-Math.exp(-dt/20))}
    this.calc();
    this.histT+=dt;if(this.histT>=5){this.histT=0;this.hist.push(this.ovM??this.map);this.histS.push(this.ovS??this.spo2);if(this.hist.length>240){this.hist.shift();this.histS.shift()}}
  }
  calc(){
    const c=Math.max(0,this.ce);
    const fl=Math.min(5,this.fluid/500*3);
    this.map=this.baseMap+60*c/(c+.35)+fl+this.noise+this.adj.map;
    const hyp=this.resp&&this.spo2<92?(92-this.spo2)*1.4:0;
    this.hr=Math.max(30,this.baseHr-.5*(this.map-this.baseMap-this.noise-this.adj.map)+this.noise*.6+hyp+this.adj.hr);
  }
  get sbp(){return Math.round(this.map*1.4)}
  get dbp(){return Math.round(this.map*.8)}
  get pao2(){return this.resp?invSat(clamp(this.spo2/100,.3,.9995)):95}
  get ph(){return this.resp?6.1+Math.log10(this.resp.hco3/(.03*this.co2)):7.4}
  get jcs(){
    if(!this.resp)return'0';const c=this.co2;
    if(c>=105)return'III-100';if(c>=92)return'II-20';if(c>=82)return'II-10';if(c>=72)return'I-2';
    if(this.spo2<80)return'I-3（不穏）';return'0';
  }
  bloodGas(){return{ph:this.ph,pao2:this.pao2,paco2:this.co2,hco3:this.resp?this.resp.hco3:24}}
}

/* ---------- モニター ----------
   opt.trend: 'map'（平均血圧）か 'spo2'。opt.band: SpO2 目標帯 [lo,hi] */
function monitor(p,{showDose=false,trend='map',band=null,extra='',abp=null,cap=null,sim=null,nibpEvery=300,label='成人'}={}){
  /* 病棟・ICU のベッドサイドモニター（蘇生モニター道場・人工呼吸器道場と同じ見た目と音）
     波形は実時間で流れる（25 mm/s 相当）。NIBP はタップで測定、nibpEvery 秒（シナリオ時間）ごとに自動測定。
     abp: 観血的動脈圧を表示（既定：患者に昇圧薬モデルがあるとき）。cap: カプノグラフィ（既定：挿管中のみ） */
  const useA=()=>abp??!!(p.ov&&p.ov.abp);
  const isS=trend==='spo2';
  const n=el(`<div class="smon" aria-label="生体情報モニター">
    <div class="smh"><span class="ma"></span><button class="mmute" type="button">アラーム消音</button><button class="mtr" type="button" aria-pressed="false">トレンド</button><span class="mclk"></span></div>
    <div class="smb"><div class="smc"><canvas class="mcv"></canvas><canvas class="mtc" hidden></canvas></div>
      <div class="smn">
        <div class="mn hr"><span class="k">HR /分</span><span class="v m-hr">--</span></div>
        <div class="mn sp"><span class="k">SpO₂ %</span><span class="v m-sp">--</span></div>
        <button class="mn bp" type="button"><span class="k"><span class="m-bpk">NIBP</span> <i class="m-bpt"></i></span><span class="v m-bp">--</span><span class="mm m-map"></span></button>
        <div class="mn rr"><span class="k m-rrk">RR /分</span><span class="v m-rr">--</span><span class="k m-rr2"></span></div>
      </div></div>
    <div class="smx">${p.resp?`<span>意識 JCS <b class="m-jcs">0</b></span>`:''}${extra}${showDose?'<span class="m-dose"></span>':''}</div></div>`);
  const cv=$('.mcv',n),tc=$('.mtc',n);let MW=0,MH=0,TW=0,TH=0;
  const fit=(c)=>{const r=c.getBoundingClientRect(),d=window.devicePixelRatio||1;if(!r.width)return[0,0];c.width=r.width*d;c.height=r.height*d;c.getContext('2d').setTransform(d,0,0,d,0,0);return[r.width,r.height]};
  const ro=new ResizeObserver(()=>{[MW,MH]=fit(cv);if(!tc.hidden)[TW,TH]=fit(tc)});ro.observe(cv);ro.observe(tc);
  const live=()=>!sim||!sim.paused; // 開始前・一時停止中は音を出さない
  const N=480,R=80,B={e:new Float32Array(N),p:new Float32Array(N),r:new Float32Array(N),i:0};
  let ph=0,rph=0,capV=0,lastBeat=0,muteT=0,lastAl=0,showTr=false,alT=0,lastLv=0;
  const nib={v:null,t:0,meas:0,next:0};
  const num=x=>{const v=parseFloat(String(x).replace(/[()]/g,''));return isFinite(v)?v:null};
  // 表示値のゆらぎ（実機と同じく、数値は数秒ごとに少しずつ動く。患者モデルには影響しない）
  const NZ={hr:0,sp:0,rr:0,bp:0,t:0},rw=(x,a,m)=>clamp(x+(Math.random()-.5)*a,-m,m);
  function drift(dt){NZ.t+=dt;if(NZ.t<1.2)return;NZ.t=0;NZ.hr=rw(NZ.hr,2.2,3);NZ.sp=rw(NZ.sp,1.2,1.2);NZ.rr=rw(NZ.rr,1.6,2);NZ.bp=rw(NZ.bp,3,4)}
  const vals0=()=>{const o=p.ov;
    const hr=o?num(o.hr):p.hr,sp=o?num(o.spo2):p.spo2,rr=o?num(o.rr):p.rr;
    let sys=p.sbp,dia=p.dbp;if(o&&o.bp){const m=String(o.bp).match(/(\d+)\s*\/\s*(\d+)/);if(m){sys=+m[1];dia=+m[2]}else{sys=null;dia=null}}
    const intub=!!(o&&o.intub)||!!p.intubated;const et=o&&o.etco2!=null?num(o.etco2):(p.resp?Math.max(0,p.co2-(intub?4:8)):35);
    return{hr,sp,rr,sys,dia,map:sys!=null?Math.round((sys+2*dia)/3):null,et,arrest:!!(o&&o.arrest),intub}};
  const vals=()=>{const v=vals0();if(v.arrest)return v;
    if(v.hr)v.hr=Math.max(20,v.hr+NZ.hr);if(v.sp)v.sp=Math.min(100,v.sp+NZ.sp);if(v.rr)v.rr=Math.max(4,v.rr+NZ.rr);
    if(v.sys!=null){const rsv=Math.sin(rph*Math.PI*2)*(v.intub?3:1.5);v.sys+=NZ.bp+rsv;v.dia+=NZ.bp*.6;v.map=Math.round((v.sys+2*v.dia)/3)}
    return v};
  const gs=(x,m,w)=>Math.exp(-(((x-m)/w)**2));
  function sample(dt){
    const v=vals(),hr=v.hr||0,iv=60/Math.max(20,hr||60),cap0=cap??v.intub;
    if(v.arrest||!hr){const t=performance.now()/1000;B.e[B.i]=v.arrest?.35*Math.sin(t*31)+.25*Math.sin(t*47+1)+.15*Math.sin(t*13):(Math.random()-.5)*.03;B.p[B.i]=0;}
    else{ph+=dt;if(ph>=iv){ph-=iv;beat(v)}const k=Math.min(1,iv/.8),tb=ph;
      B.e[B.i]=.12*gs(tb,.1*k,.025)-.12*gs(tb,.2*k,.008)+gs(tb,.22*k,.011)-.28*gs(tb,.245*k,.01)+.3*gs(tb,.45*k,.055)+(Math.random()-.5)*.03;
      if(useA()){const f=tb/iv,up=f<.1?f/.1:Math.exp(-(f-.1)*3.2)*(1-.14*gs(f,.34,.03))+.1*gs(f,.4,.05);B.p[B.i]=(v.dia||0)+((v.sys||0)-(v.dia||0))*Math.min(1,up)}
      else B.p[B.i]=clamp((v.sys||0)/120,.05,1.2)*(gs(tb,.25*k+.08,.09)+.35*gs(tb,.5*k+.1,.08))*(v.sp>60?1:.4)}
    const rr=Math.max(0,v.rr||0);
    if(rr>0){rph+=dt*rr/60;if(rph>=1)rph-=1}
    if(cap0){const ex=rr>0&&rph>.38;capV+=((ex?v.et:0)-capV)*Math.min(1,dt/(ex?.12:.05));B.r[B.i]=capV}
    else B.r[B.i]=rr>0?Math.sin(rph*Math.PI*2)*.5+.5:.5;
    B.i=(B.i+1)%N;
  }
  function beat(v){if(!soundOn||!actx||!live())return;const a=actx,o=a.createOscillator(),g=a.createGain(),f=380+(clamp(v.sp||60,60,100)-60)*13,d=.07,vol=.02,t0=a.currentTime;
    o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(vol,t0+.006);g.gain.setValueAtTime(vol,t0+d-.02);g.gain.linearRampToValueAtTime(0,t0+d);o.connect(g);g.connect(a.destination);o.start(t0);o.stop(t0+d+.03)}
  function lanes(){const a=useA(),c=cap??vals().intub;return[['II',B.e,-.45,1.15,'#3ef06a',.4],a?['ART',B.p,0,180,'#ff5b52',.32]:['Pleth',B.p,-.1,1.4,'#4fe0ff',.3],c?['CO₂',B.r,-2,50,'#ffe14d',.28]:['RESP',B.r,-.3,1.3,'#ffe14d',.28]]}
  function draw(){
    if(showTr){drawTrend();return}
    if(!MW)return;const c=cv.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,MW,MH);
    let y0=0;c.font='11px "Zen Kaku Gothic New",sans-serif';
    lanes().forEach(([l,buf,a,b,col,fr])=>{const h=MH*fr,Y=v=>y0+h-3-clamp((v-a)/(b-a),0,1)*(h-14);
      c.fillStyle=col;c.textAlign='left';c.fillText(l,4,y0+11);
      if(l==='CO₂'||l==='ART'){const g=l==='CO₂'?40:65;c.strokeStyle='#333';c.setLineDash([2,4]);c.beginPath();c.moveTo(0,Y(g)+.5);c.lineTo(MW,Y(g)+.5);c.stroke();c.setLineDash([]);c.fillStyle='#776';c.textAlign='right';c.fillText(String(g),MW-3,Y(g)-2)}
      c.strokeStyle=col;c.lineWidth=1.6;c.beginPath();let pen=0;
      for(let i=0;i<N;i++){if((i-B.i+N)%N<8){pen=0;continue}const x=MW*i/(N-1),y=Y(buf[i]);if(!pen){c.moveTo(x,y);pen=1}else c.lineTo(x,y)}
      c.stroke();y0+=h});
  }
  function drawTrend(){
    if(!TW)[TW,TH]=fit(tc);if(!TW)return;const c=tc.getContext('2d'),W=TW,H=TH;c.fillStyle='#000';c.fillRect(0,0,W,H);
    const [lo,hi]=isS?[70,100]:[30,130],y=v=>H-14-(clamp(v,lo,hi)-lo)/(hi-lo)*(H-30);
    c.font='11px "Zen Kaku Gothic New",sans-serif';c.fillStyle=isS?'#4fe0ff':'#ff8a80';c.textAlign='left';c.fillText(isS?'SpO₂ トレンド（20分）':'平均血圧 トレンド（20分）',4,12);
    c.strokeStyle='#222';(isS?[80,90]:[50,90,110]).forEach(v=>{c.beginPath();c.moveTo(0,y(v));c.lineTo(W,y(v));c.stroke()});
    c.fillStyle='#888';c.textAlign='right';(isS?[80,90]:[50,90,110]).forEach(v=>c.fillText(String(v),W-3,y(v)-2));
    if(isS&&band){c.fillStyle='rgba(79,224,255,.12)';c.fillRect(0,y(band[1]),W,y(band[0])-y(band[1]))}
    if(!isS){c.setLineDash([4,4]);c.strokeStyle='rgba(255,210,120,.7)';c.beginPath();c.moveTo(0,y(65));c.lineTo(W,y(65));c.stroke();c.setLineDash([])}
    const h=isS?p.histS.concat([p.ovS??p.spo2]):p.hist.concat([p.ovM??p.map]),NN=241;
    c.strokeStyle=isS?'#4fe0ff':'#ff6b6b';c.lineWidth=2;c.beginPath();h.forEach((v,i)=>{const x=W-(h.length-1-i)/(NN-1)*W;i?c.lineTo(x,y(v)):c.moveTo(x,y(v))});c.stroke();c.lineWidth=1;
    c.fillStyle='#888';c.textAlign='left';c.fillText('−20分',4,H-2);c.textAlign='right';c.fillText('現在',W-3,H-2);
  }
  const spLo=band&&band[0]<90?85:90;
  function alarms(v){const L=[],nb=useA()?{s:v.sys,d:v.dia}:nib.v,hr=Math.round(v.hr||0),sp=Math.round(v.sp||0),rr=Math.round(v.rr||0);
    if(v.arrest)L.push([2,'VF/VT']);else if(!hr)L.push([2,'Asystole']);
    if(hr&&hr<35)L.push([2,'Extreme Brady '+hr]);
    if(sp&&sp<70)L.push([2,'Desat '+sp]);
    if(nb&&nb.s!=null&&nb.s<70)L.push([2,(useA()?'ART':'NBP')+' Sys Extreme Low '+nb.s]);
    if(hr>=35&&hr<50)L.push([1,'Brady '+hr]);
    if(hr>130)L.push([1,'Tachy '+hr]);
    if(sp>=70&&sp<spLo)L.push([1,'SpO2 Low '+sp]);
    if(nb&&nb.s!=null){if(nb.s>=70&&nb.s<90)L.push([1,(useA()?'ART':'NBP')+' Sys Low '+nb.s]);else if(nb.s>180)L.push([1,(useA()?'ART':'NBP')+' Sys High '+nb.s])}
    if(rr>0&&rr<8)L.push([1,'RR Low '+rr]);else if(rr>30)L.push([1,'RR High '+rr]);
    return L.sort((a,b)=>b[0]-a[0])}
  function playRed(){for(let i=0;i<7;i++)bell(987.8,i*.07,.2)}
  function playYellow(){harp(880,0,.16,.12);harp(698.5,.16,.5,.12)}
  $('.mmute',n).addEventListener('click',()=>{muteT=muteT>Date.now()?0:Date.now()+120000;paint(vals())});
  $('.mtr',n).addEventListener('click',e=>{showTr=!showTr;tc.hidden=!showTr;cv.hidden=showTr;e.currentTarget.setAttribute('aria-pressed',showTr);if(showTr){[TW,TH]=fit(tc)}draw()});
  const bpb=$('.mn.bp',n);bpb.addEventListener('click',()=>{if(useA())return;if(!nib.meas){nib.meas=performance.now()+4000;window.Dojo.snd&&window.Dojo.snd.nibp()}});
  let acc=1,simLast=sim?sim.t:0,AL=[],disp=null;const ALS={};
  function paint(v){
    const o=p.ov,a=useA();
    $('.m-hr',n).textContent=v.hr!=null&&!v.arrest?Math.round(v.hr):'---';
    $('.m-sp',n).textContent=v.sp!=null&&!v.arrest?Math.round(v.sp):'---';
    $('.m-bpk',n).textContent=a?'ART':'NIBP';
    if(a){$('.m-bp',n).classList.remove('meas');$('.m-bp',n).textContent=v.sys!=null?`${Math.round(v.sys)}/${Math.round(v.dia)}`:'--';$('.m-map',n).textContent=v.map!=null?`(${v.map})`:'';$('.m-bpt',n).textContent=''}
    else{$('.m-bp',n).classList.toggle('meas',!!nib.meas);$('.m-bp',n).textContent=nib.meas?'測定中':nib.v?`${nib.v.s}/${nib.v.d}`:'--';$('.m-map',n).textContent=nib.v&&!nib.meas?`(${nib.v.m})`:'';$('.m-bpt',n).textContent=nib.v?mmss(nib.t):''}
    bpb.classList.toggle('bad',a?(v.sys!=null&&v.sys<90):!!(nib.v&&nib.v.s<90));bpb.classList.toggle('art',a);
    const c0=cap??v.intub;$('.m-rrk',n).textContent=c0?'EtCO₂ mmHg':'RR /分';$('.m-rr',n).textContent=c0?Math.round(v.et||0):(v.rr!=null?Math.round(v.rr):'--');$('.m-rr2',n).textContent=c0&&v.rr!=null?`RR ${Math.round(v.rr)}`:'';
    $('.mn.hr',n).classList.toggle('bad',!!AL.find(x=>/Brady|Tachy|Asystole|VF/.test(x[1])));$('.mn.sp',n).classList.toggle('bad',!!AL.find(x=>/SpO2|Desat/.test(x[1])));
    const ma=$('.ma',n);if(AL.length){const t=AL[0];ma.className='ma l'+t[0];ma.textContent=(t[0]===2?'*** ':'** ')+t[1]+(AL.length>1?`  (+${AL.length-1})`:'')+(muteT>Date.now()?'  Alarm Paused':'')}else{ma.className='ma';ma.textContent=''}
    const mm=$('.mmute',n),on=muteT>Date.now();mm.textContent=on?`消音中 ${Math.ceil((muteT-Date.now())/1000)}秒`:'アラーム消音';mm.classList.toggle('on',on);
    disp={hr:$('.m-hr',n).textContent,sp:$('.m-sp',n).textContent,bp:$('.m-bp',n).textContent,rr:c0?'':$('.m-rr',n).textContent};
    $('.mclk',n).textContent=sim?mmss(sim.t):'';
    const j=$('.m-jcs',n);if(j)j.textContent=p.jcs;
    const d=$('.m-dose',n);if(d)d.textContent=`体内の昇圧薬（等価）${fmt(p.eq,2)} γ`;
  }
  let rt0=performance.now(),sacc=0;
  return{node:n,
    measure(){if(!useA()&&!nib.meas){nib.meas=performance.now()+4000;window.Dojo.snd&&window.Dojo.snd.nibp()}},
    get nibp(){return nib.v},
    get disp(){return disp},
    update(rdt){
      const now=performance.now(),dt=Math.min(.2,(now-rt0)/1000);rt0=now;
      sacc+=dt*R;while(sacc>=1){sacc-=1;sample(1/R)}
      drift(dt);
      const v=vals();
      if(sim&&!useA()){if(sim.t-simLast<0)simLast=sim.t;if(sim.t>=nib.next&&!nib.meas){nib.next=sim.t+nibpEvery;nib.meas=now+4000;window.Dojo.snd&&window.Dojo.snd.nibp()}simLast=sim.t}
      if(nib.meas&&now>=nib.meas){const r=()=>Math.round((Math.random()-.5)*6);if(v.sys!=null&&!v.arrest){nib.v={s:Math.round(v.sys)+r(),d:Math.round(v.dia)+r()};nib.v.m=Math.round((nib.v.s+2*nib.v.d)/3)}else nib.v={s:'---',d:'---',m:'--'};nib.t=sim?sim.t:0;nib.meas=0}
      acc+=rdt||0;draw();
      // アラーム音は蘇生モニター道場と同じ：赤は 1.1 秒ごと、黄は 1.0 秒ごとに鳴らし続ける（レベルが変わったらすぐ鳴らす）
      const lv=AL.length?AL[0][0]:0;if(lv!==lastLv){lastLv=lv;alT=0}
      if(lv&&live()&&soundOn&&actx&&muteT<=Date.now()){alT-=dt;if(alT<=0){if(lv===2){playRed();alT=1.1}else{playYellow();alT=1.0}}}else alT=0;
      if(acc<.25)return;const adt=acc;acc=0;
      // 実機と同じく、黄は数秒続いてから鳴らし始め、戻ってからも数秒は鳴らし続ける（閾値付近での点滅を防ぐ）
      const raw=alarms(v),now2=performance.now(),seen=new Set();
      raw.forEach(a=>{const k=a[1].replace(/\s*[-\d.]+$/,'');seen.add(k);const r=ALS[k]||(ALS[k]={on:0,off:0});r.on+=adt;r.off=0;r.a=a});
      Object.keys(ALS).forEach(k=>{if(!seen.has(k)){ALS[k].off+=adt;ALS[k].on=0;if(ALS[k].off>3)delete ALS[k]}});
      AL=Object.values(ALS).filter(r=>r.a[0]===2||r.on>=2||r.off>0&&r.off<=3).map(r=>r.a).sort((a,b)=>b[0]-a[0]);
      paint(v);
    }};
}
/* 蘇生モニター道場と同じアラーム音（赤：ベル7連、黄：ハープ2音） */
let ALF=null,HB=null;
function almOut(a){if(!ALF){ALF=a.createBiquadFilter();ALF.type='peaking';ALF.frequency.value=3000;ALF.Q.value=.9;ALF.gain.value=1;ALF.connect(a.destination)}return ALF}
function bell(f,when,vol,k=1){if(!actx)return;const a=actx,t=a.currentTime+when,out=almOut(a);
  [['sine',1,vol,.34],['sine',1.003,vol*.5,.34],['sine',2,vol*.22,.18],['sine',2.76,vol*.18,.1],['triangle',1,vol*.35,.25]].forEach(([ty,m,v,d])=>{const o=a.createOscillator(),g=a.createGain();o.type=ty;o.frequency.value=f*m;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.003);g.gain.setValueAtTime(v,t+.025);g.gain.exponentialRampToValueAtTime(.0001,t+d*k);o.connect(g).connect(out);o.start(t);o.stop(t+d*k+.02)})}
function harpBus(a){if(HB)return HB;const m=a.createGain(),sh=a.createBiquadFilter(),lp=a.createBiquadFilter(),cp=a.createDynamicsCompressor();
  sh.type='lowshelf';sh.frequency.value=320;sh.gain.value=2.5;lp.type='lowpass';lp.frequency.value=6000;lp.Q.value=.4;
  cp.threshold.value=-18;cp.knee.value=24;cp.ratio.value=3.5;cp.attack.value=.004;cp.release.value=.16;
  m.connect(sh);sh.connect(lp);lp.connect(cp);cp.connect(a.destination);
  const nn=Math.floor(a.sampleRate*1.4),b=a.createBuffer(2,nn,a.sampleRate);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<nn;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/nn,3.2)}
  const cv=a.createConvolver();cv.buffer=b;const vg=a.createGain();vg.gain.value=.24;const send=a.createGain();send.gain.value=1.17;send.connect(cv);cv.connect(vg);vg.connect(m);
  HB={m,send};return HB}
function harp(f,when,len,vol){if(!actx)return;const a=actx,Bb=harpBus(a),t=a.currentTime+when,dur=len*2,out=a.createGain();out.connect(Bb.m);out.connect(Bb.send);
  [[1,1],[2,.36],[3,.18],[4,.09],[5,.05]].forEach((pp,i)=>{const o=a.createOscillator(),g=a.createGain();o.type='triangle';o.frequency.value=f*pp[0]*(1+(i?(i%2?1:-1)*.0016:0));
    const pv=Math.max(.0001,vol*pp[1]);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(pv,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+dur*(i?Math.max(.35,1-i*.22):1));
    o.connect(g);g.connect(out);o.start(t);o.stop(t+dur+.05)})}
function mobileKit(root,getP,tabs,{sim=null,getDisp=null}={}){
  const strip=el(`<div class="mstrip" aria-hidden="true"><span class="ms-t"></span><span class="ms-v hr">HR <b class="ms-hr">--</b></span><span class="ms-v bp">BP <b class="ms-bp">--</b></span><span class="ms-v sp">SpO₂ <b class="ms-sp">--</b></span><span class="ms-v rr">RR <b class="ms-rr">--</b></span></div>`);
  const bar=el(`<nav class="mbar" aria-label="表示の切り替え">${tabs.map(([k,l])=>`<button type="button" data-m="${k}">${l}<i></i></button>`).join('')}</nav>`);
  root.prepend(strip);root.appendChild(bar);root.dataset.m=tabs[0][0];root.classList.add('mkit');
  const set=k=>{root.dataset.m=k;bar.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-current',b.dataset.m===k);if(b.dataset.m===k)b.classList.remove('new')});window.scrollTo({top:0})};
  bar.addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(b)set(b.dataset.m)});set(tabs[0][0]);
  let acc=1;
  return{set,notify(k){const b=bar.querySelector(`[data-m="${k}"]`);if(b&&root.dataset.m!==k)b.classList.add('new')},
    update(rdt){acc+=rdt||0;if(acc<.3)return;acc=0;const p=getP();if(!p)return;const o=p.ov;
      const dd=getDisp&&getDisp();if(dd){$('.ms-hr',strip).textContent=dd.hr;$('.ms-bp',strip).textContent=dd.bp;$('.ms-sp',strip).textContent=dd.sp;$('.ms-rr',strip).textContent=dd.rr||Math.round(p.rr);if(sim)$('.ms-t',strip).textContent=mmss(sim.t);return}
      $('.ms-hr',strip).textContent=o?o.hr:Math.round(p.hr);$('.ms-bp',strip).textContent=o?o.bp:`${p.sbp}/${p.dbp}`;
      $('.ms-sp',strip).textContent=o?o.spo2:Math.round(p.spo2);$('.ms-rr',strip).textContent=o?o.rr:Math.round(p.rr);
      if(sim)$('.ms-t',strip).textContent=mmss(sim.t)}};
}
/* ---------- シナリオ実行枠（人工呼吸器道場と同じ作り） ----------
   sc = {id,title,lead(症例文),order(指示),speed,timeout,patient,monitor,steps:[[id,label,重み]],hideSteps,
         tips:[ヒント…] または hint(HTML),debrief(HTML),acts:[{l,f(ctx)}],build(ctx),check(ctx,dt)}
   build(ctx) は {nodes:[...], side:[...], tick(dt), update(rdt)} を返す
   ctx.log(msg,type)：type は ''(操作)・'info'(所見)・'call'(連絡)・'ok'(達成)・'bad'(警告)・'hint' */
const LTAG={'':'操作',info:'所見',call:'連絡',ok:'達成',bad:'警告',hint:'ヒント'};
const LF=[['all','すべて'],['n','所見・連絡'],['s','操作'],['w','警告・達成']];
const LFOK={n:['info','call'],s:[''],w:['ok','bad']};
const tipsOf=sc=>{if(sc.tips)return sc.tips;if(!sc.hint)return[];const d=document.createElement('div');d.innerHTML=sc.hint.replace(/<br\s*\/?>/g,'　');
  const xs=[...d.querySelectorAll('p,li')].filter(x=>!x.querySelector('p,li')).map(x=>x.textContent.trim()).filter(Boolean);return xs.length?xs:[d.textContent.trim()]};
function runScenario(app,sc,{onExit,onRetry}){
  const sim=new Sim();sim.speed=sc.exam?1:(sc.speed||1);sim.paused=true; // 認定試験は等倍で始める（速さは受験者が選ぶ）
  const patient=new Patient(sc.patient);
  const tips=tipsOf(sc);let tipI=0,hideObj=!!sc.hideSteps,started=false;
  const node=el(`<section class="band play" data-tp="case">
    <div class="play-bar"><button class="btn ghost b-back" type="button" aria-label="一覧へ戻る">←<span class="bk-l"> 一覧へ</span></button><h2>${esc(sc.title)}</h2>
      <div class="clock"><span class="c-t" aria-label="経過時間">0:00</span>${sc.exam&&sc.limit?'<span class="c-lim" role="timer" aria-label="試験の残り時間"></span>':''}
        <button class="btn pri b-pause" type="button">開始する</button>${sc.exam?'<span class="pill warn">認定試験</span>':''}
        <div class="c-more">
          <div class="spd" role="group" aria-label="時間の速さ">${(sc.speeds||[1,2,5,10]).map(v=>`<button type="button" data-s="${v}" aria-pressed="${v===sim.speed}">×${v}</button>`).join('')}</div>
          <button class="btn b-snd" type="button"></button>
          <button class="btn b-fin" type="button">終了して評価</button></div>
        <button class="btn b-more" type="button" aria-label="メニュー" aria-expanded="false">⋯</button></div></div>
    <nav class="tpnav" aria-label="右の表示の切り替え"><button type="button" data-tp="case">症例・課題<i></i></button><button type="button" data-tp="act">処置・評価<i></i></button><button type="button" data-tp="log">記録<i></i></button></nav>
    <div class="card stem">
      <div class="stem-txt">${sc.lead||''}</div>
      <div class="order"><b class="o-h">指示</b><div class="o-body">${sc.order||''}</div></div>
      <div class="objrow"><b class="small">課題</b><div class="objs"></div>
        ${sc.exam?'':`<button class="btn hb b-obj" type="button">${hideObj?'課題を表示':'課題を隠す'}</button>${tips.length?'<button class="btn hb b-hint" type="button">ヒントを見る</button>':''}`}</div>
      <p class="hintx"></p>
      <button class="btn pri b-start2" type="button">開始する</button></div>
    <div class="play-grid"><div class="play-dev devs"></div>
      <aside class="play-side"><div class="mon-slot"></div><div class="side-x"></div>
        <div class="card acts-c" hidden><h3>処置・評価</h3><div class="pacts"></div></div>
        <div class="card m-log"><div class="logh"><h3>記録</h3><div class="lf">${LF.map(([k,l],i)=>`<button type="button" data-lf="${k}" class="${i?'':'on'}">${l}</button>`).join('')}</div></div><div class="log" data-f="all" aria-live="polite"></div></div>
      </aside></div>
    <p class="note">教育用の簡易モデルです。実機・実患者の挙動とは異なります。実際の診療は施設のプロトコルと指導医の判断に従ってください。</p></section>`);
  app.appendChild(node);
  const logEl=$('.log',node),objEl=$('.objs',node),tEl=$('.c-t',node),hx=$('.hintx',node),limEl=$('.c-lim',node);
  const MT=[['case','症例'],['dev','機器'],...(sc.noMonitor?[]:[['mon','モニター']]),['act','処置'],['log','記録']];
  const mk0=mobileKit(node,()=>patient,MT,{sim,getDisp:()=>ctx.monitor&&ctx.monitor.disp});
  // タブレット：右（縦向きは下）の表示を「症例・課題／処置・評価／記録」で切り替える
  const tpn=$('.tpnav',node);
  const tpSet=k=>{node.dataset.tp=k;$$('button',tpn).forEach(b=>{b.setAttribute('aria-current',b.dataset.tp===k);if(b.dataset.tp===k)b.classList.remove('new')})};
  tpn.addEventListener('click',e=>{const b=e.target.closest('[data-tp]');if(b)tpSet(b.dataset.tp)});tpSet('case');
  const ALIAS={order:'case',steps:'case',task:'case',pt:'mon'};
  const mk={...mk0,set:k=>{k=ALIAS[k]||k;mk0.set(k);if(k!=='dev'&&k!=='mon')tpSet(k)},notify:k=>{k=ALIAS[k]||k;mk0.notify(k);const b=tpn.querySelector(`[data-tp="${k}"]`);if(b&&node.dataset.tp!==k)b.classList.add('new')}};
  const actVis=()=>{const has=!$('.acts-c',node).hidden;const b=tpn.querySelector('[data-tp=act]');if(b)b.hidden=!has;const m=node.querySelector('.mbar [data-m=act]');if(m)m.hidden=!has};
  const fired=[];
  const ctx={sc,sim,patient,s:{},marks:new Set(),deds:[],done:false,get mk(){return mk},
    get t(){return sim.t},
    // 試験の持ち時間：場面ごとの残り（実時間）。due() が呼ばれた場面のうち、いちばん短いもの
    noteDue(rem){if(rem<ctx._dm)ctx._dm=rem},_dm:Infinity,dueRem:Infinity,
    rt:0, // 実時間の経過（開始後・一時停止を除く）。試験の制限時間と持ち時間に使う
    events:[],markT:{},vt:[],
    log(msg,type=''){if(type===''&&/^[^「」]{1,12}「/.test(msg))type='call';ctx.events.push({t:sim.t,type,msg});
      const d=el(`<div class="lr t-${type||'s'}" data-k="${type}"><span class="tm">${mmss(sim.t)}</span><span class="tg">${LTAG[type]??'記録'}</span><span class="tx">${esc(msg)}</span></div>`);
      logEl.prepend(d);while(logEl.children.length>300)logEl.lastChild.remove();
      if(type==='call'){toastCall(msg)}
      if(type==='bad'||type==='info'||type==='call')mk.notify('log')},
    call(msg){ctx.log(msg,'call')},
    mark(id){if(ctx.marks.has(id))return;ctx.marks.add(id);ctx.markT[id]=sim.t;renderObj();mk.notify('task');const st=sc.steps.find(x=>x[0]===id);if(st)ctx.log('達成：'+st[1],'ok')},
    deduct(key,pts,msg){if(ctx.deds.some(d=>d.key===key))return;ctx.deds.push({key,pts,msg});ctx.log(msg,'bad');window.Dojo.snd?window.Dojo.snd.warn():beep(330,.25,.05)},
    finish(ok,reason=''){if(ctx.done)return;ctx.done=true;setTimeout(()=>{sim.stop();result(ok,reason)},400)},
    act(l,f){addAct(l,f)},
    // 搬送中などで患者・機器を操作できないとき：文言だけ出す（null で解除）
    transit(txt){const dv=$('.play-dev',node);let ov=$('.tr-ov',dv);node.classList.toggle('transit',!!txt);
      if(!txt){ov&&ov.remove();return}if(!ov){ov=el('<div class="tr-ov" role="status"></div>');dv.prepend(ov)}ov.textContent=txt}
  };
  window.__ctx=ctx;
  setTimeout(()=>window.Dojo.instHook&&window.Dojo.instHook(ctx,node),0);
  const toastCall=msg=>{let t=$('.callt',node);if(!t){t=el('<div class="callt" role="status"></div>');node.appendChild(t)}t.textContent=msg;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('on'),6000);window.Dojo.snd?window.Dojo.snd.chime():beep(660,.08,.03)};
  const renderObj=()=>{objEl.innerHTML=sc.steps.map(([id,l])=>{const ok=ctx.marks.has(id);return ok?`<span class="obj ok">✓ ${esc(l)}</span>`:hideObj?`<span class="obj hid">？？？</span>`:`<span class="obj">${esc(l)}</span>`}).join('')};
  const actsBox=$('.pacts',node);
  function addAct(l,f){$('.acts-c',node).hidden=false;actVis();const b=el(`<button class="btn" type="button">${esc(l)}</button>`);b.addEventListener('click',()=>{if(!started){toast('「開始する」を押してから操作します');return}f(ctx)});actsBox.appendChild(b)}
  (sc.acts||[]).forEach(a=>addAct(a.l,a.f));
  const monOpt=Object.assign({},sc.monitor||{},{sim});if(monOpt.abp==null&&sc.patient&&sc.patient.baseMap<65)monOpt.abp=true;
  const mon=monitor(patient,monOpt);if(!sc.noMonitor)$('.mon-slot',node).appendChild(mon.node);ctx.monitor=sc.noMonitor?null:mon;
  const built=sc.build(ctx);const devEl=$('.play-dev',node);built.nodes.forEach(x=>{x.classList.add('devn');devEl.appendChild(x)});(built.side||[]).forEach(x=>$('.side-x',node).appendChild(x));
  actVis();const chips=devChips(devEl,built.nodes);
  let vtAcc=10;
  sim.on(dt=>{built.tick(dt);patient.tick(dt);vtAcc+=dt;if(vtAcc>=10&&started){vtAcc=0;const pp=patient,o=pp.ov,n=x=>{const v=parseFloat(String(x).replace(/[()]/g,''));return isFinite(v)?v:null};
      ctx.vt.push({t:sim.t,map:o&&o.arrest?null:(pp.ovM??pp.map),sp:o?n(o.spo2):pp.spo2,hr:o?n(o.hr):pp.hr});if(ctx.vt.length>2000)ctx.vt.shift()}if(!ctx.done){(sc.ev||[]).forEach((e,i)=>{if(fired[i])return;let go=false;try{go=e.c?!!e.c(ctx):sim.t>=e.t}catch(x){}if(go){fired[i]=1;e.f&&e.f(ctx);e.msg&&ctx.log(e.msg)}});ctx._dm=Infinity;sc.check(ctx,dt);ctx.dueRem=ctx._dm;if(!sc.exam&&sc.timeout&&sim.t>=sc.timeout)ctx.finish(false,sc.timeoutMsg||'時間切れです。')}});
  sim.onRender((t,rdt)=>{
    window.Dojo.snd&&window.Dojo.snd.setHold(!started||sim.paused||ctx.done);
    if(started&&!sim.paused&&!ctx.done){ctx.rt+=Math.min(.5,rdt||0)*(window.__rtx||1);if(sc.limit&&ctx.rt>=sc.limit)ctx.finish(true,'試験の時間が終わりました。ここまでの対応で評価します。')}
    built.update&&built.update(rdt);mon.update(rdt);mk0.update(rdt);chips&&chips.update(rdt);
    tEl.textContent=mmss(t)+(!sc.exam&&sc.timeout&&sc.timeout<36000?` / ${mmss(sc.timeout)}`:'');
    if(limEl){const rem=Math.max(0,sc.limit-ctx.rt),dr=ctx.dueRem;const scn=started&&isFinite(dr)&&dr>0;
      limEl.innerHTML=`<span>残り <b>${mmss(rem)}</b></span>${scn?`<span class="c-due ${dr<30?'hot':''}">この場面 <b>${mmss(dr)}</b></span>`:''}`;limEl.classList.toggle('hot',rem<120)}});
  renderObj();mon.update(1);built.update&&built.update(0);sim.start();
  $('.spd',node).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;sim.speed=+b.dataset.s;$$('.spd button',node).forEach(x=>x.setAttribute('aria-pressed',x===b))});
  const pb=$('.b-pause',node);pb.addEventListener('click',()=>{
    if(!started){started=true;sim.paused=false;node.classList.add('started');pb.textContent='一時停止';pb.classList.remove('pri');ctx.log(String(sc.lead||'').replace(/<[^>]+>/g,'').trim().slice(0,200),'info');(sc.ev0||[]).forEach(m=>ctx.call(m));
      if(UI.phone)mk0.set('dev');return}
    sim.paused=!sim.paused;pb.textContent=sim.paused?'再開':'一時停止';node.classList.toggle('paused',sim.paused)});
  $('.b-start2',node).addEventListener('click',()=>{if(!started)pb.click()});
  // スマホ：速さ・音・終了は「⋯」の中
  const bar=$('.play-bar',node),bm=$('.b-more',node);
  bm.addEventListener('click',e=>{e.stopPropagation();const o=!bar.classList.contains('open');bar.classList.toggle('open',o);bm.setAttribute('aria-expanded',o)});
  node.addEventListener('click',e=>{if(bar.classList.contains('open')&&!e.target.closest('.c-more,.b-more')){bar.classList.remove('open');bm.setAttribute('aria-expanded',false)}});
  const sndB=$('.b-snd',node),sndP=()=>{sndB.textContent=soundOn?'音：オン':'音：オフ'};sndP();
  sndB.addEventListener('click',()=>{setSound(!soundOn);sndP()});
  // PC：スペースキーで開始・一時停止
  const kd=e=>{if(!UI.pc||e.code!=='Space'||e.target.closest('input,select,textarea,button,[contenteditable],.hit')||document.querySelector('.ov'))return;e.preventDefault();pb.click()};
  document.addEventListener('keydown',kd);
  const ob=$('.b-obj',node);ob&&ob.addEventListener('click',()=>{hideObj=!hideObj;ob.textContent=hideObj?'課題を表示':'課題を隠す';renderObj()});
  const hb=$('.b-hint',node);hb&&hb.addEventListener('click',()=>{const n=tips.length,i=tipI%n;hx.textContent=`ヒント ${i+1}/${n}：${tips[i]}`;ctx.log(tips[i],'hint');tipI++;hb.textContent=i+1<n?'次のヒント':'最初のヒントに戻る'});
  $('.lf',node).addEventListener('click',e=>{const b=e.target.closest('[data-lf]');if(!b)return;$$('.lf button',node).forEach(x=>x.classList.toggle('on',x===b));logEl.dataset.f=b.dataset.lf;
    $$('.lr',logEl).forEach(r=>{r.hidden=b.dataset.lf!=='all'&&!LFOK[b.dataset.lf].includes(r.dataset.k)})});
  new MutationObserver(()=>{const f=logEl.dataset.f;if(f==='all')return;const r=logEl.firstElementChild;if(r&&!r.hidden&&!LFOK[f].includes(r.dataset.k))r.hidden=true}).observe(logEl,{childList:true});
  $('.b-fin',node).addEventListener('click',async()=>{if(ctx.done)return;const was=sim.paused;sim.paused=true;
    const v=await modal({title:'終了して評価しますか？',html:'<p>ここまでの達成状況で採点します。</p>',actions:[{label:'続ける',value:0},{label:'終了して評価',value:1,primary:true}]});
    if(v){ctx.finish(true,'途中で終了しました。')}else sim.paused=was});
  $('.b-back',node).addEventListener('click',()=>{sim.stop();onExit()});
  if(sc.exam)setTimeout(async()=>{const v=await modal({title:sc.title,html:`<h3 class="pth">患者と背景</h3>${sc.lead}`,dismiss:false,actions:[{label:'一覧へ戻る',value:0},{label:'開始する',value:1,primary:true}]});if(v)pb.click();else{sim.stop();onExit()}},0);
  const W=s=>s[2]||1,tot=sc.steps.reduce((a,s)=>a+W(s),0);
  /* 減点の合計。sc.dedStep（減点キー → 課題 id。キーの先頭一致）でつながる減点は、その課題が未達成なら
     「課題の配点」と「減点」の重いほうだけを引く（同じミスで二重に減らさない） */
  const dedStepOf=k=>{const m=sc.dedStep;if(!m)return null;if(m[k])return m[k];for(const p in m)if(k.startsWith(p))return m[p];return null};
  function lostPts(){
    let lost=0;const grp={};ctx.overlap=0;
    for(const d of ctx.deds){const sid=dedStepOf(d.key);if(sid&&!ctx.marks.has(sid)&&sc.steps.some(x=>x[0]===sid))grp[sid]=(grp[sid]||0)+d.pts;else lost+=d.pts}
    for(const sid in grp){const st=sc.steps.find(x=>x[0]===sid),sp=100*W(st)/tot,extra=Math.max(0,grp[sid]-sp);lost+=extra;ctx.overlap+=grp[sid]-extra}
    ctx.overlap=Math.round(ctx.overlap);return Math.round(lost);
  }
  const ovNote=()=>ctx.overlap>0?`<li class="note">＋${ctx.overlap}　未達成の課題と同じミスの分は、重いほうだけ引きます</li>`:'';
  async function result(ok,reason){
    const lost=lostPts();
    if(sc.exam)return examResult(ok,reason,lost);
    const got=sc.steps.filter(s=>ctx.marks.has(s[0])).reduce((a,s)=>a+W(s),0);
    let score=Math.round(100*got/tot)-lost;if(!ok)score=Math.min(score,20);score=clamp(score,0,100);
    const best=store.get('best:'+sc.id,null);if(best==null||score>best)store.set('best:'+sc.id,score);
    window.Dojo.saveAttempt&&window.Dojo.saveAttempt(sc,ctx,score,score>=60);
    const html=`<p class="note">${esc(sc.title)}　経過 ${mmss(sim.t)}</p><p class="score ${ok?'res-ok':'res-ng'}">${score}<small style="font-size:20px"> 点</small></p>
      ${reason?`<p>${esc(reason)}</p>`:''}
      <h3 style="margin-top:14px">課題</h3><ul class="rl">${sc.steps.map(([id,l])=>`<li class="${ctx.marks.has(id)?'ok':'ng'}">${ctx.marks.has(id)?'✓':'✗'} ${esc(l)}</li>`).join('')}</ul>
      ${ctx.deds.length?`<h3>減点</h3><ul class="rl">${ctx.deds.map(d=>`<li class="ng">−${d.pts}　${esc(d.msg)}</li>`).join('')}${ovNote()}</ul>`:''}
      <h3>学びのポイント</h3>${sc.debrief}`;
    let v=await modal({title:ok?'シナリオ終了':'シナリオ終了（患者の状態が保てませんでした）',html,dismiss:false,actions:[{label:'記録を見る',value:'log'},{label:'振り返り',value:'review'},{label:'一覧へ',value:'back'},{label:'もう一度',value:'retry',primary:true}]});
    if(v==='review')v=await window.Dojo.showReview(sc,ctx,score);
    if(v==='log'){$('.b-fin',node).disabled=true;pb.disabled=true;const bb=$('.b-back',node);bb.textContent='← 一覧へ';mk.set('log');return}
    v==='retry'?onRetry():onExit();
  }
  async function examResult(ok,reason,lost){
    const W=s=>s[2]||1,tot=sc.steps.reduce((a,s)=>a+W(s),0),got=sc.steps.filter(s=>ctx.marks.has(s[0])).reduce((a,s)=>a+W(s),0);
    let score=Math.round(100*got/tot)-lost;if(!ok)score=Math.min(score,50);score=Math.max(0,score);
    const pass=score>=60,date=new Date().toISOString().slice(0,10);
    const prev=store.get('dan:'+sc.id,null);
    if(!prev||score>prev.score)store.set('dan:'+sc.id,{score,pass:pass||(prev&&prev.pass)||false,date:pass?date:(prev&&prev.date)||date});
    else if(pass&&!prev.pass)store.set('dan:'+sc.id,{...prev,pass:true,date});
    window.Dojo.saveAttempt&&window.Dojo.saveAttempt(sc,ctx,score,pass);
    const html=`<div class="exr"><p class="score ${pass?'res-ok':'res-ng'}">${score}<small style="font-size:20px"> 点</small></p><span class="stamp ${pass?'ok':'ng'}">${pass?'合格':'不合格'}</span></div>
      <p class="note">合格は60点以上。課題の達成（配点つき）から減点を引いて採点します${ok?'':'。患者の状態が保てなかった場合は50点が上限です'}。</p>
      ${reason?`<p>${esc(reason)}</p>`:''}
      <h3 style="margin-top:14px">課題</h3><ul>${sc.steps.map(s=>`<li>${ctx.marks.has(s[0])?'✓':'✗'} ${esc(s[1])}<span class="note">（${W(s)*Math.round(100/tot)}点）</span></li>`).join('')}</ul>
      ${ctx.deds.length?`<h3>減点</h3><ul>${ctx.deds.map(d=>`<li>−${d.pts}　${esc(d.msg)}</li>`).join('')}${ovNote()}</ul>`:''}
      <h3>講評</h3>${sc.debrief}`;
    const acts=[{label:'段位一覧へ',value:'back'},{label:'振り返り',value:'review'},{label:'もう一度受験',value:'retry',primary:!pass}];
    if(pass&&window.Dojo.certificate)acts.push({label:'認定証を見る',value:'cert',primary:true});
    let v=await modal({title:sc.title+(pass?'　合格':'　不合格'),html,dismiss:false,actions:acts});
    if(v==='review')v=await window.Dojo.showReview(sc,ctx,score);
    if(v==='cert'){await window.Dojo.certificate(sc,score,date);onExit()}else v==='retry'?onRetry():onExit();
  }
  return{leave(){sim.stop();document.removeEventListener('keydown',kd);window.dispatchEvent(new Event('dojo:leave'))}};
}
/* スマホ・タブレット：機器が2つ以上あるときは、上の切り替えで1台ずつ表示（アラーム中の機器には赤い点） */
function devChips(devEl,nodes){
  if(nodes.length<2)return null;
  const name=x=>{const t=x.querySelector('.dev-cap b,.dev-head b,h3,b,.cs-tabs');return (t&&t.textContent.trim().slice(0,14))||'機器'};
  const bar=el(`<nav class="dchips" aria-label="機器の切り替え">${nodes.map((x,i)=>`<button type="button" data-i="${i}">${esc(name(x))}<i></i></button>`).join('')}</nav>`);
  devEl.prepend(bar);devEl.dataset.one='';
  const set=i=>{nodes.forEach((x,j)=>x.classList.toggle('cur',j===i));$$('button',bar).forEach((b,j)=>b.setAttribute('aria-current',j===i))};
  bar.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)set(+b.dataset.i)});set(0);
  let acc=1;const ALQ='.lamp.al,.warnbar.show,.lcd.al,.al-on';
  return{set,update(rdt){acc+=rdt||0;if(acc<.5)return;acc=0;$$('button',bar).forEach((b,j)=>{const a=!!nodes[j].querySelector(ALQ);b.classList.toggle('al',a)})}};
}

/* ---------- ルーター・モジュール登録 ---------- */
const mods={};let current=null;
function register(m){mods[m.id]=m}
const DEVICES=[
  {id:'pump',name:'輸液ポンプ・シリンジポンプ',desc:'流量と予定量、γ計算、閉塞アラーム、シリンジ交換、サイフォニング',status:'ready',ic:'pump'},
  {id:'oxygen',name:'酸素投与デバイス',desc:'鼻カニュラから HFNC まで。流量と FiO₂、デバイスの選び方、CO₂ ナルコーシス、酸素ボンベ',status:'ready',ic:'o2'},
  {id:'drain',name:'胸腔ドレーン',desc:'3連ボトルのしくみ、呼吸性移動とエアリーク、吸引圧、クランプの判断、血胸の排液',status:'ready',ic:'drain'},
  {id:'vent',name:'人工呼吸器',desc:'モードと設定、グラフィック、アラーム対応。講義16章・シナリオ25本',status:'ready',ic:'vent'},
  {id:'aline',name:'動脈ライン（Aライン）',desc:'加圧バッグ、ゼロ点と高さ、矩形波テスト、なまり、採血、抜去と出血',status:'ready',ic:'aline'},
  {id:'defib',name:'蘇生モニター（除細動器）',desc:'ACLS・PALS のリズム判読、除細動、ペーシング。指導者が別の端末から操作するモードもあります',status:'ready',ic:'defib'}
];
const ICONS={
  pump:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="4" y="14" width="48" height="28" rx="6" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><rect x="9" y="19" width="22" height="12" rx="2" fill="#16221b"/><text x="11" y="29" font-size="9" fill="#bdf0c9" font-family="Share Tech Mono">6.0</text><circle cx="40" cy="25" r="4" fill="#2a9a58"/><rect x="9" y="34" width="38" height="5" rx="2" fill="#bcd6f2" stroke="currentColor"/></svg>`,
  o2:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="20" y="6" width="16" height="34" rx="6" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><circle cx="28" cy="22" r="4" fill="#2a9a58"/><path d="M28 40v6c0 4 12 4 16 0" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 50h28" stroke="currentColor" stroke-width="2"/></svg>`,
  drain:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="6" y="12" width="44" height="36" rx="5" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><path d="M19 12v36M33 12v36" stroke="currentColor" stroke-width="1.5"/><rect x="8" y="34" width="10" height="12" fill="#e9a3a3"/><rect x="21" y="38" width="10" height="8" fill="#bcd6f2"/><path d="M6 6c6 0 8 6 8 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
  vent:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="6" y="8" width="44" height="32" rx="5" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><rect x="11" y="13" width="34" height="18" rx="2" fill="#16221b"/><path d="M13 27l4-10 4 10 4-10 4 10 4-10 4 10" fill="none" stroke="#ffd27a" stroke-width="1.6"/><path d="M20 40v8M36 40v8" stroke="currentColor" stroke-width="2"/></svg>`,
  aline:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="8" y="6" width="16" height="24" rx="6" fill="#dfe9f2" stroke="currentColor" stroke-width="2"/><path d="M16 30v8h14" fill="none" stroke="#9fc3e3" stroke-width="3"/><rect x="28" y="33" width="14" height="10" rx="3" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><path d="M8 50c5 0 5-8 10-8s4 8 9 8 5-10 10-10 4 10 10 10" fill="none" stroke="#e4572e" stroke-width="2.4"/></svg>`,
  suc:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="#fff" stroke="currentColor" stroke-width="2"/><path d="M20 20l7-6" stroke="#e4572e" stroke-width="2.5"/><rect x="36" y="18" width="14" height="28" rx="4" fill="#eef4f8" stroke="currentColor" stroke-width="2"/><rect x="38" y="34" width="10" height="10" rx="2" fill="#e8e2b8"/><path d="M33 20h3M20 33v13" stroke="currentColor" stroke-width="2"/></svg>`,
  defib:`<svg class="ic" viewBox="0 0 56 56" aria-hidden="true"><rect x="5" y="10" width="46" height="36" rx="6" fill="var(--dev)" stroke="currentColor" stroke-width="2"/><rect x="10" y="15" width="26" height="18" rx="2" fill="#16221b"/><path d="M12 25h5l2-6 3 11 2-5h10" fill="none" stroke="#52e38a" stroke-width="1.6"/><circle cx="43" cy="21" r="4" fill="#e4572e"/><circle cx="43" cy="34" r="3" fill="#f0d9a8"/></svg>`
};
function hub(app){
  const prog=id=>mods[id]&&mods[id].progress?mods[id].progress():'';
  app.appendChild(el(`<div><section class="band">
    <div class="hero"><div><a class="koubou-back" href="https://kiox999.github.io/">← カシオレ工房のトップへ</a><h1>研修医のための<br>医療機器道場</h1>
      <p>病棟や救急で毎日のように使うのに、教わる機会の少ない機器を、講義・シナリオ・フリー操作で練習します。仕上げは段位認定です。</p><p class="hub-join"><button class="btn b-join" type="button">指導者とつなぐ</button><span class="note">研修で指導者から部屋コードを聞いたら、ここに入れます</span></p></div>
      ${rack()}</div>
    ${window.Dojo.hubStart?window.Dojo.hubStart():''}
    <div class="grid">${DEVICES.map(d=>{
      const pill=d.status==='ready'?'':d.status==='soon'?`<span class="pill">準備中</span>`:`<span class="pill warn">既存版あり・統合予定</span>`;
      const inner=`${ICONS[d.ic]}<h3>${esc(d.name)}</h3><p>${esc(d.desc)}</p><div class="foot">${pill}<span class="note">${esc(d.status==='ready'?prog(d.id):'')}</span></div>`;
      if(d.status==='ready')return `<a class="dcard" href="#${d.id}">${inner}</a>`;
      if(d.status==='legacy')return `<a class="dcard" href="${d.url}" target="_blank" rel="noopener">${inner}</a>`;
      return `<div class="dcard off">${inner}</div>`;
    }).join('')}</div>
    ${window.Dojo.hubDan?window.Dojo.hubDan():''}
    <div class="hub-x"><a class="btn" href="#review">復習</a><a class="btn" href="#inst">指導者モード</a><a class="btn" href="#inst-scores">研修医の成績</a><a class="btn" href="#about">このアプリについて</a></div>
    <p class="note" style="margin-top:24px">教育用のシミュレータです。操作は一般的な機種を簡略化したもので、数値は目安です。実際の診療では、機種の取扱説明書・薬の添付文書・施設の手順を優先してください。<a href="#about">くわしく</a></p>
  </section></div>`));
}
function rack(){
  return `<svg class="rack" viewBox="0 0 440 300" role="img" aria-label="点滴棒に並んだ輸液ポンプとシリンジポンプ">
    <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--devk)"/><stop offset="1" stop-color="var(--dev)"/></linearGradient></defs>
    <rect x="214" y="8" width="8" height="286" rx="4" fill="var(--dev2)"/>
    <path d="M150 20h136" stroke="var(--dev2)" stroke-width="6" stroke-linecap="round"/>
    <path d="M168 24c0 10 0 10 4 12h28c4-2 4-2 4-12" fill="none" stroke="var(--mut)" stroke-width="2"/>
    <rect x="166" y="34" width="40" height="58" rx="10" fill="#dff0fb" stroke="var(--mut)" stroke-width="2"/><rect x="170" y="56" width="32" height="32" rx="7" fill="#bcdcf3"/>
    <text x="186" y="50" font-size="9" text-anchor="middle" fill="#2b4b66">500mL</text>
    <path d="M186 92v24" stroke="var(--mut)" stroke-width="3"/>
    <g><rect x="120" y="114" width="196" height="76" rx="14" fill="url(#hg)" stroke="var(--dev2)" stroke-width="2"/>
      <rect x="134" y="126" width="96" height="40" rx="6" fill="#16221b"/><text x="142" y="154" font-size="24" fill="#bdf0c9" font-family="Share Tech Mono">100</text><text x="196" y="154" font-size="9" fill="#bdf0c9">mL/h</text>
      <circle cx="254" cy="138" r="9" fill="#2a9a58"/><circle cx="284" cy="138" r="9" fill="#f0d9a8"/><rect x="246" y="158" width="48" height="16" rx="5" fill="var(--devk)" stroke="var(--dev2)"/>
      <text x="134" y="182" font-size="10" fill="var(--mut)">輸液ポンプ</text></g>
    <g><rect x="96" y="206" width="244" height="70" rx="14" fill="url(#hg)" stroke="var(--dev2)" stroke-width="2"/>
      <rect x="110" y="216" width="80" height="30" rx="5" fill="#16221b"/><text x="118" y="238" font-size="19" fill="#bdf0c9" font-family="Share Tech Mono">6.0</text><text x="156" y="238" font-size="8" fill="#bdf0c9">mL/h</text>
      <rect x="110" y="252" width="160" height="14" rx="5" fill="#eef6fd" stroke="var(--mut)"/><rect x="112" y="254" width="96" height="10" rx="3" fill="#bcd6f2"/><rect x="208" y="252" width="4" height="14" fill="var(--mut)"/><rect x="212" y="257" width="50" height="4" fill="var(--mut)"/><rect x="262" y="248" width="12" height="22" rx="2" fill="var(--dev2)"/>
      <circle cx="306" cy="228" r="9" fill="#2a9a58"/><circle cx="306" cy="254" r="9" fill="#f0d9a8"/>
      <text x="200" y="232" font-size="10" fill="var(--mut)">シリンジポンプ</text></g>
    <path d="M104 259c-30 0-40 10-60 10" fill="none" stroke="#9bb8d3" stroke-width="3"/>
    <path d="M186 190c0 30-80 10-110 50" fill="none" stroke="#9bb8d3" stroke-width="3"/>
    <circle cx="40" cy="262" r="11" fill="var(--panel)" stroke="var(--mut)" stroke-width="2"/><path d="M33 262h14M40 255v14" stroke="var(--alarm)" stroke-width="2.5"/>
  </svg>`;
}
function route(){
  window.dispatchEvent(new Event('dojo:leave'));
  if(current&&current.leave)current.leave();current=null;
  $$('.ov').forEach(o=>o.remove());
  const h=(location.hash||'#home').slice(1);const id=h.split('-')[0];
  const app=$('#app');app.innerHTML='';window.scrollTo(0,0);
  const m=mods[id];store.set('seen:'+h,1);
  const hl=$('#homeLnk');if(hl)hl.hidden=!m;
  if(m){$('#crumb').textContent='／ '+m.name;current=m.enter(app,h.slice(id.length+1))||null}
  else{$('#crumb').textContent='';hub(app)}
}
function boot(){
  // 音のボタン：押すと、音のオン・オフと音量のつまみを出す（人工呼吸器・蘇生モニターの画面では音量だけ）
  const sb=$('#snd'),emb=()=>document.documentElement.hasAttribute('data-embed');
  const paint=()=>{const v=Math.round(volGet()*100);sb.innerHTML=emb()?`音量 ${v}%`:(soundOn?`<span class="lg">アラーム</span>音：${v}%`:'<span class="lg">アラーム</span>音：オフ');sb.setAttribute('aria-expanded',!!pop)};
  let pop=null;const close=()=>{if(pop){pop.remove();pop=null;paint()}};
  sb.addEventListener('click',e=>{e.stopPropagation();if(pop)return close();
    pop=el(`<div class="volpop" role="dialog" aria-label="音量">
      ${emb()?'':`<button class="btn vtg" type="button">${soundOn?'音を消す':'音を出す'}</button>`}
      <label class="vrow"><span>音量</span><input type="range" min="0" max="100" step="5" value="${Math.round(volGet()*100)}" aria-label="音量"><b>${Math.round(volGet()*100)}%</b></label>
      ${emb()?'<p class="vnote">機器の画面の「音」ボタンで、その機器の音のオン・オフを切り替えられます。</p>':''}</div>`);
    document.body.appendChild(pop);const r=sb.getBoundingClientRect();pop.style.top=(r.bottom+8)+'px';pop.style.right=Math.max(8,innerWidth-r.right)+'px';
    const rg=$('input',pop),lb=$('b',pop);let tT=0;
    rg.addEventListener('input',()=>{setVol(rg.value/100);lb.textContent=rg.value+'%';const n=Date.now();if(n-tT>180&&soundOn&&!emb()){tT=n;beep(880,.08,.08)}});
    const tg=$('.vtg',pop);tg&&tg.addEventListener('click',()=>{setSound(!soundOn);tg.textContent=soundOn?'音を消す':'音を出す'});
    pop.addEventListener('click',e=>e.stopPropagation());paint()});
  document.addEventListener('click',close);addEventListener('keydown',e=>{if(e.key==='Escape')close()});addEventListener('hashchange',close);
  window.addEventListener('dojo:sound',paint);addEventListener('hashchange',()=>setTimeout(paint,50));paint();
  window.addEventListener('hashchange',route);route();
  window.addEventListener('message',e=>{const d=e.data;if(d&&d.dojoNav==='home'&&e.source&&e.source!==window){if(location.hash==='#home')route();else location.hash='#home'}});
}

window.Dojo={audio:()=>actx,setVol,volGet,sndOn:()=>soundOn,tipsOf,UI,detectUI,setSound,mobileKit,sat,esc,$,$$,el,store,fmt,clamp,mmss,beep,toast,modal,keypad,Sim,Patient,monitor,runScenario,register,boot,K_NAD};
})();
