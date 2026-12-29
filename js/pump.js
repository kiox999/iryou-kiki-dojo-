/* 医療機器道場 — 輸液ポンプ・シリンジポンプ モジュール */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,toast}=D;

const SYR_OCC=1.0;   // 閉塞検知までにライン内にたまる量 (mL)
const INF_OCC=0.6;
const SLACK=0.5;     // 新しく装着したシリンジの機械的なたるみ (mL)
const NAD=(o={})=>Object.assign({drug:'ノルアドレナリン',label:'ノルアドレナリン 3mg/50mL',conc:60,size:50,vol:50,primed:false},o);
const SYR_PRESET={
  nad3:()=>NAD(),
  nad5:()=>NAD({label:'ノルアドレナリン 5mg/50mL',conc:100}),
  ns:()=>({drug:'生理食塩液',label:'生理食塩液 50mL',conc:0,size:50,vol:50,primed:false})
};

class Emitter{constructor(){this._h=[]}on(f){this._h.push(f);return this}emit(t,p){for(const f of this._h)f(t,p)}}

/* ================= シリンジポンプ ================= */
class SyringePump extends Emitter{
  constructor(o={}){
    super();
    Object.assign(this,{syringe:null,seated:false,rate:0,running:false,alarm:null,infused:0,stored:0,slack:0,
      connected:true,stopcock:true,height:0,idle:0,nearWarned:false,ff:false,siphonRate:0,patient:null,flowNow:0,ffOut:0},o);
  }
  get gamma(){const s=this.syringe,p=this.patient;return s&&p&&s.conc?this.rate*s.conc/p.weight/60:0}
  deliver(ml,kind){
    if(ml<=0)return;
    const s=this.syringe,p=this.patient;
    if(p&&s){s.conc?p.give(ml*s.conc*(s.pot??1)):p.giveFluid(ml)}
    if(kind)this.emit(kind,ml);
  }
  setAlarm(code,msg,stops){
    if(this.alarm&&this.alarm.code===code)return;
    this.alarm={code,msg,stops};if(stops){this.running=false;this.ff=false}
    this.emit('alarm',this.alarm);
  }
  move(dv){ // 押子を dv mL 進める。患者側へ出る量を返す
    const s=this.syringe;dv=Math.min(dv,s.vol);if(dv<=0)return 0;
    s.vol-=dv;this.infused+=dv;
    let out=dv;
    if(this.slack>0){const c=Math.min(this.slack,out);this.slack-=c;out-=c}
    if(out<=0)return 0;
    if(!this.connected){this.ffOut+=out;return 0}
    if(!this.stopcock){this.stored+=out;return 0}
    return out;
  }
  tick(dt){
    const s=this.syringe;this.flowNow=0;
    if(this.running){
      if(!s||!this.seated)this.setAlarm('seat','シリンジ・押子 外れ',true);
      else{
        const out=this.move(this.rate*dt/3600);
        if(out>0){this.deliver(out);this.flowNow=this.rate}
        if(this.stored>=SYR_OCC){this.setAlarm('occ','閉塞',true);this.emit('occlusion')}
        else if(s.vol<=1e-6){s.vol=0;this.setAlarm('empty','押子終端（シリンジが空）',true)}
        else if(!this.nearWarned&&this.rate>0&&s.vol/this.rate*60<=30){this.nearWarned=true;if(!this.alarm)this.setAlarm('near','残量少（あと約30分）',false)}
      }
      this.idle=0;
    }else if(s&&this.seated&&!this.alarm){this.idle+=dt;if(this.idle>120)this.setAlarm('idle','開始忘れ（操作待ち）',false)}
    this.siphonRate=0;
    if(s&&!this.seated&&this.height>0&&this.connected&&this.stopcock&&s.vol>0){
      const r=this.height*.4,dv=Math.min(s.vol,r*dt/3600);s.vol-=dv;this.deliver(dv,'siphon');this.siphonRate=r;this.flowNow=r;
    }
  }
  realTick(rdt){ // 早送りは実時間で動かす（シミュレーション速度に影響されない）
    if(!this.ff){this.ffT=0;return}
    if(!rdt)return;
    this.ffT=(this.ffT||0)+rdt;
    if(this.ffT>10){this.ff=false;this.ffT=0;toast('早送りは連続10秒で自動停止します');return}
    const s=this.syringe;if(!s||!this.seated||this.running){this.ff=false;return}
    if(s.vol<=0){this.ff=false;return}
    const out=this.move(.35*rdt);
    if(out>0)this.deliver(out,'ffbolus');
    if(this.stored>=SYR_OCC){this.setAlarm('occ','閉塞',true);this.emit('occlusion')}
    if(this.slack<=0&&!this.connected&&!s.primed&&this.ffOut>.05){s.primed=true;this.emit('primed')}
  }
  touch(){this.idle=0;if(this.alarm&&this.alarm.code==='idle')this.alarm=null}
  setRate(v){this.touch();const old=this.rate;this.rate=v;this.emit('rate',{old,v})}
  start(){
    this.touch();if(this.running)return;
    if(this.alarm&&this.alarm.stops){toast('先に「停止・消音」でアラームを止めてください');return}
    if(!this.syringe||!this.seated){this.setAlarm('seat','シリンジ・押子 外れ',true);return}
    if(!(this.rate>0)){toast('流量が設定されていません');return}
    if(this.syringe.vol<=0){toast('シリンジが空です');return}
    this.alarm=null;this.running=true;this.emit('start',this.rate);
  }
  stopKey(){
    this.touch();
    if(this.alarm){const a=this.alarm;this.alarm=null;this.emit('silence',a);return}
    if(this.running){this.running=false;this.emit('stop')}
  }
  setSyringe(s){
    if(this.running||this.syringe)return;
    this.syringe=s;this.seated=false;this.slack=0;this.nearWarned=false;this.infused=0;this.ffOut=0;this.stored=0;
    this.emit('load',s);
  }
  removeSyringe(){
    if(this.running){toast('送液中は外せません。先に停止してください');return null}
    const s=this.syringe;this.syringe=null;this.seated=false;this.stored=0;this.ff=false;
    if(this.alarm&&this.alarm.code!=='occ')this.alarm=null;
    this.emit('unload',s);return s;
  }
  toggleSeat(){
    this.touch();
    if(this.running){toast('送液中は操作できません');return}
    if(!this.syringe)return;
    this.seated=!this.seated;
    if(this.seated){this.slack=this.syringe.primed?0:SLACK;if(this.alarm&&this.alarm.code==='seat')this.alarm=null}
    this.emit('seat',this.seated);
  }
  toggleConnect(){this.connected=!this.connected;if(!this.connected)this.stored=0;this.emit('connect',this.connected)}
  toggleStopcock(){
    this.stopcock=!this.stopcock;let b=0;
    if(this.stopcock&&this.stored>0&&this.connected){b=this.stored;this.stored=0;this.deliver(b,'relbolus')}
    this.emit('stopcock',{open:this.stopcock,bolus:b});
  }
  release(){
    if(this.running){toast('ポンプを停止してから行います');return}
    if(this.stored<=0.02){toast('解放する内圧はありません');this.emit('release',0);return}
    const v=this.stored;this.stored=0;this.slack=Math.max(this.slack,.05);
    this.emit('release',v);toast('クラッチを外して押子を少し戻し、ライン内の圧を逃がしました');
  }
  setHeight(h){this.height=h;this.emit('height',h)}
  // 場面の切り替えで時間を飛ばすとき：積算量と残量をそろえて進める（患者への投与は定常とみなして足さない）
  elapse(sec){const s=this.syringe;if(!s||!this.running||!(this.rate>0)||sec<=0)return;const dv=Math.min(s.vol,this.rate*sec/3600);s.vol-=dv;this.infused+=dv}
  drainTo(v){const s=this.syringe;if(!s||s.vol<=v)return;this.infused+=s.vol-v;s.vol=v}
}

/* ================= 輸液ポンプ ================= */
class InfusionPump extends Emitter{
  constructor(o={}){
    super();
    Object.assign(this,{bag:{name:'輸液',vol:500,size:500},loaded:false,doorOpen:true,clampOpen:false,rate:0,vtbi:0,infused:0,
      running:false,alarm:null,stored:0,stopcock:true,freeflow:false,idle:0,patient:null,flowNow:0,
      primed:true,connected:true,chamber:.45,line:1,air:false,airT:0,waste:0,dripOut:false},o);
    /* primed:false で始めると、プライミング（滴下筒を満たす → クレンメで先端まで満たす → 接続）から練習する */
    this.primeMode=o.primed===false;
    if(this.primeMode){this.chamber=o.chamber!=null?o.chamber:0;this.line=0;this.connected=!!o.connected}
  }
  squeeze(){if(this.bag.vol<=0)return;this.chamber=Math.min(1,this.chamber+.3);this.bag.vol=Math.max(0,this.bag.vol-2);this.emit('squeeze',this.chamber);if(this.chamber>.8)this.emit('overfill')}
  toggleConnect(){this.connected=!this.connected;if(this.connected&&(this.line<1||this.air))this.emit('connectAir');this.emit('connect',this.connected)}
  deliver(ml,kind){if(ml<=0)return;this.patient&&this.patient.giveFluid(ml);if(kind)this.emit(kind,ml)}
  setAlarm(code,msg,stops){if(this.alarm&&this.alarm.code===code)return;this.alarm={code,msg,stops};if(stops)this.running=false;this.emit('alarm',this.alarm)}
  tick(dt){
    this.flowNow=0;this.dripOut=false;
    /* 重力でチューブを満たす（ポンプに入れる前、またはドアが開いているとき、クレンメ開） */
    const grav=this.clampOpen&&(!this.loaded||this.doorOpen)&&this.bag.vol>0;
    if(grav){
      if(this.chamber<.08&&this.line<1&&!this.air){this.air=true;this.emit('air')}
      if(this.line<1)this.line=Math.min(1,this.line+dt/6);
      else if(!this.connected){
        const dv=Math.min(this.bag.vol,600*dt/3600);this.bag.vol-=dv;this.waste+=dv;this.dripOut=true;
        if(this.air&&this.chamber>=.08){this.airT+=dt;if(this.airT>2){this.air=false;this.airT=0;this.emit('airout')}}
        if(!this.primed&&!this.air){this.primed=true;this.emit('primed')}
      }
    }
    this.freeflow=grav&&this.connected&&this.line>=1&&this.stopcock;
    if(this.freeflow){const dv=Math.min(this.bag.vol,900*dt/3600);this.bag.vol-=dv;this.deliver(dv,'freeflow');this.flowNow=900}
    if(this.running){
      if(this.doorOpen||!this.loaded)this.setAlarm('door','ドア開',true);
      else{
        const dv=Math.max(0,Math.min(this.rate*dt/3600,this.vtbi-this.infused,this.bag.vol));
        this.bag.vol-=dv;this.infused+=dv;
        if(this.line<1)this.line=Math.min(1,this.line+dv/15);
        if(!this.clampOpen||!this.stopcock)this.stored+=dv;
        else if(dv>0&&!this.connected){this.waste+=dv;this.dripOut=true}
        else if(dv>0){this.deliver(dv,'flow');this.flowNow=this.rate}
        if(this.stored>=INF_OCC){this.setAlarm('occ','閉塞（下流）',true);this.emit('occlusion')}
        else if(this.infused>=this.vtbi-1e-6){this.setAlarm('done','予定量 完了',true);this.emit('done')}
        else if(this.bag.vol<=1e-6){this.bag.vol=0;this.setAlarm('air','気泡（バッグが空）',true)}
      }
      this.idle=0;
    }else if(this.loaded&&!this.doorOpen&&!this.alarm){this.idle+=dt;if(this.idle>120)this.setAlarm('idle','開始忘れ（操作待ち）',false)}
  }
  touch(){this.idle=0;if(this.alarm&&this.alarm.code==='idle')this.alarm=null}
  setRate(v){this.touch();const old=this.rate;this.rate=v;this.emit('rate',{old,v})}
  setVtbi(v){this.touch();this.vtbi=v;this.emit('vtbi',v)}
  clearInfused(){this.touch();if(this.running){toast('送液中はクリアできません');return}this.infused=0;this.emit('clear')}
  start(){
    this.touch();if(this.running)return;
    if(this.alarm&&this.alarm.stops){toast('先に「停止・消音」でアラームを止めてください');return}
    if(!this.loaded){toast('輸液セットが装着されていません');return}
    if(this.doorOpen){this.setAlarm('door','ドア開',true);return}
    if(!(this.rate>0)||!(this.vtbi>0)){toast('流量と予定量を設定してください');return}
    if(this.infused>=this.vtbi){toast('積算量が予定量に達しています。「積算クリア」を確認してください');return}
    this.alarm=null;this.running=true;this.emit('start',{rate:this.rate,vtbi:this.vtbi});
  }
  stopKey(){this.touch();if(this.alarm){const a=this.alarm;this.alarm=null;this.emit('silence',a);return}if(this.running){this.running=false;this.emit('stop')}}
  toggleLoad(){if(!this.doorOpen){toast('ドアを開けてから操作します');return}this.loaded=!this.loaded;this.emit('load',this.loaded)}
  toggleDoor(){this.touch();this.doorOpen=!this.doorOpen;if(this.doorOpen&&this.running)this.setAlarm('door','ドア開',true);this.emit('door',this.doorOpen)}
  toggleClamp(){this.clampOpen=!this.clampOpen;if(this.clampOpen&&this.stored>0&&this.stopcock){const b=this.stored;this.stored=0;this.deliver(b)}this.emit('clamp',this.clampOpen)}
  toggleStopcock(){this.stopcock=!this.stopcock;if(this.stopcock&&this.stored>0&&this.clampOpen){const b=this.stored;this.stored=0;this.deliver(b)}this.emit('stopcock',this.stopcock)}
}

/* ================= 描画（実機風） ================= */
// 液晶のアラーム文字：背景の赤い帯を文字の幅に合わせる。入りきらなければ文字を詰めて、枠からはみ出さない
function fitAl(t,bg,txt,right,maxW){
  if(t.textContent!==txt){t.textContent=txt;t.removeAttribute('textLength');t.removeAttribute('lengthAdjust')}
  let w=0;try{w=t.getComputedTextLength()}catch(e){}
  if(!w&&txt)w=txt.length*12;
  if(w>maxW){t.setAttribute('textLength',maxW);t.setAttribute('lengthAdjust','spacingAndGlyphs');w=maxW}
  bg.setAttribute('x',right-w-8);bg.setAttribute('width',txt?w+12:0);
}
let UID=0;
function alarmSound(dev,st,rdt){
  // 止まるアラーム＝高、完了・残量少・開始忘れ＝中（js/sound.js）
  const a=dev.alarm,pr=!a?0:a.stops?3:2;
  if(!st.id)st.id='pump'+(++UID);
  if(D.snd)D.snd.alarm(st.id,pr,st.base||880);
  else if(a){st.t-=rdt;if(st.t<=0){st.t=1;D.beep(a.stops?980:680,.14,.045)}}else st.t=0;
}
// SVG 内の [data-act] を委譲で扱う。hold 系は押している間だけ on/off
function wireSvg(svg,acts,holds={}){
  const find=e=>e.target.closest&&e.target.closest('[data-act]');
  svg.addEventListener('click',e=>{const g=find(e);if(g&&acts[g.dataset.act]){D.snd&&g.querySelector('.cap')&&D.snd.key();acts[g.dataset.act]()}});
  svg.addEventListener('keydown',e=>{
    const g=find(e);if(!g||!(e.key==='Enter'||e.key===' '))return;e.preventDefault();
    if(holds[g.dataset.act]){if(!e.repeat&&holds[g.dataset.act].on()!==false)g.classList.add('on')}
    else if(acts[g.dataset.act])acts[g.dataset.act]();
  });
  svg.addEventListener('keyup',e=>{const g=find(e);if(g&&holds[g.dataset.act]&&(e.key==='Enter'||e.key===' ')){g.classList.remove('on');holds[g.dataset.act].off()}});
  svg.addEventListener('pointerdown',e=>{
    const g=find(e);if(!g)return;
    g.classList.add('on');const up=()=>{g.classList.remove('on');if(holds[g.dataset.act])holds[g.dataset.act].off();window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up)};
    window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    if(holds[g.dataset.act]){e.preventDefault();if(holds[g.dataset.act].on()===false)g.classList.remove('on')}
  });
  svg.addEventListener('contextmenu',e=>{if(find(e))e.preventDefault()});
  // 押しっぱなし系は、画面移動・ウィンドウ離脱・タブ切替で必ず解除する
  const releaseAll=()=>{for(const k in holds)holds[k].off();svg.querySelectorAll('.on').forEach(x=>x.classList.remove('on'))};
  window.addEventListener('blur',releaseAll);
  document.addEventListener('visibilitychange',releaseAll);
  window.addEventListener('dojo:leave',function h(){releaseAll();window.removeEventListener('blur',releaseAll);document.removeEventListener('visibilitychange',releaseAll);window.removeEventListener('dojo:leave',h)});
}
const btn=(act,label,inner)=>`<g class="hit" data-act="${act}" role="button" tabindex="0" aria-label="${esc(label)}">${inner}</g>`;
function key(act,label,x,y,w,h,kind,l1,l2=''){
  const f={w:'#ffffff,#dfe2dc',g:'#46b872,#23864b',y:'#f7df92,#dfb64a'}[kind].split(',');
  const id='k'+(++UID);
  return btn(act,label,`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${f[0]}"/><stop offset="1" stop-color="${f[1]}"/></linearGradient></defs>
    <rect x="${x}" y="${y+3}" width="${w}" height="${h}" rx="9" fill="#9da297"/>
    <rect class="cap" x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="url(#${id})" stroke="#a8ada4"/>
    <text x="${x+w/2}" y="${y+h/2+(l2?-2:5)}" text-anchor="middle" font-size="14" font-weight="700" fill="${kind==='g'?'#fff':'#2b2f2a'}">${l1}</text>
    ${l2?`<text x="${x+w/2}" y="${y+h/2+14}" text-anchor="middle" font-size="12" fill="${kind==='g'?'#e9fff0':'#4a5048'}">${l2}</text>`:''}`);
}
function lamp(cls,x,y,label){
  return `<circle class="${cls}" cx="${x}" cy="${y}" r="7" fill="#5e635c" stroke="#3c403b"/><text x="${x}" y="${y+22}" text-anchor="middle" font-size="12" fill="#5d625b">${label}</text>`;
}
function tubePath(d,{flow=0,red=false,fat=0}={}){
  const c=red?'#e4572e':'#9fc3e3';
  return `<g pointer-events="none"><path d="${d}" fill="none" stroke="#7f9fbd" stroke-width="${10+fat}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="${c}" stroke-width="${7+fat}" stroke-linecap="round" stroke-linejoin="round"/>
    ${flow>0?`<path class="flowing ${flow>100?'fast':''}" d="${d}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="2"/>`:''}</g>`;
}
/* 薬液が先端まで来ているかを見せるチューブ（frac：満たされた割合 0〜1） */
function fillTube(d,frac,{flow=0,red=false,fat=0}={}){
  const c=red?'#e4572e':'#5fa3dc';frac=Math.max(0,Math.min(1,frac));
  return `<g pointer-events="none"><path d="${d}" fill="none" stroke="#7f9fbd" stroke-width="${10+fat}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="#f6f8fa" stroke-width="${7+fat}" stroke-linecap="round" stroke-linejoin="round"/>
    ${frac<1?`<path d="${d}" pathLength="1" fill="none" stroke="#c3cdd6" stroke-width="2" stroke-dasharray="0 ${frac} ${1-frac} 2"/>`:''}
    ${frac>0?`<path d="${d}" pathLength="1" fill="none" stroke="${c}" stroke-width="${7+fat}" stroke-linecap="butt" stroke-linejoin="round" stroke-dasharray="${frac} 2"/>`:''}
    ${frac>0&&frac<1?`<path d="${d}" pathLength="1" fill="none" stroke="#2f7fc4" stroke-width="${9+fat}" stroke-dasharray="0 ${Math.max(0,frac-.006)} .006 2"/>`:''}
    ${flow>0&&frac>=1?`<path class="flowing ${flow>100?'fast':''}" d="${d}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="2"/>`:''}</g>`;
}
function stopcockSvg(x,y,open){
  return btn('sc',open?'三方活栓を閉じる':'三方活栓を開ける',`<rect x="${x-34}" y="${y-30}" width="68" height="74" fill="transparent"/>
    <rect x="${x-20}" y="${y-8}" width="40" height="16" rx="5" fill="#f2f5f7" stroke="#8a949c" stroke-width="1.5"/>
    <rect x="${x-6}" y="${y-22}" width="12" height="16" rx="3" fill="#f2f5f7" stroke="#8a949c" stroke-width="1.5"/>
    <circle cx="${x}" cy="${y}" r="11" fill="${open?'#2a9a58':'#e4572e'}" stroke="#fff" stroke-width="2"/>
    <g transform="rotate(${open?0:90} ${x} ${y})"><rect x="${x-3}" y="${y-24}" width="6" height="24" rx="3" fill="#fff" stroke="#6b737a"/><path d="M${x-14} ${y}h28" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>
    <text x="${x}" y="${y+38}" text-anchor="middle" font-size="13" font-weight="700" fill="${open?'#1d7d46':'#c2401b'}">三方活栓 ${open?'開':'閉'}</text>`);
}
function patientSvg(x,y,name){
  return `<circle cx="${x}" cy="${y}" r="22" fill="#f4e4d6" stroke="#b99a80" stroke-width="2"/><path d="M${x-10} ${y}h20M${x} ${y-10}v20" stroke="#e4572e" stroke-width="3"/>
    <text x="${x}" y="${y+40}" text-anchor="middle" font-size="12" fill="#6b7068">${esc(name)}</text>`;
}

/* ---------- シリンジポンプ ---------- */
function renderSyringe(sp,opt={}){
  const u='s'+(++UID);
  const n=el(`<div class="dev syr">
    <div class="dev-cap"><b>シリンジポンプ</b><span>${esc(opt.label||'')}</span></div>
    <svg class="devsvg" viewBox="0 0 640 400" role="group" aria-label="シリンジポンプ">
    <defs>
      <linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#edf1f4"/><stop offset="1" stop-color="#b8c4ce"/></linearGradient>
      <linearGradient id="${u}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#728493"/><stop offset=".25" stop-color="#bfccd4"/><stop offset="1" stop-color="#eff4f6"/></linearGradient>
      <linearGradient id="${u}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset=".45" stop-color="#ffffff" stop-opacity=".25"/><stop offset="1" stop-color="#e2e7eb" stop-opacity=".55"/></linearGradient>
      <linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe5f7"/><stop offset="1" stop-color="#8fbde6"/></linearGradient>
      <linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#657785"/><stop offset="1" stop-color="#243846"/></linearGradient>
      <linearGradient id="${u}rail" x2="0" y2="1"><stop stop-color="#405363"/><stop offset=".3" stop-color="#e8f2f9"/><stop offset=".6" stop-color="#82929e"/><stop offset="1" stop-color="#3a5160"/></linearGradient>
    </defs>
    <rect x="37" y="29" width="580" height="266" rx="24" fill="#283949" opacity=".18"/>
    <rect x="30" y="22" width="592" height="270" rx="26" fill="#657884"/>
    <rect x="30" y="18" width="592" height="268" rx="26" fill="url(#${u}b)" stroke="#b7bbb2"/>
    <rect x="46" y="32" width="562" height="122" rx="14" fill="url(#${u}t)" stroke="#b3b7ae"/>
    <rect x="330" y="134" width="270" height="9" rx="4.5" fill="url(#${u}rail)"/>
    <rect x="318" y="42" width="22" height="104" rx="4" fill="#586c7e"/>
    <path d="M51 158H602" stroke="#75a2b5" stroke-width="2"/>
    <path d="M336 48H594M336 51H594" stroke="#ffffff" opacity=".55"/>
    <rect x="315" y="43" width="14" height="102" rx="3" fill="#304350"/>
    <g class="sy-dyn"></g>
    <rect x="46" y="166" width="562" height="110" rx="14" fill="#d4e3ea" stroke="#8aa4b3"/>
    <rect x="56" y="176" width="292" height="90" rx="9" fill="#0b2028" stroke="#0b120e" stroke-width="2"/>
    <path d="M64 205H340M64 244H340" stroke="#456570" stroke-width=".8"/>
    <path d="M365 171H595" stroke="#fff" stroke-width="2"/>
    <g font-family="'Share Tech Mono',monospace" fill="#bdf0c9">
      <text class="t-st" x="68" y="196" font-size="14"></text>
      <rect class="t-albg" x="190" y="182" width="150" height="20" rx="3" fill="#e4572e" opacity="0"/>
      <text class="t-al" x="334" y="197" text-anchor="end" font-size="13"></text>
      <text x="68" y="238" font-size="13" font-family="'Zen Kaku Gothic New',sans-serif" opacity=".8">流量</text>
      <text class="t-rate" x="286" y="240" text-anchor="end" font-size="44"></text>
      <text x="292" y="240" font-size="13" opacity=".8">mL/h</text>
      <text class="t-sub" x="68" y="259" font-size="13"></text>
    </g>
    ${lamp('l-run',378,190,'動作')}${lamp('l-al',420,190,'警報')}${lamp('l-pw',462,190,'電源')}
    <rect x="496" y="182" width="26" height="13" rx="2" fill="none" stroke="#5d625b" stroke-width="1.5"/><rect x="522" y="186" width="3" height="5" fill="#5d625b"/><rect x="499" y="185" width="20" height="7" fill="#46b872"/>
    <text x="600" y="194" text-anchor="end" font-size="12" fill="#8a8f87">SP-50</text>
    ${key('rate','流量設定',362,220,56,46,'w','流量','設定')}
    ${key('ff','早送り（押している間）',424,220,56,46,'w','早送り','▶▶')}
    ${key('stop','停止・消音',486,220,56,46,'y','停止','消音')}
    ${key('start','開始',548,220,56,46,'g','開始')}
    <g class="sy-line"></g>
    </svg>
    <div class="ctl">
      <button class="chip c-syr" type="button"></button>
      <button class="chip c-seat" type="button"></button>
      <label class="chip">ポンプの高さ<select class="c-h"><option value="0">患者と同じ</option><option value="30">患者より30cm上</option><option value="60">患者より60cm上</option></select></label>
      <button class="chip c-con" type="button"></button><button class="chip c-sc" type="button"></button>
      <button class="chip c-rel" type="button">内圧を解放する</button></div>
    <p class="flowtxt"></p>
    <div class="warnbar w-si">サイフォニング発生中：押子が固定されないまま、ポンプが患者より高い位置にあります</div></div>`);
  let vis=sp.syringe&&sp.syringe.primed?1:0,lastSyr=sp.syringe;
  const q=s=>$(s,n),svg=q('svg');
  const acts={
    rate:async()=>{const v=await D.keypad('流量設定',sp.rate,{unit:'mL/h',decimals:1,max:300});if(v!=null)sp.setRate(v)},
    stop:()=>sp.stopKey(),start:()=>sp.start(),seat:()=>sp.toggleSeat(),sc:()=>sp.toggleStopcock(),con:()=>sp.toggleConnect()
  };
  wireSvg(svg,acts,{ff:{on:()=>{
    if(sp.running){toast('早送りは停止中に行います');return false}
    if(!sp.syringe||!sp.seated){toast('シリンジを装着し、押子を固定してください');return false}
    sp.ff=true;
  },off:()=>{sp.ff=false}}});
  q('.c-syr').addEventListener('click',()=>{
    if(sp.syringe){sp.removeSyringe();return}
    const s=opt.supply&&opt.supply();if(s)sp.setSyringe(s);else toast('準備されたシリンジがありません');
  });
  q('.c-seat').addEventListener('click',()=>sp.toggleSeat());
  q('.c-h').addEventListener('change',e=>sp.setHeight(+e.target.value));
  q('.c-con').addEventListener('click',()=>sp.toggleConnect());
  q('.c-sc').addEventListener('click',()=>sp.toggleStopcock());
  q('.c-rel').addEventListener('click',()=>sp.release());
  const snd={t:0,base:988};let sig1='',sig2='',blink=0;
  sp.on(t=>{if(!D.snd)return;if(t==='start')D.snd.start();if(t==='stop')D.snd.stop()});
  function syringeSvg(){
    const s=sp.syringe;
    if(!s)return `<text x="190" y="98" text-anchor="middle" font-size="15" fill="#6f746c">シリンジ未装着</text>
      <g transform="rotate(-28 160 64)"><rect x="140" y="40" width="58" height="16" rx="6" fill="#c9ccc4" stroke="#9da297"/></g><circle cx="146" cy="62" r="7" fill="#8e938b"/>
      <rect x="560" y="46" width="34" height="84" rx="7" fill="url(#${u}s)"/>`;
    const f=Math.max(0,s.vol)/s.size,hx=80+236*f,th=hx+244;
    let g='';
    // 先端・延長チューブ接続部
    g+=`<rect x="56" y="83" width="26" height="14" rx="3" fill="#eef3f7" stroke="#8a949c"/><rect x="48" y="85" width="10" height="10" rx="2" fill="#d6dde3" stroke="#8a949c"/>`;
    // 外筒
    // 外筒（空の部分は透明なガラス）→ 薬液（ガスケットより先端側だけ）→ 外筒の縁と光の筋
    g+=`<rect x="80" y="60" width="238" height="60" rx="5" fill="#f7f9fa"/>`;
    g+=`<rect x="81" y="62" width="${Math.max(0,hx-81)}" height="56" fill="url(#${u}f)"/>`;
    g+=`<rect x="80" y="60" width="238" height="60" rx="5" fill="url(#${u}g)" stroke="#8d99a3" stroke-width="1.5"/><path d="M86 66H312" stroke="#fff" stroke-width="2" opacity=".8"/>`;
    for(let v=1;v<50;v++)if(v%5)g+='<path d="M'+(80+236*v/50)+' 60v3.5" stroke="#385263" stroke-width=".8"/>';
    for(let v=0;v<=50;v+=5){const x=80+236*(v/50);g+=`<path d="M${x} 60v${v%10?6:11}" stroke="#4b5a66" stroke-width="1.2"/>${v%10||v===0?'':`<text x="${v===50?x-6:x}" y="81" text-anchor="middle" font-size="10" fill="#25394d" stroke="#fff" stroke-width="2.4" paint-order="stroke">${v}</text>`}`}
    // フランジ
    g+=`<rect x="318" y="46" width="9" height="88" rx="3" fill="#e8eef3" stroke="#8d99a3"/>`;
    // ガスケットと押子
    g+=`<rect x="${hx}" y="63" width="9" height="54" rx="2" fill="#2f3237"/><path d="M${hx+2} 70v40M${hx+6} 70v40" stroke="#4a4e55"/>`;
    g+=`<rect x="${hx+9}" y="84" width="${th-hx-9}" height="12" fill="#f1f4f6" stroke="#9aa5ae"/><path d="M${hx+9} 90H${th}" stroke="#c7d0d7" stroke-width="2"/>`;
    g+=`<rect x="${th}" y="54" width="9" height="72" rx="3" fill="#eef2f5" stroke="#8d99a3"/>`;
    // 薬剤名のラベル（外筒の表に貼ってあるので、ガスケットより手前に描く）
    g+=`<text x="91" y="110" font-size="12" font-weight="700" fill="#24415e" stroke="#f4f8fb" stroke-width="3" paint-order="stroke">${esc(s.drug)}</text>`;
    // クランプ（外筒押さえ）
    g+=`<path d="M151 57V45Q151 39 158 39H224Q232 39 232 46V58H219V51H163V58Z" fill="url(#${u}s)" stroke="#435565"/>
      <rect x="154" y="51" width="76" height="11" rx="4" fill="#d9e2e6" stroke="#627582"/>
      <path d="M172 54H215M172 58H215" stroke="#8e9faa" stroke-width="1.5"/>
      <circle cx="159" cy="56" r="7" fill="#f5fafb" stroke="#627582"/><path d="M156 56H162" stroke="#748b99" stroke-width="2"/>`;
    // スライダーと押子フック
    const seat=sp.seated,sx=seat?th+10:Math.min(th+44,568);
    g+=btn('seat',seat?'押子フックを外す':'押子をスライダーに固定する',
      `<rect x="${sx-4}" y="40" width="48" height="100" fill="#fff" fill-opacity="0"/>
       <rect x="${sx}" y="46" width="34" height="88" rx="7" fill="url(#${u}s)" stroke="#40454b"/>
       <rect x="${sx+8}" y="128" width="18" height="12" rx="2" fill="#40454b"/>
       ${seat?`<path d="M${sx+2} 52H${th-4}V60M${sx+2} 128H${th-4}V120" fill="none" stroke="#3b4046" stroke-width="5" stroke-linejoin="round"/>`
             :`<path d="M${sx+2} 52l-14 -8M${sx+2} 128l-14 8" stroke="#3b4046" stroke-width="5" stroke-linecap="round"/>`}
       <path d="M${sx+7} 82h20m-20 5h20m-20 5h20m-20 5h20m-20 5h20" stroke="#9eb0bc" stroke-width="2"/>
       <circle cx="${sx+17}" cy="66" r="6" fill="${seat?'#46d88f':'#ff7942'}" stroke="#172935" stroke-width="2"/>
       <circle cx="${sx+15}" cy="64" r="1.6" fill="#fff" opacity=".8"/>`);
    if(!seat)g+=`<text x="${Math.min(sx-8,470)}" y="29" stroke="#fff" stroke-width="3" paint-order="stroke" text-anchor="end" font-size="12" font-weight="700" fill="#c2401b">押子がスライダーに固定されていない</text>`;
    else if(!s.primed&&sp.slack>0)g+=`<text x="${Math.min(sx-8,470)}" y="29" stroke="#fff" stroke-width="3" paint-order="stroke" text-anchor="end" font-size="12" font-weight="700" fill="#9a5c00">押子のたるみ あと ${fmt(sp.slack,2)} mL（早送りで詰める）</text>`;
    return g;
  }
  function lineG(){
    const fl=sp.flowNow>0&&sp.connected,red=sp.siphonRate>0,fat=Math.min(5,sp.stored*6);
    let g='';
    const a='M50 90H22Q12 90 12 102V334Q12 346 24 346H'+(sp.connected?'252':'224');
    g+=fillTube(a,vis,{flow:fl?sp.flowNow:0,red,fat});
    if(!sp.connected)g+=`<rect x="218" y="338" width="14" height="16" rx="3" fill="#d6dde3" stroke="#8a949c"/>`;
    if(!sp.connected&&sp.ff&&vis>=1)g+=`<g pointer-events="none"><path d="M225 356q-8 12 0 18q8 -6 0 -18z" fill="#2f7fc4" stroke="#1d5f9c" stroke-width="1"><animateTransform attributeName="transform" type="translate" values="0 0;0 22" dur=".7s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;1;0" keyTimes="0;.7;1" dur=".7s" repeatCount="indefinite"/></path></g>`;
    if(sp.syringe){
      const st=vis>=1?['✓ プライミング済み','#1d7d46','#e3f4ea']:(vis>0||(sp.ff&&!sp.connected))?['プライミング中…','#9a5c00','#fff1d6']:['チューブが空（未プライミング）','#c2401b','#fde5dd'];
      g+=`<g pointer-events="none"><rect x="34" y="298" width="${st[0].length*13+24}" height="28" rx="14" fill="${st[2]}" stroke="${st[1]}" stroke-width="1.5"/><text x="46" y="317" font-size="13" font-weight="700" fill="${st[1]}">${st[0]}</text></g>`;
    }
    g+=btn('con',sp.connected?'延長チューブを外す':'延長チューブを接続する',`<rect x="236" y="322" width="44" height="48" fill="transparent"/>
      <rect x="${sp.connected?248:252}" y="337" width="22" height="18" rx="4" fill="#f2f5f7" stroke="#8a949c" stroke-width="1.5"/>
      <text x="262" y="378" text-anchor="middle" font-size="11" fill="#6b7068">${sp.connected?'接続中':'未接続'}</text>`);
    g+=tubePath('M270 346H392',{flow:fl?sp.flowNow:0,red});
    g+=stopcockSvg(410,346,sp.stopcock);
    g+=tubePath('M428 346H560',{flow:fl&&sp.stopcock?sp.flowNow:0,red});
    g+=patientSvg(588,346,opt.lineName||'中心静脈ライン');
    if(sp.stored>.05)g+=`<text x="300" y="322" font-size="12" font-weight="700" fill="#c2401b">ライン内圧 上昇</text>`;
    if(sp.height>0)g+=`<text x="120" y="390" text-anchor="middle" font-size="12" fill="#a8681a">ポンプは患者より ${sp.height} cm 上</text>`;
    return g;
  }
  function update(rdt){
    sp.realTick(rdt);alarmSound(sp,snd,rdt||0);blink=(blink+(rdt||0))%1;
    const s=sp.syringe,a=sp.alarm,on=blink<.5;
    if(s!==lastSyr){lastSyr=s;vis=s&&s.primed?1:0}
    const tgt=!s?0:(s.primed||(sp.slack<=0&&sp.infused>0))?1:sp.slack<=0?Math.min(1,sp.ffOut/.05):0;
    vis=tgt<vis?tgt:Math.min(tgt,vis+(rdt||0)*1.6);
    const s1=[!!s,s&&s.vol.toFixed(2),sp.seated,s&&s.drug,sp.seated&&s&&!s.primed?Math.round(sp.slack*20):0].join('|');
    if(s1!==sig1){sig1=s1;q('.sy-dyn').innerHTML=syringeSvg()}
    const s2=[sp.connected,sp.stopcock,sp.flowNow>0,sp.flowNow>100,sp.siphonRate>0,Math.round(sp.stored*20),sp.height,Math.round(vis*40),sp.ff,!!s].join('|');
    if(s2!==sig2){sig2=s2;q('.sy-line').innerHTML=lineG()}
    q('.l-run').setAttribute('fill',sp.running&&on?'#4dfa8a':sp.running?'#2f9c57':'#5e635c');
    q('.l-al').setAttribute('fill',a&&on?'#ff5a36':'#5e635c');
    q('.l-pw').setAttribute('fill','#46b872');
    q('.t-st').textContent=sp.running?(on?'▶▶ 送液中':'▶  送液中'):sp.ff?'▶▶ 早送り':'停止中';
    // 残量少は、残り時間を実際の残量と流量から出し続ける（実機と同じく減っていく）
    const am=a?(a.code==='near'&&s&&sp.rate>0?`残量少 あと${Math.max(0,Math.ceil(s.vol/sp.rate*60))}分`:a.msg):(s?s.label.replace('ノルアドレナリン','NAD'):'');
    fitAl(q('.t-al'),q('.t-albg'),am,334,178);
    q('.t-al').setAttribute('fill',a?'#fff':'#bdf0c9');q('.t-albg').setAttribute('opacity',a&&on?1:a?.5:0);
    q('.t-rate').textContent=fmt(sp.rate,1);
    q('.t-sub').textContent=`積算 ${fmt(sp.infused,1)}mL　残量 ${s?fmt(s.vol,1):'--'}mL`+(opt.showGamma&&s&&s.conc&&sp.patient?`　${fmt(sp.gamma,3)}γ`:'');
    q('.c-syr').textContent=s?'シリンジを外す':'シリンジを装着';
    q('.c-seat').textContent=sp.seated?'押子：固定済み':'押子をスライダーに固定';
    q('.c-seat').setAttribute('aria-pressed',sp.seated);q('.c-seat').disabled=!s;q('.c-seat').classList.toggle('bad',!!s&&!sp.seated);
    const hs=q('.c-h');if(+hs.value!==sp.height)hs.value=String(sp.height);
    q('.c-con').textContent=sp.connected?'接続中（外す）':'患者に接続する';q('.c-con').setAttribute('aria-pressed',sp.connected);
    q('.c-sc').textContent=sp.stopcock?'三方活栓：開（閉じる）':'三方活栓：閉（開ける）';q('.c-sc').classList.toggle('bad',!sp.stopcock);
    q('.flowtxt').textContent=!sp.connected&&sp.ff&&s?(sp.slack>0?'押子のたるみを詰めている（まだ薬液は動いていない）':vis<1?'延長チューブに薬液を満たしている…':'先端から薬液が出ている。プライミング完了'):sp.siphonRate>0?`患者へ自然流入 約${fmt(sp.siphonRate,0)} mL/h`:sp.flowNow>0?`${fmt(sp.flowNow,1)} mL/h で患者へ`:sp.running&&sp.slack>0&&sp.connected?'押子のたるみを詰めている（まだ薬は出ていない）':sp.running&&!sp.stopcock?'三方活栓で止まっている（ライン内に圧がたまる）':'患者へは流れていない';
    q('.w-si').classList.toggle('show',sp.siphonRate>0);
  }
  return{node:n,update};
}

/* ---------- 輸液ポンプ ---------- */
function renderInfusion(ip,opt={}){
  const u='i'+(++UID);
  const n=el(`<div class="dev inf">
    <div class="dev-cap"><b>輸液ポンプ</b><span>${esc(opt.label||ip.bag.name)}</span></div>
    <svg class="devsvg" viewBox="0 0 520 672" role="group" aria-label="輸液ポンプ">
    <defs>
      <linearGradient id="${u}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfbf8"/><stop offset=".7" stop-color="#eaece6"/><stop offset="1" stop-color="#d1d4cc"/></linearGradient>
      <linearGradient id="${u}d" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f3f4f0"/><stop offset="1" stop-color="#dcdfd8"/></linearGradient>
      <linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9ca29a"/><stop offset=".4" stop-color="#e2e5df"/><stop offset="1" stop-color="#8d938b"/></linearGradient>
      <linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcecf8"/><stop offset="1" stop-color="#b3d0ea"/></linearGradient>
      <clipPath id="${u}bag"><rect x="149" y="43" width="82" height="117" rx="16"/></clipPath>
      <clipPath id="${u}drop"><rect x="178" y="181" width="24" height="45" rx="7"/></clipPath>
      <linearGradient id="${u}metal"><stop stop-color="#596c79"/><stop offset=".32" stop-color="#e6ecf0"/><stop offset="1" stop-color="#748593"/></linearGradient>
    </defs>
    <rect x="50" y="0" width="10" height="672" fill="url(#${u}p)"/>
    <path d="M55 12H196" stroke="#9ca29a" stroke-width="6" stroke-linecap="round"/>
    <path d="M190 14v10a6 6 0 0 1 -12 0" fill="none" stroke="#7d837b" stroke-width="3"/>
    <g class="ib-bag"></g>
    <path d="M190 226V244" stroke="#7f9fbd" stroke-width="10"/><path d="M190 226V244" stroke="#9fc3e3" stroke-width="7"/>
    <path d="M212 192C300 180 330 220 416 242" fill="none" stroke="#3d4248" stroke-width="3"/>
    <rect x="40" y="318" width="64" height="44" rx="6" fill="#8f958d"/><circle cx="52" cy="340" r="9" fill="#5f655d"/>
    <rect x="100" y="246" width="362" height="264" rx="22" fill="#778795"/>
    <rect x="100" y="242" width="362" height="262" rx="22" fill="url(#${u}b)" stroke="#b7bbb2"/>
    <circle cx="416" cy="248" r="6" fill="#5d625b"/>
    <g class="ib-door"></g>
    <rect x="280" y="258" width="168" height="108" rx="9" fill="#0c222b" stroke="#0b120e" stroke-width="2"/>
    <path d="M286 287H442M286 325H442" stroke="#385562"/>
    <g font-family="'Share Tech Mono',monospace" fill="#bdf0c9">
      <text class="t-st" x="290" y="278" font-size="13"></text>
      <rect class="t-albg" x="352" y="265" width="90" height="18" rx="3" fill="#e4572e" opacity="0"/>
      <text class="t-al" x="438" y="279" text-anchor="end" font-size="12"></text>
      <text x="290" y="318" font-size="12" font-family="'Zen Kaku Gothic New',sans-serif" opacity=".8">流量</text>
      <text class="t-rate" x="402" y="320" text-anchor="end" font-size="38"></text>
      <text x="406" y="320" font-size="11" opacity=".8">mL/h</text>
      <text class="t-vt" x="290" y="340" font-size="12"></text>
      <text class="t-inf" x="290" y="357" font-size="12"></text>
    </g>
    ${lamp('l-run',300,384,'動作')}${lamp('l-al',344,384,'警報')}${lamp('l-pw',388,384,'電源')}
    ${key('rate','流量設定',280,418,52,36,'w','流量')}
    ${key('vt','予定量設定',338,418,52,36,'w','予定量')}
    ${key('clr','積算クリア',396,418,52,36,'w','積算','クリア')}
    ${key('stop','停止・消音',280,460,78,36,'y','停止・消音')}
    ${key('start','開始',364,460,84,36,'g','開始')}
        <g class="ib-clamp"></g>
    <g class="ib-line"></g>
    </svg>
    <div class="ctl">
      <button class="chip c-load" type="button"></button><button class="chip c-door" type="button"></button>
      <button class="chip c-sq" type="button">滴下筒を押す</button>
      <button class="chip c-clamp" type="button"></button><button class="chip c-icon" type="button"></button><button class="chip c-sc" type="button"></button></div>
    <p class="flowtxt"></p>
    <div class="warnbar w-ff">フリーフロー発生中：ドアが開いたままクレンメが開放されています</div></div>`);
  const q=s=>$(s,n),svg=q('svg');
  wireSvg(svg,{
    rate:async()=>{const v=await D.keypad('流量設定',ip.rate,{unit:'mL/h',decimals:0,max:999});if(v!=null)ip.setRate(v)},
    vt:async()=>{const v=await D.keypad('予定量設定',ip.vtbi,{unit:'mL',decimals:0,max:9999});if(v!=null)ip.setVtbi(v)},
    clr:()=>ip.clearInfused(),stop:()=>ip.stopKey(),start:()=>ip.start(),
    door:()=>ip.toggleDoor(),load:()=>ip.toggleLoad(),clamp:()=>ip.toggleClamp(),sc:()=>ip.toggleStopcock(),
    sq:()=>ip.squeeze(),icon:()=>ip.toggleConnect()
  });
  q('.c-load').addEventListener('click',()=>ip.toggleLoad());
  q('.c-door').addEventListener('click',()=>ip.toggleDoor());
  q('.c-clamp').addEventListener('click',()=>ip.toggleClamp());
  q('.c-sc').addEventListener('click',()=>ip.toggleStopcock());
  q('.c-sq').addEventListener('click',()=>ip.squeeze());
  q('.c-icon').addEventListener('click',()=>ip.toggleConnect());
  if(!ip.primeMode){q('.c-sq').hidden=true;q('.c-icon').hidden=true}
  const seg=(a,b)=>Math.max(0,Math.min(1,(ip.line-a)/(b-a)));
  const snd={t:0,base:830};let sg=['','','','',''],blink=0;
  ip.on(t=>{if(!D.snd)return;if(t==='start')D.snd.start();if(t==='stop')D.snd.stop()});
  const set=(i,sel,sig,fn)=>{if(sg[i]!==sig){sg[i]=sig;q(sel).innerHTML=fn()}};
  function bagG(){
    const f=Math.max(0,Math.min(1,ip.bag.vol/(ip.bag.size||500))),h=104*f,fl=f>0&&ip.flowNow>0;
    const level=226-44*Math.max(0,Math.min(1,ip.chamber));
    return `<rect x="182" y="22" width="16" height="10" rx="3" fill="none" stroke="#8a949c" stroke-width="2"/>
      <path d="M150 34h80a6 6 0 0 1 6 6v100a24 24 0 0 1 -24 24h-44a24 24 0 0 1 -24 -24v-100a6 6 0 0 1 6 -6z" fill="#f4f9fd" stroke="#93a3b0" stroke-width="2"/>
      ${h>0?`<g clip-path="url(#${u}bag)"><rect x="149" y="${160-h}" width="82" height="${h}" fill="url(#${u}f)"/><path d="M149 ${160-h}q41 3 82 0" stroke="#6e9fc2" fill="none"/></g>`:''}
      <path d="M151 40H229M153 49V136Q153 151 169 155" stroke="white" stroke-width="3" fill="none"/>
      <path d="M225 94h-10m10 10h-6m6 10h-10m10 10h-6m6 10h-10" stroke="#527997" stroke-width="1.6"/>
      <rect x="153" y="48" width="74" height="36" rx="3" fill="#fff" fill-opacity=".88"/>
      <rect x="202" y="161" width="10" height="10" rx="2" fill="#b9d9e8" stroke="#819aaa"/>
      <text x="190" y="62" text-anchor="middle" font-size="11" font-weight="700" fill="#2b4b66">${esc(ip.bag.name.split(/[／ ]/)[0])}</text>
      <text x="190" y="78" text-anchor="middle" font-size="11" fill="#2b4b66">${Math.round(ip.bag.vol)} mL</text>
      <path d="M190 164v16" stroke="#93a3b0" stroke-width="8"/>
      <rect x="176" y="178" width="28" height="50" rx="9" fill="#f4f9fd" stroke="#93a3b0" stroke-width="2"/>
      <g clip-path="url(#${u}drop)">${ip.chamber>0?`<rect x="178" y="${level}" width="24" height="${226-level}" fill="#84bee4"/><ellipse cx="190" cy="${level}" rx="12" ry="2" fill="#c4e6f6" stroke="#528db5"/>`:''}</g>
      <path d="M181 184V219" stroke="white" stroke-width="2" opacity=".85"/>
      ${ip.primeMode?btn('sq','滴下筒を押す（輸液をためる）',`<rect x="166" y="172" width="48" height="62" fill="#fff" fill-opacity="0"/>`)+`<text x="160" y="232" text-anchor="end" font-size="11" fill="${ip.chamber<.08?'#c2401b':ip.chamber>.8?'#a8681a':'#6b7068'}">${ip.chamber<.08?'滴下筒 空':ip.chamber>.8?'入れすぎ':'滴下筒'}</text>`:''}
      ${fl&&level>202?`<circle cx="190" cy="200" r="3.2" fill="#6aa6da"><animate attributeName="cy" values="199;${level-1}" dur="${ip.flowNow>300?'.22s':'.7s'}" repeatCount="indefinite"/></circle>`:''}
      <rect x="170" y="186" width="42" height="14" rx="4" fill="#3d4248"/><circle cx="206" cy="193" r="3" fill="${fl?'#4dfa8a':'#6b7068'}"/>
      <path d="M175 189h22M175 193h22" stroke="#748591" stroke-width="1.5"/>
      <text x="235" y="181" font-size="11" fill="#6b7068">滴下センサー</text>`;
  }
  function doorG(){
    const op=ip.doorOpen,ld=ip.loaded;
    const tube=fillTube('M190 242V506',seg(0,.55),{flow:ip.flowNow>0&&ld?ip.flowNow:0,red:ip.freeflow})+(ip.air?bubbles([[190,300],[190,380],[190,450]]):'');
    let g='';
    if(op){
      g+=`<rect x="118" y="256" width="146" height="236" rx="12" fill="#4a4f55"/>
        <rect x="178" y="256" width="24" height="236" fill="#33373c"/>
        <rect x="170" y="268" width="40" height="22" rx="3" fill="#5f656b"/><text x="166" y="283" text-anchor="end" font-size="10" fill="#d0d4d8">閉塞</text>`;
      for(let i=0;i<10;i++)g+=`<rect x="170" y="${306+i*11}" width="40" height="8" rx="2" fill="url(#${u}metal)"/>`;
      g+=`<text x="166" y="360" text-anchor="end" font-size="10" fill="#d0d4d8">フィンガー</text>
        <rect x="170" y="436" width="40" height="22" rx="3" fill="#5f656b"/><text x="166" y="451" text-anchor="end" font-size="10" fill="#d0d4d8">気泡</text>`;
      if(ld)g+=tube;
      g+=btn('load',ld?'輸液セットを外す':'輸液セットを溝に装着する',`<rect x="160" y="256" width="60" height="236" fill="transparent"/>`);
      g+=btn('door','ドアを閉める',`<path d="M118 258L96 248V500L118 490Z" fill="url(#${u}d)" stroke="#b3b7ae"/><rect x="88" y="246" width="34" height="258" fill="transparent"/>
        <rect x="100" y="350" width="8" height="60" rx="4" fill="#8d939a"/>`);
      if(!ld)g+=`<text x="190" y="384" text-anchor="middle" font-size="12" font-weight="700" fill="#ffd27a">溝が空</text>`;
    }else{
      if(ld)g+=tube;
      g+=btn('door','ドアを開ける',`<rect x="118" y="256" width="146" height="236" rx="12" fill="url(#${u}d)" stroke="#b3b7ae" stroke-width="1.5"/>
        <rect x="164" y="266" width="52" height="60" rx="8" fill="#899eae"/><rect x="168" y="270" width="44" height="52" rx="6" fill="#dcecf4"/>
        <path d="M130 293v-19h10M130 458v19h10" fill="none" stroke="#96a5b2" stroke-width="3"/>
        <path d="M190 342v85m-7 -9 7 9 7 -9" fill="none" stroke="#768e9e" stroke-width="3" stroke-linecap="round"/>
        ${ld?fillTube('M190 272V320',seg(0,.55),{flow:ip.flowNow>0?ip.flowNow:0}):''}
        <rect x="244" y="330" width="12" height="90" rx="6" fill="url(#${u}metal)"/><path d="M250 340v70" stroke="#6f757b" stroke-width="2"/>
        <text x="190" y="476" text-anchor="middle" font-size="12" fill="#7a7f77">ドア</text>`);
    }
    if(!ld)g+=fillTube('M190 242C190 300 286 300 276 380S190 450 190 506',seg(0,.55),{flow:ip.freeflow||ip.dripOut?300:0,red:ip.freeflow})+(ip.air?bubbles([[214,292],[276,380],[214,470]]):'');
    return g;
  }
  function clampG(){
    const o=ip.clampOpen;
    return fillTube('M190 504V530',seg(.55,.65))+btn('clamp',o?'クレンメを閉じる':'クレンメを開ける',
      `<rect x="150" y="516" width="80" height="80" fill="transparent"/>
       <rect x="174" y="524" width="32" height="64" rx="7" fill="#eef3f7" stroke="#8a949c" stroke-width="1.5"/>
       <path d="M180 532L200 580" stroke="#c2ccd4" stroke-width="2"/>
       <circle cx="190" cy="${o?538:574}" r="10" fill="${o?'#2a9a58':'#e4572e'}" stroke="#fff" stroke-width="2"/>
       <path d="M184 ${o?538:574}h12" stroke="#fff" stroke-width="2"/>
       <text x="164" y="560" text-anchor="end" font-size="13" font-weight="700" fill="${o?'#1d7d46':'#c2401b'}">クレンメ ${o?'開':'閉'}</text>`);
  }
  function lineG(){
    const fl=ip.flowNow>0&&!ip.doorOpen||ip.freeflow||ip.dripOut,f=fl?(ip.flowNow||300):0,red=ip.freeflow,fat=Math.min(5,ip.stored*8);
    let g=fillTube('M190 588V604Q190 616 202 616H322',seg(.65,.9),{flow:ip.clampOpen?f:0,red,fat})+stopcockSvg(340,616,ip.stopcock);
    if(ip.connected)g+=fillTube('M358 616H444',seg(.9,1),{flow:ip.clampOpen&&ip.stopcock?f:0,red});
    else{
      g+=fillTube('M358 616H402',seg(.9,1),{flow:ip.clampOpen&&ip.stopcock?f:0})+`<rect x="400" y="608" width="14" height="16" rx="3" fill="#d6dde3" stroke="#8a949c"/>`;
      if(ip.dripOut&&ip.stopcock)g+=`<g pointer-events="none"><path d="M407 626q-8 12 0 18q8 -6 0 -18z" fill="#2f7fc4" stroke="#1d5f9c"><animateTransform attributeName="transform" type="translate" values="0 0;0 20" dur=".7s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;1;0" keyTimes="0;.7;1" dur=".7s" repeatCount="indefinite"/></path></g>`;
      g+=`<path d="M432 616H444" stroke="#c3cdd6" stroke-width="8" stroke-linecap="round"/><text x="408" y="600" text-anchor="middle" font-size="11" fill="#6b7068">未接続</text>`;
    }
    if(ip.air)g+=bubbles([[250,616],[290,616]]);
    g+=patientSvg(470,604,opt.lineName||'末梢静脈ライン');
    if(ip.stored>.05)g+=`<text x="230" y="590" font-size="12" font-weight="700" fill="#c2401b">ライン内圧 上昇</text>`;
    if(ip.primeMode){
      const filling=ip.clampOpen&&(!ip.loaded||ip.doorOpen)&&ip.line<1;
      const st=ip.air?['チューブに気泡がある','#c2401b','#fde5dd']:ip.line>=1?['✓ プライミング済み','#1d7d46','#e3f4ea']:filling||ip.line>0?['プライミング中…','#9a5c00','#fff1d6']:['チューブが空（未プライミング）','#c2401b','#fde5dd'];
      g+=`<g pointer-events="none"><rect x="234" y="${ip.stored>.05?548:566}" width="${st[0].length*13+24}" height="28" rx="14" fill="${st[2]}" stroke="${st[1]}" stroke-width="1.5"/><text x="246" y="${ip.stored>.05?567:585}" font-size="13" font-weight="700" fill="${st[1]}">${st[0]}</text></g>`;
    }
    return g;
  }
  function bubbles(pts){return `<g pointer-events="none">${pts.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.2" fill="#fff" stroke="#7f9fbd" stroke-width="1.2"/>`).join('')}</g>`}
  function update(rdt){
    alarmSound(ip,snd,rdt||0);blink=(blink+(rdt||0))%1;const a=ip.alarm,on=blink<.5;
    const lf=Math.round(ip.line*40);
    set(0,'.ib-bag',[ip.bag.name,ip.bag.size,ip.bag.vol>0,Math.round(ip.bag.vol),ip.flowNow>0,ip.flowNow>300,Math.round(ip.chamber*20)].join('|'),bagG);
    set(1,'.ib-door',[ip.doorOpen,ip.loaded,ip.flowNow>0,ip.flowNow>100,ip.freeflow,lf,ip.air].join('|'),doorG);
    set(2,'.ib-clamp',[ip.clampOpen,lf].join('|'),clampG);
    set(3,'.ib-line',[ip.stopcock,ip.clampOpen,ip.flowNow>0,ip.flowNow>100,ip.freeflow,ip.doorOpen,Math.round(ip.stored*20),lf,ip.air,ip.connected,ip.dripOut,ip.primed].join('|'),lineG);
    q('.l-run').setAttribute('fill',ip.running&&on?'#4dfa8a':ip.running?'#2f9c57':'#5e635c');
    q('.l-al').setAttribute('fill',a&&on?'#ff5a36':'#5e635c');q('.l-pw').setAttribute('fill','#46b872');
    q('.t-st').textContent=ip.running?(on?'▶▶ 送液中':'▶  送液中'):'停止中';
    fitAl(q('.t-al'),q('.t-albg'),a?a.msg:'',438,96);q('.t-albg').setAttribute('opacity',a&&on?1:a?.5:0);
    q('.t-rate').textContent=Math.round(ip.rate);
    q('.t-vt').textContent=`予定量 ${Math.round(ip.vtbi)} mL`;
    q('.t-inf').textContent=`積算 ${fmt(ip.infused,1)} mL`;
    q('.c-load').textContent=ip.loaded?'輸液セット：装着済み':'輸液セットを装着';q('.c-load').setAttribute('aria-pressed',ip.loaded);
    q('.c-door').textContent=ip.doorOpen?'ドア：開（閉める）':'ドア：閉（開ける）';q('.c-door').classList.toggle('bad',ip.doorOpen);
    q('.c-clamp').textContent=ip.clampOpen?'クレンメ：開（閉じる）':'クレンメ：閉（開ける）';
    q('.c-sc').textContent=ip.stopcock?'三方活栓：開（閉じる）':'三方活栓：閉（開ける）';q('.c-sc').classList.toggle('bad',!ip.stopcock);
    q('.c-icon').textContent=ip.connected?'患者に接続中（外す）':'患者に接続する';q('.c-icon').setAttribute('aria-pressed',ip.connected);
    q('.w-ff').textContent=ip.loaded?'フリーフロー発生中：ドアが開いたままクレンメが開放されています':'フリーフロー発生中：ポンプに入れないまま、患者につないでクレンメを開けています';
    const pm=ip.primeMode&&ip.clampOpen&&(!ip.loaded||ip.doorOpen)&&!ip.freeflow;
    q('.flowtxt').textContent=pm&&ip.air?'滴下筒が空のまま開けたので、チューブに空気が入った。滴下筒を押して満たし、流して追い出す':pm&&ip.line<1?'重力でチューブに輸液を満たしている…':pm&&ip.dripOut?'先端から輸液が出ている。プライミング完了 → クレンメを閉じる':ip.dripOut?'チューブの先から垂れている（患者につながっていない）':ip.freeflow?'自然落下で全開に流れている':ip.flowNow>0?`${Math.round(ip.flowNow)} mL/h で患者へ`:ip.running?'先に進めない（ライン内に圧がたまる）':'患者へは流れていない';
    q('.w-ff').classList.toggle('show',ip.freeflow);
  }
  return{node:n,update};
}

/* ================= 講義 ================= */
const FIG_SIPHON=`<svg class="fig" viewBox="0 0 520 220" role="img" aria-label="ポンプが患者より高く、押子が固定されていないと落差で薬が流れ込む図">
  <rect x="14" y="22" width="248" height="74" rx="10" fill="var(--dev)" stroke="var(--dev2)" stroke-width="2"/>
  <!-- シリンジ：筒先（左）→外筒（目盛り・薬液）→ガスケット→押子→押し板。右のスライダーとは離れている -->
  <rect x="36" y="53" width="12" height="10" rx="2" fill="#e9f1f8" stroke="var(--mut)"/>
  <rect x="48" y="44" width="124" height="28" rx="3" fill="#f4f9fd" stroke="var(--mut)" stroke-width="1.5"/>
  <rect x="49" y="45" width="73" height="26" fill="#c9dff3"/>
  ${[0,1,2,3,4,5,6,7,8,9,10].map(k=>`<path d="M${56+k*11} 44v${k%5?5:9}" stroke="#7d8a96" stroke-width="1"/>`).join('')}
  <rect x="122" y="45" width="7" height="26" rx="1.5" fill="#3d4247"/><path d="M124 45v26M127 45v26" stroke="#5c6369" stroke-width="1"/>
  <rect x="172" y="36" width="5" height="44" rx="1.5" fill="#e9f1f8" stroke="var(--mut)"/>
  <rect x="129" y="54" width="76" height="8" fill="#dfe6ec" stroke="#9aa6b0"/>
  <rect x="205" y="42" width="6" height="32" rx="2" fill="#dfe6ec" stroke="#9aa6b0"/>
  <rect x="232" y="34" width="18" height="48" rx="3" fill="#8a9198" stroke="#6b737a"/><path d="M232 46h-6M232 70h-6" stroke="#6b737a" stroke-width="3"/>
  <path d="M214 58h14" stroke="var(--alarm)" stroke-width="2" stroke-dasharray="3 3"/>
  <text x="186" y="114" font-size="12" fill="var(--alarm)" text-anchor="middle">押し板がスライダーに固定されていない</text>
  <path d="M36 58C0 58 10 170 380 170" fill="none" stroke="#e4572e" stroke-width="4"/>
  <circle cx="420" cy="170" r="26" fill="var(--panel2)" stroke="var(--mut)" stroke-width="2"/><text x="420" y="175" font-size="13" text-anchor="middle" fill="var(--ink)">患者</text>
  <path d="M300 58v104" stroke="var(--mut)" stroke-width="2" stroke-dasharray="4 4"/><path d="M294 66l6-10 6 10M294 154l6 10 6-10" fill="none" stroke="var(--mut)" stroke-width="2"/>
  <text x="312" y="114" font-size="13" fill="var(--ink)">落差</text>
  <text x="230" y="206" font-size="13" fill="var(--alarm)">重力で薬液が勝手に流れ込む（サイフォニング）</text></svg>`;
const FIG_SLACK=`<svg class="fig" viewBox="0 0 520 190" role="img" aria-label="開始直後はたるみを詰める間、薬が出ないことを示すグラフ">
  <path d="M50 20v140h440" fill="none" stroke="var(--mut)" stroke-width="2"/>
  <text x="44" y="18" font-size="12" text-anchor="end" fill="var(--mut)">実際の</text><text x="44" y="32" font-size="12" text-anchor="end" fill="var(--mut)">投与量</text>
  <text x="490" y="180" font-size="12" text-anchor="end" fill="var(--mut)">時間</text>
  <path d="M50 160L470 40" stroke="var(--ok)" stroke-width="3" fill="none"/><text x="230" y="84" font-size="13" fill="var(--ok)">プライミング済み</text>
  <path d="M50 160H230L470 92" stroke="var(--alarm)" stroke-width="3" fill="none"/><text x="340" y="150" font-size="13" fill="var(--alarm)">たるみが残ったまま開始</text>
  <path d="M50 168H230" stroke="var(--alarm)" stroke-width="2" stroke-dasharray="4 4"/><text x="140" y="184" font-size="12" text-anchor="middle" fill="var(--alarm)">ここでは薬が出ていない</text></svg>`;

const LECTURE=[
{id:'use',title:'2つのポンプの使い分け',html:`
  <p>どちらも「決めた速さで正確に入れる」機械ですが、得意な量がちがいます。</p>
  <div class="key"><b>輸液ポンプ</b>輸液バッグから、専用の輸液セットのチューブをしごいて送ります（フィンガー式）。数十〜数百 mL/h の維持輸液・抗菌薬・栄養などに使います。指定以外の輸液セットを使うと流量が狂うので、機種に合ったセットを使います。</div>
  <div class="key"><b>シリンジポンプ</b>シリンジの押子を押して、0.1 mL/h 単位の微量を正確に送ります。カテコラミン、鎮静薬・鎮痛薬、インスリン、ヘパリン、降圧薬など、「流量のわずかな変化が効く薬」に使います。</div>
  <p>自然滴下は、落差やルートの状態で流量が変わります。ポンプは機械的に一定量を送りますが、後の章で扱う「たるみ」「閉塞」「サイフォニング」という落とし穴があります。</p>`,
 quiz:[{q:'シリンジポンプを使うべきものはどれ？',o:['維持輸液 500 mL を 80 mL/h','ノルアドレナリン 0.1 γ','セファゾリン 1 g／生食 100 mL を30分で','細胞外液の急速投与'],a:1,ex:'0.1 γ は体重60 kg・3mg/50mL で 6 mL/h。微量を正確に、途切れずに入れる必要があるのでシリンジポンプです。'}]},
{id:'set',title:'流量と予定量',html:`
  <p>輸液ポンプには<b>流量（mL/h）</b>と<b>予定量（mL）</b>の2つを入れます。予定量に達すると「完了」アラームで止まります（機種によっては低速の維持流量に移ります）。</p>
  <div class="key"><b>最も多いミス：入れ違い</b>「500 mL を 100 mL/h で」の指示に、流量 500・予定量 100 と入れると、指示の5倍の速さで入ってしまいます。</div>
  <ul><li><b>桁・小数点のミス</b>：「1.5」と「15」。シリンジポンプは 0.1 刻みなので特に注意します。</li>
  <li><b>積算量のクリア忘れ</b>：前のボトルの積算が残っていると、すぐに予定量に達したり、記録がずれたりします。</li>
  <li><b>開始前の照合</b>：「患者・薬剤・濃度・流量・予定量・ルート」を指示書と指差しで照合し、声に出します。</li></ul>`,
 quiz:[{q:'「ソルアセトF 500 mL を 100 mL/h」を流量 500・予定量 100 と入れて開始すると？',o:['100 mL/h で 500 mL 入る','500 mL/h で 100 mL 入って止まる','ポンプが入力ミスを自動で直す','すぐに閉塞アラームが鳴る'],a:1,ex:'ポンプは入れた数字のとおりに動きます。12分で100 mL が入ります。高齢者や心不全では危険です。'}]},
{id:'gamma',title:'γ（ガンマ）計算',html:`
  <p>カテコラミンなどは <b>γ = µg/kg/min</b>（体重1 kgあたり1分間に何µg）で指示されます。ポンプに入れるのは mL/h なので換算が必要です。</p>
  <div class="formula">流量(mL/h) ＝ γ × 体重(kg) × 60 ÷ 濃度(µg/mL)</div>
  <div class="key"><b>例：ノルアドレナリン 3 mg/50 mL（= 60 µg/mL）、体重 60 kg、0.1 γ</b>0.1 × 60 × 60 ÷ 60 ＝ <b>6 mL/h</b>。体重60 kg なら「1 mL/h ≒ 0.017 γ」「3 mL/h ＝ 0.05 γ」です。</div>
  <div class="key"><b>覚えておくと便利</b>ドパミン・ドブタミンの 0.3% シリンジ製剤（150 mg/50 mL ＝ 3000 µg/mL）は、体重 50 kg で 1 mL/h ＝ 1 γ。</div>
  <p>希釈方法は施設ごとに違います。<b>計算の前に必ず濃度を確認</b>します。迷ったら「γ計算」タブで確かめましょう。</p>`,
 quiz:[{q:'体重 60 kg、ノルアドレナリン 3 mg/50 mL を 0.1 γ で。流量は？',o:['0.6 mL/h','3 mL/h','6 mL/h','60 mL/h'],a:2,ex:'0.1 × 60 × 60 ÷ 60 ＝ 6 mL/h。60 mL/h は10倍量、0.6 mL/h は1/10量です。'}]},
{id:'slack',title:'開始の遅れ ― たるみとプライミング',html:`
  <p>シリンジの押子とポンプのスライダーの間、シリンジ自体のガスケットには、わずかな<b>遊び（たるみ）</b>があります。新しいシリンジを低流量で開始すると、たるみを詰める間は薬が出ません。1 mL/h だと数十分出ないこともあります。</p>
  ${FIG_SLACK}
  <div class="key"><b>対策：接続前のプライミング</b>シリンジをポンプにセットして押子を固定し、<b>患者につなぐ前に</b>早送りで延長チューブの先端から薬液が出るまで送ります。これで空気とたるみが同時に取れます。</div>
  <p><b>患者につないでから早送りすると、その量がそのまま急速静注（ボーラス）になります。</b>カテコラミンでは血圧の急上昇、鎮静薬では呼吸抑制の原因になります。</p>`,
 quiz:[{q:'新しいシリンジを 1 mL/h で開始したのに、しばらく効果が出ない主な理由は？',o:['薬が希釈されすぎている','押子・スライダーのたるみを詰める間、薬が出ていない','ポンプの故障','患者の体重が重い'],a:1,ex:'低流量ほど、たるみを詰めるのに時間がかかります。接続前に早送りで先端まで満たしておきます。'}]},
{id:'occ',title:'閉塞アラームと正しい解除',html:`
  <p><b>主な原因</b>：三方活栓の閉め忘れ、クランプ・クレンメの閉じ忘れ、ルートの屈曲・体の下敷き、留置針の閉塞、血管外漏出。</p>
  <p>閉塞すると、ポンプは押し続けるので、チューブとシリンジの中に<b>圧がたまります</b>。低流量ほど、アラームが鳴るまでに時間がかかります（その間、薬は入っていません）。</p>
  <div class="key"><b>正しい順序</b>① ポンプを止める（停止・消音）<br>② 閉塞の原因を探す（まだ開放しない）<br>③ 患者側を閉じたまま、ライン内の圧を逃がす（クラッチを外して押子を少し戻す、など機種と施設の手順で）<br>④ 原因を解除する<br>⑤ 流量を確認して再開する</div>
  <p>圧をためたまま閉塞を解除すると、たまった薬液が<b>一気に</b>入ります。</p>`,
 quiz:[{q:'カテコラミンのシリンジポンプで閉塞アラーム。閉じた三方活栓を見つけた。最初にすべきでないのは？',o:['ポンプを停止する','すぐに三方活栓を開ける','ライン内の圧を逃がす','流量を確認する'],a:1,ex:'圧がたまったまま開けると、その分がボーラスで入ります。止める → 圧を逃がす → 開ける → 再開、の順です。'}]},
{id:'siphon',title:'サイフォニングとフリーフロー',html:`
  <p><b>サイフォニング</b>：シリンジの押子がスライダーに固定されていない（クラッチが外れている）状態で、ポンプが患者より高い位置にあると、落差で薬液が勝手に流れ込みます。ポンプが止まっていても起こります。</p>
  ${FIG_SIPHON}
  <ul><li>押子とフランジを確実にセットし、ポンプは患者の心臓の高さ付近に置きます。</li>
  <li>搬送やベッド移動のとき、ポンプの高さを急に変えると、一時的に流量が変動します。</li></ul>
  <div class="key"><b>フリーフロー（輸液ポンプ）</b>ドアを開けるとき、クレンメを閉じずに開けると、輸液セットが自然落下で全開に流れます。<b>ドアを開ける前にクレンメを閉じる</b>のが原則です。フリーフロー防止機構のある機種もありますが、過信しません。</div>`,
 quiz:[{q:'サイフォニングが起こりやすいのはどれ？',o:['押子が固定され、ポンプが患者と同じ高さ','押子が固定されておらず、ポンプが患者より高い','押子が固定され、ポンプが患者より低い','輸液ポンプで流量を下げたとき'],a:1,ex:'押子が自由に動ける＋落差、の組み合わせで起こります。'}]},
{id:'cate',title:'カテコラミンラインのルール',html:`
  <ul><li><b>原則は単独ルート</b>（または中心静脈カテーテルの専用ルーメン）。側管から他の薬をフラッシュしたり速く流したりすると、ライン内のカテコラミンが押し出されてボーラスになります。</li>
  <li>同じルートのメイン輸液の速度を変えるだけでも、カテコラミンが患者に届く量は変わります。</li>
  <li><b>シリンジ交換</b>：中断すると血圧が下がります。新しいシリンジはプライミングまで済ませて準備し、手早く交換します。2台目のポンプで新しいシリンジを開始してから切り替える方法もあります（施設の手順に従う）。</li>
  <li><b>残量アラーム</b>は「交換の準備を始める」合図です。鳴ってから薬剤部に依頼するのでは間に合わないことがあります。</li></ul>`,
 quiz:[{q:'ノルアドレナリンのルートの側管から抗菌薬を 200 mL/h で流し始めた。起こりうることは？',o:['何も起こらない','ライン内のノルアドレナリンが押し出され、血圧が急上昇する','ノルアドレナリンの効果がなくなる','閉塞アラームが鳴る'],a:1,ex:'ライン内に残っている数 mL 分のノルアドレナリンが、一気に押し込まれます。'}]},
{id:'drug',title:'薬剤ごとの注意',html:`
  <table class="stack"><thead><tr><th>薬剤</th><th>よくある指示の単位</th><th>注意</th></tr></thead><tbody>
  <tr><td>インスリン（持続静注）</td><td>単位/h（例：50単位/50 mL ＝ 1単位/mL）</td><td>1〜2時間ごとの血糖測定。低カリウム血症に注意。ライン内への吸着で開始直後は効きにくい</td></tr>
  <tr><td>ヘパリン</td><td>単位/h</td><td>APTT などで調整。早送り・フラッシュで出血リスク</td></tr>
  <tr><td>塩化カリウム</td><td>mEq/h</td><td><b>ワンショット静注は禁止</b>。添付文書では濃度 40 mEq/L 以下、速度 20 mEq/h 以下、1日 100 mEq 以下。必ず希釈して輸液ポンプで</td></tr>
  <tr><td>プロポフォール</td><td>mg/kg/h</td><td>呼吸抑制・血圧低下。ボーラスで急に血圧が下がる。脂肪乳剤なので回路は定期交換</td></tr>
  <tr><td>ニカルジピン</td><td>µg/kg/min</td><td>末梢静脈炎を起こしやすい。刺入部をこまめに観察</td></tr>
  <tr><td>ドパミン・ドブタミン 0.3% 製剤</td><td>γ（µg/kg/min）</td><td>体重 50 kg なら 1 mL/h ＝ 1 γ。体重が違えば換算が必要</td></tr></tbody></table>
  <p class="note">濃度や上限は施設の規定・添付文書を必ず確認してください。ハイリスク薬は2人で確認（ダブルチェック）します。</p>`,
 quiz:[{q:'塩化カリウムの投与として正しいものは？',o:['原液を側管からゆっくり静注','希釈して輸液ポンプで、20 mEq/h 以下で投与','シリンジポンプで原液を 20 mL/h','急ぐときは早送りしてよい'],a:1,ex:'カリウムのワンショット静注は心停止の危険があり、禁止です。'}]},
{id:'power',title:'電源と搬送',html:`
  <ul><li>ポンプのバッテリーは、満充電でも機種によって数時間程度です。古いバッテリーはもっと短くなります。<b>病棟に着いたらすぐにコンセントへ</b>。</li>
  <li>「バッテリー低下」アラームが鳴ったら、残り時間はわずかです。搬送中に止まると、カテコラミンが途切れます。</li>
  <li>搬送前の確認：電源コード、残量（シリンジの残り時間）、予備のシリンジ、ルートの固定、ポンプのクランプ（点滴棒への固定）。</li>
  <li>ポンプの高さを急に変えると、一時的に流量が変動します（サイフォニングの章）。搬送中もできるだけ患者と同じ高さに。</li>
  <li>MRI 室には持ち込めません。MRI 対応の機器か、延長チューブで室外から投与します。</li></ul>`,
 quiz:[{q:'ノルアドレナリン投与中の患者を CT へ運ぶ。出発前に確認すべきでないものは？',o:['バッテリー残量','シリンジの残り時間と予備','ポンプの色','ルートの固定とポンプの固定'],a:2,ex:'途切れさせないための確認が大切です。'}]},
{id:'alarm',title:'アラーム早見表',html:`
  <table class="stack"><thead><tr><th>アラーム</th><th>主な原因</th><th>まずやること</th></tr></thead><tbody>
  <tr><td>閉塞</td><td>三方活栓・クランプ・クレンメの閉じ、屈曲、留置針の閉塞、漏出</td><td>停止 → 原因探し → 圧を逃がしてから解除 → 再開</td></tr>
  <tr><td>気泡（輸液ポンプ）</td><td>バッグが空、プライミング不足、接続部のゆるみ</td><td>停止・クレンメを閉じ、気泡を除去。空なら交換</td></tr>
  <tr><td>完了</td><td>予定量に達した</td><td>次の指示を確認。積算をクリアして次へ</td></tr>
  <tr><td>残量少（シリンジ）</td><td>残り約30分前後（機種・設定による）</td><td>交換用シリンジの準備を始める</td></tr>
  <tr><td>押子・シリンジ外れ</td><td>押子・フランジの装着不良、クラッチが外れている</td><td>止めて正しく装着し直す。サイフォニングに注意</td></tr>
  <tr><td>ドア開（輸液ポンプ）</td><td>送液中にドアが開いた</td><td>クレンメを閉じてから対処</td></tr>
  <tr><td>開始忘れ（操作待ち）</td><td>セットしたまま一定時間、開始されていない</td><td>指示を再確認して開始、または中止</td></tr>
  <tr><td>バッテリー低下</td><td>電源コードが抜けている</td><td>すぐにコンセントへ。搬送時は充電を確認</td></tr></tbody></table>
  <p class="note">機種によって表示や動作は異なります。勤務先の機種の取扱説明書を確認してください。</p>`,quiz:[]}
];
/* 講義の章立て（部）・この章のポイント・試すシナリオ */
const LEC_META={
 use:{part:'基礎',try:'s1',point:'<b>輸液ポンプ</b>は数十〜数百 mL/h の輸液、<b>シリンジポンプ</b>は 0.1 mL/h 単位で効く薬。<br>輸液セットは機種に合った専用品を使う。'},
 set:{part:'基礎',try:'s1',point:'入れるのは<b>流量（mL/h）</b>と<b>予定量（mL）</b>の2つ。入れ違いがいちばん多いミス。<br>開始前に「患者・薬剤・濃度・流量・予定量・ルート」を指差しで照合する。'},
 gamma:{part:'基礎',try:'s2',point:'流量(mL/h) ＝ γ × 体重 × 60 ÷ 濃度(µg/mL)。<br>ノルアドレナリン 3 mg/50 mL・60 kg なら <b>3 mL/h ＝ 0.05 γ</b>。濃度は施設ごとに違うので必ず確認。'},
 slack:{part:'操作とトラブル',try:'s2',point:'新しいシリンジには<b>たるみ</b>がある。接続<b>前</b>に早送りで先端まで満たす。<br>接続<b>後</b>の早送りはボーラス投与になる。'},
 occ:{part:'操作とトラブル',try:'s3',point:'閉塞は「<b>止める → 原因を探す → 圧を逃がす → 解除 → 再開</b>」。<br>圧をためたまま開けると、たまった薬が一気に入る。'},
 siphon:{part:'操作とトラブル',try:'s5',point:'押子が外れたまま高い位置にあると<b>サイフォニング</b>で勝手に流れる。ポンプは心臓の高さに。<br>輸液ポンプのドアは<b>クレンメを閉じてから</b>開ける。'},
 cate:{part:'薬剤',try:'s4',point:'カテコラミンは<b>単独ルート</b>。側管からのフラッシュはボーラスになる。<br>残量アラームは交換準備の合図。交換はプライミング済みで手早く。'},
 drug:{part:'薬剤',try:'s7',point:'インスリン・ヘパリン・KCl・鎮静薬は<b>ハイリスク薬</b>。2人で確認する。<br>KCl のワンショット静注は禁止。'},
 power:{part:'運用',point:'バッテリーは数時間しかもたない。病棟に着いたら<b>すぐコンセントへ</b>。<br>搬送前に電源・残量・予備シリンジ・固定を確認。'},
 alarm:{part:'運用',try:'s5',point:'アラームが鳴ったら、まず止めて<b>原因を患者側からたどる</b>。<br>機種ごとの表示は取扱説明書で確認する。'}
};
LECTURE.forEach(c=>Object.assign(c,LEC_META[c.id]||{}));


/* ================= シナリオ ================= */
/* 処置・評価ボタン（人工呼吸器道場の「処置・評価」と同じ役割） */
const pumpRunning=ctx=>!!((ctx.s.ip&&ctx.s.ip.running)||(ctx.s.sp&&ctx.s.sp.running));
const routeText=ctx=>{const a=[],ip=ctx.s.ip,sp=ctx.s.sp;
  if(sp){a.push(sp.syringe?`シリンジ ${sp.syringe.label||sp.syringe.drug} 残 ${fmt(sp.syringe.vol,1)} mL、押子${sp.seated?'固定済み':'が固定されていない'}`:'シリンジは未装着');
    a.push(`延長チューブは${sp.connected?'患者に接続':'未接続'}、三方活栓は${sp.stopcock?'開':'閉'}`);
    if(sp.height)a.push(`ポンプが患者より${sp.height>0?'高い':'低い'}位置にある`)}
  if(ip){a.push(ip.loaded?`輸液セット装着、ドア${ip.doorOpen?'開':'閉'}`:'輸液セットは未装着');a.push(`クレンメ${ip.clampOpen?'開':'閉'}、三方活栓${ip.stopcock?'開':'閉'}`)}
  return a.join('。')+'。ルートの屈曲・下敷きはなし。'};
const PACT={
  order:{l:'指示書と照合する',f:ctx=>{const t=(ctx.sc.order||'').replace(/<br\s*\/?>/g,'　').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();ctx.log('指示書を確認：'+t,'info');if(!pumpRunning(ctx))ctx.mark('check');else ctx.log('開始後の照合です。照合は開始前に行います','info')}},
  dc:{l:'ダブルチェックを頼む',f:ctx=>{const sp=ctx.s.sp,exp=ctx.sc.dcRate,run=pumpRunning(ctx);
    if(!sp||!sp.syringe){ctx.log('看護師「まだシリンジがセットされていませんね。セットして流量を入れたら呼んでください」','call');return}
    if(!(sp.rate>0)){ctx.log(`看護師「${sp.syringe.label}、確認しました。流量はいくつにしますか？　入れたらもう一度見ます」`,'call');return}
    if(exp!=null&&Math.abs(sp.rate-exp)>.05){ctx.log(`看護師「指示書と照らすと ${fmt(exp,1)} mL/h ですよね。いま ${fmt(sp.rate,1)} mL/h になっています」`,'call');return}
    ctx.log(`看護師「${ctx.patient.label}、${sp.syringe.label}、${fmt(sp.rate,1)} mL/h。指示書と同じです。確認しました」`,'call');
    if(!run)ctx.mark('dc');else ctx.log('開始後の確認です。ダブルチェックは開始前に行います','info')}},
  site:{l:'刺入部を観察する',f:ctx=>ctx.log('刺入部：'+(ctx.s.site||'発赤・腫脹・疼痛なし。固定良好。'),'info')},
  trace:{l:'ルートを患者側からたどる',f:ctx=>{ctx.log('ルート：'+routeText(ctx),'info');ctx.s.traced=ctx.t}},
  call:{l:'上級医に報告する',f:ctx=>{const p=ctx.patient,m=Math.round(p.map);ctx.log(ctx.sc.callReply?ctx.sc.callReply(ctx):(m<65?`上級医「MAP ${m} ね。指示どおり増量して、5分おきに血圧を教えて」`:`上級医「了解。そのまま続けて、変化があったらまた教えて」`),'call')}}
};
const pumpActs=ks=>ks.map(k=>PACT[k]);
const SHOCK={label:'68歳 男性',weight:60,dx:'敗血症性ショック',baseMap:55,baseHr:118,spo2:95};
const SCN=[
{id:'s0',title:'操作練習：輸液ポンプの使い方',tag:'輸液',lv:'入門',summary:'はじめての人向け。プライミングから開始まで、輸液ポンプの基本操作を順番に練習する。',
 speed:2,timeout:1800,patient:{label:'60歳 男性',weight:60,dx:'術後（安定）',baseMap:84,baseHr:78,spo2:98},
 lead:`<p>操作の練習用シナリオです。患者さんは安定しています（術後、病棟で経過観察中）。課題を左から順にやってみましょう。わからなければ「ヒントを見る」を押してください。</p>`,
 order:`<div class="rx">ソルアセトF 500 mL　80 mL/h（輸液ポンプ）</div>`,
 steps:[['i_prime','① 滴下筒を満たし、チューブの先まで輸液を満たす（プライミング）'],['i_load','② 輸液セットを装着してドアを閉める'],['i_set','③ 流量 80・予定量 500 を入れる'],['i_start','④ 患者につなぎ、クレンメを開けて開始する'],['i_stop','⑤ 「停止・消音」でいったん止めて再開する'],['trace','⑥ ルートを患者側からたどる']],
 tips:['① 「滴下筒を押す」で滴下筒に1/3〜1/2ほど輸液をためる（空のままだと空気が入る）。クレンメを開けると、重力でチューブに輸液が満ちていく。先端から出たらクレンメを閉じる。',
  '② 輸液ポンプの「ドア：開」を確認 →「輸液セットを装着」→「ドア：開（閉める）」で閉める。ドアを開けたままクレンメを開けるとフリーフローになるので、クレンメは最後。',
  '③ 本体の「流量」キー → 数字 80 を入れて確定。続けて「予定量」キー → 500。入れ違いに注意（500 mL/h で入ってしまう）。',
  '④ 「患者に接続する」でつなぎ、「クレンメ：閉（開ける）」でクレンメを開け、本体の「開始」を押す。動作ランプが緑で点滅し、滴下センサーが反応すれば送液中。',
  '⑤ 本体の「停止・消音」で止まる。もう一度「開始」で再開。アラームのときも、まず「停止・消音」。',
  '⑥ 右の「処置・評価」から「ルートを患者側からたどる」。三方活栓やクレンメの向きが記録に出る。'],
 acts:pumpActs(['trace','site','order']),
 debrief:`<ul><li>輸液ポンプは「プライミング → 装着 → ドアを閉める → 流量・予定量 → 接続 → クレンメを開ける → 開始」。</li><li>プライミングでは、滴下筒を先に満たしてからクレンメを開ける。空のまま開けるとチューブに空気が入る。</li><li>流量と予定量の入れ違いに注意する。</li><li>アラームのときは、まず「停止・消音」。原因は患者側からたどって探す。</li></ul><p>次は「操作練習：シリンジポンプの使い方」へ。</p>`,
 build(ctx){
   const p=ctx.patient,ip=new InfusionPump({patient:p,bag:{name:'ソルアセトF 500 mL',vol:500,size:500},primed:false});ctx.s.ip=ip;
   ip.on(t=>{if(t==='primed'){ctx.mark('i_prime');ctx.log('チューブの先まで輸液が満ちた（プライミング完了）','ok')}if(t==='air')ctx.log('滴下筒が空のままクレンメを開けたので、チューブに空気が入った','bad');if(t==='connectAir')ctx.deduct('air',15,'チューブに空気が残ったまま（プライミング前に）患者につないだ');if(t==='start'){if(ctx.s.iStopped)ctx.mark('i_stop');ctx.log(`輸液ポンプ 開始 ${ip.rate} mL/h・${ip.vtbi} mL`)}if(t==='stop'&&ctx.marks.has('i_start'))ctx.s.iStopped=true;if(t==='freeflow')ctx.deduct('ff',10,'ドアを開けたままクレンメを開け、フリーフローを起こした')});
   const vi=renderInfusion(ip,{label:'ソルアセトF 500 mL'});
   return{nodes:[vi.node],tick:dt=>{ip.tick(dt)},update:r=>{vi.update(r)}};
 },
 check(ctx){const {ip}=ctx.s;
   if(ip.loaded&&!ip.doorOpen)ctx.mark('i_load');
   if(ip.rate===80&&ip.vtbi===500)ctx.mark('i_set');
   if(ip.running&&ip.flowNow>0&&ip.rate===80)ctx.mark('i_start');
   if(ctx.s.traced)ctx.mark('trace');
   if(ctx.marks.size>=6&&!ctx.s.fin){ctx.s.fin=1;ctx.log('すべての課題を達成しました。「終了して評価」で結果を確認できます。','ok')}
 }},
{id:'s0b',title:'操作練習：シリンジポンプの使い方',tag:'シリンジ',lv:'入門',summary:'はじめての人向け。シリンジポンプの基本操作（装着・プライミング・開始）を、順番に練習する。',
 speed:2,timeout:1800,patient:{label:'60歳 男性',weight:60,dx:'術後（安定）',baseMap:84,baseHr:78,spo2:98},
 lead:`<p>操作の練習用シナリオです。患者さんは安定しています（術後、病棟で経過観察中）。課題を左から順にやってみましょう。わからなければ「ヒントを見る」を押してください。</p>`,
 order:`<div class="rx">練習用シリンジ 生食 50 mL　2.0 mL/h（シリンジポンプ）</div>`,
 steps:[['s_set','① シリンジを装着して押子を固定する'],['s_prime','② 接続前に早送りでプライミング'],['s_start','③ 患者につないで 2.0 mL/h で開始'],['trace','④ ルートを患者側からたどる']],
 tips:['① シリンジポンプの「シリンジを装着」→「押子をスライダーに固定」。押子が外れたままだとサイフォニングの原因になる。',
  '② 患者に接続する前に、本体の「早送り ▶▶」を長押し。延長チューブの先端から薬液が出たらプライミング完了。',
  '③ 「患者に接続する」→「流量 設定」で 2.0 → 「開始」。接続後に早送りするとボーラスになる。',
  '④ 右の「処置・評価」から「ルートを患者側からたどる」。三方活栓の向きや押子の固定が記録に出る。'],
 acts:pumpActs(['trace','site','order']),
 debrief:`<ul><li>シリンジポンプは「装着・固定 → 接続前にプライミング → 接続 → 流量 → 開始」。</li><li>接続したまま早送りしない（ボーラスになる）。</li><li>押子は必ずスライダーに固定する（サイフォニングの予防）。</li></ul>`,
 build(ctx){
   const p=ctx.patient,sp=new SyringePump({patient:p,connected:false});ctx.s.sp=sp;let sup=false;
   sp.on(t=>{if(t==='ffbolus')ctx.deduct('ffb',10,'接続したまま早送りした（ボーラス）');if(t==='start')ctx.log(`シリンジポンプ 開始 ${fmt(sp.rate,1)} mL/h`)});
   const vs=renderSyringe(sp,{label:'練習用 生食 50 mL',supply:()=>sup?null:(sup=true,{drug:'生食',label:'練習用 生食 50 mL',size:50,vol:50,primed:false})});
   return{nodes:[vs.node],tick:dt=>{sp.tick(dt)},update:r=>{vs.update(r)}};
 },
 check(ctx){const {sp}=ctx.s;
   if(sp.syringe&&sp.seated)ctx.mark('s_set');
   if(sp.syringe&&sp.syringe.primed&&!sp.connected)ctx.mark('s_prime');
   if(sp.running&&sp.connected&&Math.abs(sp.rate-2)<.05)ctx.mark('s_start');
   if(ctx.s.traced)ctx.mark('trace');
   if(ctx.marks.size>=4&&!ctx.s.fin){ctx.s.fin=1;ctx.log('すべての課題を達成しました。「終了して評価」で結果を確認できます。','ok')}
 }},
{id:'s1',title:'維持輸液をつなぐ',tag:'輸液ポンプ',lv:'基本',summary:'輸液セットの装着から開始まで。流量と予定量の入れ違い、クレンメの扱い。',
 speed:2,timeout:900,patient:{label:'82歳 女性',weight:42,dx:'脱水・食思不振',baseMap:78,baseHr:96,spo2:97},
 lead:`<p>82歳女性。数日前からの食思不振と脱水で入院しました。担当看護師は別の患者に対応中のため、あなたが輸液ポンプで点滴を始めます。</p><p>輸液バッグと輸液セットは準備済み（プライミング済み）で、セットはまだポンプに装着されていません。</p>`,
 order:`<p>点滴の指示：</p><div class="rx">ソルアセトF 500 mL<br>100 mL/h（5時間）</div>`,
 steps:[['check','開始前に指示書と照合する'],['load','輸液セットを装着してドアを閉める'],['rate','流量 100 mL/h を設定'],['vtbi','予定量 500 mL を設定'],['clamp','クレンメを開放する'],['start','正しい設定で送液を始める'],['run','1分間、安定して送液する']],
 ev:[{t:2,msg:'看護師「すみません、隣の患者さんの対応中で……点滴の開始をお願いできますか」'}],acts:pumpActs(['order','site','trace','call']),
 hint:`<ol><li>ドアが開いた状態で、輸液セットを装着する</li><li>ドアを閉める（ドアを開けたままクレンメを開くと…？）</li><li>流量と予定量を入力し、指示書と照合する</li><li>クレンメを開放する</li><li>開始</li></ol><p>「500 mL を 100 mL/h」は、流量＝100、予定量＝500 です。</p>`,
 build(ctx){
   const ip=new InfusionPump({patient:ctx.patient,bag:{name:'ソルアセトF 500 mL',vol:500,size:500}});ctx.s.ip=ip;
   ip.on((t,p)=>{
     if(t==='start'){
       if(ip.rate===500&&ip.vtbi===100){ctx.finish(false,'流量と予定量が入れ違っています。このままでは 500 mL/h で入り、指示の5倍の速さになります。');return}
       if(ip.rate>=300){ctx.finish(false,`流量 ${ip.rate} mL/h で開始しました。指示（100 mL/h）を大きく超える速さです。`);return}
       if(ip.rate===100)ctx.mark('rate');else ctx.deduct('rate',15,`指示と違う流量（${ip.rate} mL/h）で開始した`);
       if(ip.vtbi===500)ctx.mark('vtbi');else ctx.deduct('vtbi',10,`予定量が指示と違う（${ip.vtbi} mL）`);
       if(!ip.clampOpen)ctx.deduct('clampc',10,'クレンメを閉じたまま開始した（下流閉塞の原因）');
     }
     if(t==='freeflow')ctx.deduct('ff',20,'ドアを開けたままクレンメを開放し、フリーフロー（自然落下で全開）を起こした');
     if(t==='occlusion')ctx.log('閉塞アラーム。ポンプより下を見てみましょう','info');
   });
   const v=renderInfusion(ip);
   return{nodes:[v.node],tick:dt=>ip.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const ip=ctx.s.ip;
   if(ip.loaded&&!ip.doorOpen)ctx.mark('load');
   if(ip.clampOpen&&ip.loaded&&!ip.doorOpen)ctx.mark('clamp');
   if(ip.running&&ip.flowNow>0&&ip.rate===100&&ip.vtbi===500){
     ctx.mark('start');ctx.s.run=(ctx.s.run||0)+dt;
     if(ctx.s.run>=60){ctx.mark('run');ctx.finish(true,'指示どおりに維持輸液を始められました。')}
   }else ctx.s.run=0;
 },
 debrief:`<ul><li><b>流量と予定量の入れ違い</b>は、輸液ポンプのインシデントの代表です。「500 を 100 で」と声に出し、流量（mL/h）と予定量（mL）を指差しで確認します。</li>
  <li><b>ドアを開けたままクレンメを開ける</b>とフリーフローになります。ドアの開け閉めは、クレンメを閉じた状態で。</li>
  <li>クレンメはポンプより<b>下（患者側）</b>にあります。閉じたまま開始すると下流閉塞アラームになります。</li>
  <li>前のボトルの<b>積算量が残っていないか</b>も、開始前に確認します。</li></ul>`},

{id:'s2',title:'ノルアドレナリンを始める',tag:'シリンジポンプ',lv:'基本',summary:'γ計算、接続前のプライミング、0.05 γずつの増量。',
 speed:10,timeout:2400,patient:SHOCK,
 lead:`<p>68歳男性、尿路感染による敗血症性ショック。初期輸液を行っても平均血圧（MAP）が 55 mmHg 前後です。中心静脈カテーテルが入っています。</p><p>ノルアドレナリンのシリンジが準備台に届きました。シリンジポンプで開始し、MAP 65 mmHg 以上を目指します。</p><p class="note">時間は10倍速で進みます。</p>`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">ノルアドレナリン 3 mg＋生食 → 計 50 mL（60 µg/mL）<br>0.05 γ で開始。MAP 65 未満なら 0.05 γ ずつ増量（上限 0.3 γ）</div>`,
 steps:[['dc','ハイリスク薬をダブルチェックする'],['set','シリンジを装着し、押子を固定する'],['prime','接続前に早送りで先端まで満たす'],['connect','患者のラインに接続する'],['rate1','0.05 γ（3.0 mL/h）で開始する'],['titrate','MAP を見て 0.1 γ（6.0 mL/h）へ増量'],['goal','MAP 65 以上を2分間維持']],
 ev:[{t:2,msg:'看護師「ノルアドのシリンジ、準備台に置きました。ダブルチェックするときは声をかけてください」'},{c:c=>c.t>420&&!pumpRunning(c),msg:'看護師「先生、血圧まだ50台です。ノルアドまだですか」'}],acts:pumpActs(['dc','site','trace','call']),dcRate:3.0,
 hint:`<p>流量(mL/h) ＝ γ × 体重 × 60 ÷ 濃度<br>0.05 × 60 × 60 ÷ 60 ＝ <b>3.0 mL/h</b></p><p>新しいシリンジにはたるみがあります。患者につなぐ<b>前に</b>、早送りボタンを長押しして先端から薬液が出るまで送りましょう。接続後の早送りはボーラスになります。</p><p>薬の効果が安定するまで数分かかります。上げすぎに注意。</p>`,
 build(ctx){
   const sp=new SyringePump({patient:ctx.patient,connected:false});ctx.s.sp=sp;let supplied=false;
   sp.on((t,p)=>{
     if(t==='primed')ctx.mark('prime');
     if(t==='connect'&&p){if(sp.syringe&&!sp.syringe.primed)ctx.deduct('noprime',10,'プライミング（早送りでのたるみ除去）をせずに接続した → 投与開始が遅れる');ctx.mark('connect')}
     if(t==='ffbolus')ctx.deduct('ffb',20,'患者に接続したまま早送りした ＝ ノルアドレナリンのボーラス投与');
     if(t==='start'){
       if(!ctx.s.started){ctx.s.started=true;
         if(sp.rate>=25){ctx.finish(false,`${fmt(sp.rate)} mL/h（${fmt(sp.gamma,2)} γ）で開始しました。0.05 γ ＝ 3.0 mL/h の約10倍です。`);return}
         if(Math.abs(sp.rate-3)<.05)ctx.mark('rate1');else ctx.deduct('gamma',15,`開始流量が ${fmt(sp.rate)} mL/h（${fmt(sp.gamma,3)} γ）。0.05 γ は 3.0 mL/h`);
       }
       if(!sp.connected)ctx.log('患者に接続されていません。薬液は延長チューブの先から垂れています','bad');
     }
     if(t==='rate'&&ctx.s.started){
       if(p.v>p.old+3.05)ctx.deduct('over',10,`一度に ${fmt(p.old)} → ${fmt(p.v)} mL/h へ増量した（0.05 γ ＝ 3 mL/h ずつ）`);
       if(Math.abs(p.v-6)<.05&&p.old<p.v)ctx.mark('titrate');
     }
   });
   const v=renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',supply:()=>supplied?null:(supplied=true,NAD())});
   const tray=el(`<div class="tray"><h3>準備台</h3><p>調製済み：ノルアドレナリン 3 mg（3 mL）＋生理食塩液 47 mL ＝ 50 mL（60 µg/mL）。延長チューブ付きで、まだ患者にはつないでいません。</p><p>「シリンジを装着」から始めましょう。</p></div>`);
   return{nodes:[v.node,tray],tick:dt=>sp.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const sp=ctx.s.sp,p=ctx.patient;
   if(sp.syringe&&sp.seated)ctx.mark('set');
   if(p.map>92)ctx.deduct('hyper',10,'MAP が 90 mmHg を超えた（過量）');
   if(sp.running&&sp.connected&&sp.stopcock&&p.map>=65){
     ctx.s.g=(ctx.s.g||0)+dt;
     if(ctx.s.g>=120){ctx.mark('goal');ctx.finish(true,`MAP 65 mmHg 以上を2分間維持できました（${fmt(sp.rate)} mL/h ＝ ${fmt(sp.gamma,2)} γ）。`)}
   }else ctx.s.g=0;
 },
 debrief:`<ul><li><b>γ計算</b>：0.05 γ × 60 kg × 60 ÷ 60 µg/mL ＝ 3 mL/h。体重60 kg・この濃度なら「mL/h ÷ 60 ＝ γ」です。</li>
  <li><b>接続前のプライミング</b>をしないと、たるみ（約0.5 mL）を詰める間、3 mL/h なら約10分も薬が入りません。</li>
  <li><b>接続後の早送り</b>はボーラス投与です。カテコラミンでは血圧の急上昇や不整脈の原因になります。</li>
  <li>効果が安定するまで数分かかります。数字だけを追って急に上げると、上がりすぎます。</li></ul>`},

{id:'s3',title:'閉塞アラームが鳴った',tag:'シリンジポンプ',lv:'応用',summary:'ノルアドレナリン投与中の閉塞。圧を逃がしてから解除する。',
 speed:4,timeout:1200,patient:SHOCK,
 lead:`<p>同じ患者。ノルアドレナリン 6.0 mL/h（0.1 γ）で MAP 68 前後を保っていました。</p><p>ポータブルX線撮影のあと、少しずつ血圧が下がってきています。ポンプのほうを見てください。</p>`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">ノルアドレナリン 3 mg/50 mL<br>6.0 mL/h（0.1 γ）で継続中</div><p>目標 MAP 65 mmHg 以上</p>`,
 steps:[['stop','ポンプが止まった状態で対応する'],['release','三方活栓を開ける前に、ライン内の圧を逃がす'],['open','三方活栓を開放する'],['restart','6.0 mL/h で再開する'],['goal','MAP 65 以上に回復させる']],
 ev:[{c:c=>c.s.sp&&c.s.sp.alarm&&c.s.sp.alarm.code==='occ',msg:'看護師「シリンジポンプのアラームが鳴ってます！　X線の後からです」'}],acts:pumpActs(['trace','site','call']),
 hint:`<p>ライン図をよく見てください。閉じているものはありませんか？</p><p>閉塞のあいだ、ポンプが押した薬液はライン内にたまっています。止める → <b>圧を逃がす</b> → 開ける → 再開、の順です。</p>`,
 build(ctx){
   const sp=new SyringePump({patient:ctx.patient,syringe:NAD({vol:32,primed:true}),seated:true,rate:6,running:true,connected:true,stopcock:false,stored:.8,nearWarned:true});
   ctx.s.sp=sp;ctx.patient.setSteady(.05);
   sp.on((t,p)=>{
     if(t==='occlusion')ctx.log('閉塞アラームでポンプが停止','bad');
     if(t==='release'&&p>0&&!sp.stopcock){ctx.mark('release');ctx.mark('stop')}
     if(t==='relbolus'&&p>.15)ctx.deduct('bolus',25,`圧を逃がさずに三方活栓を開けた → ${fmt(p,2)} mL（${Math.round(p*60)} µg）が一気に入った`);
     if(t==='stopcock'&&p.open){if(!sp.running)ctx.mark('stop');ctx.mark('open')}
     if(t==='start'){if(sp.stopcock&&Math.abs(sp.rate-6)<.05)ctx.mark('restart');else if(!sp.stopcock)ctx.log('三方活栓が閉じたままです','bad')}
   });
   const v=renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL'});
   return{nodes:[v.node],tick:dt=>sp.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const sp=ctx.s.sp,p=ctx.patient;
   if(p.map<52)ctx.deduct('low',10,'中断が長引き、MAP が 52 mmHg を下回った');
   if(p.map>95)ctx.deduct('spike',10,'MAP が 95 mmHg を超える急上昇');
   if(sp.running&&sp.stopcock&&sp.connected&&p.map>=65){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=60){ctx.mark('goal');ctx.finish(true,'閉塞を安全に解除し、血圧を戻せました。')}}else ctx.s.g=0;
 },
 debrief:`<ul><li>原因は<b>閉じた三方活栓</b>でした。撮影や体位変換、採血の後は、ルート全体を指でたどって確認します。</li>
  <li>6 mL/h では、閉塞を検知するまで数分かかります。その間、薬は入っておらず、ライン内に圧がたまっています。</li>
  <li><b>圧を逃がしてから開放</b>しないと、たまった薬液（このシナリオでは約1 mL ＝ 60 µg）が一気に入ります。</li>
  <li>圧を逃がすと少したるみが生じるので、再開後すぐには効果が戻りません。血圧の推移を見ながら待ちます。</li></ul>`},

{id:'s4',title:'シリンジを交換する',tag:'シリンジポンプ',lv:'応用',summary:'残量アラームからの交換。中断を短く、たるみを残さず。',
 speed:1,timeout:3600,patient:SHOCK,
 lead:`<p>同じ患者。ノルアドレナリン 6.0 mL/h（0.1 γ）で MAP 68 前後です。残量が少なくなってきました。</p><p>交換用のシリンジ（同じ組成、延長チューブ付き）が準備台に届いています。2台目のポンプはありません。中断をできるだけ短くして交換してください。</p><p class="note">時間は実時間（×1）で進みます。</p>`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">ノルアドレナリン 3 mg/50 mL<br>6.0 mL/h（0.1 γ）で継続</div>`,
 steps:[['ack','残量アラームを確認する'],['prep','新しいシリンジを、接続前にプライミングする'],['swap','中断2分以内で交換する'],['rate','同じ流量 6.0 mL/h で再開する'],['goal','再開後3分間、送液を続ける']],
 ev:[{c:c=>c.s.sp&&c.s.sp.alarm&&c.s.sp.alarm.code==='near',msg:'看護師「ノルアドの残量アラームです。交換用は準備台に届いています」'}],acts:pumpActs(['trace','site','call']),
 hint:`<p>手順の例：</p><ol><li>停止 → 延長チューブを患者のラインから外す</li><li>古いシリンジを外し、新しいシリンジを装着・押子を固定</li><li>早送り長押しで、先端から薬液が出るまでプライミング</li><li>患者に接続 → 流量を確認して開始</li></ol><p>プライミングを省くと、たるみ分だけ薬が入らない時間ができます。</p>`,
 build(ctx){
   const old=NAD({vol:2.9,primed:true});
   const sp=new SyringePump({patient:ctx.patient,syringe:old,seated:true,rate:6,running:true,connected:true,stopcock:true});
   ctx.s.sp=sp;ctx.s.old=old;ctx.patient.setSteady(.1);let supplied=false;
   sp.on((t,p)=>{
     if(t==='alarm'&&p.code==='near')ctx.log('残量アラーム','info');
     if(t==='silence'&&p.code==='near')ctx.mark('ack');
     if(t==='unload'&&p===old&&sp.connected)ctx.deduct('conn',5,'患者につないだまま古いシリンジを外した（逆流・空気混入の恐れ）');
     if(t==='primed'&&sp.syringe!==old)ctx.mark('prep');
     if(t==='connect'&&p&&sp.syringe&&sp.syringe!==old&&!sp.syringe.primed)ctx.deduct('noprime',10,'新しいシリンジをプライミングせずに接続した');
     if(t==='ffbolus')ctx.deduct('ffb',20,'患者に接続したまま早送りした（ボーラス）');
     if(t==='start'&&sp.syringe!==old&&!ctx.s.newStart){
       ctx.s.newStart=ctx.t;const gap=ctx.t-(ctx.s.stopT??ctx.t);
       if(gap<=120)ctx.mark('swap');else ctx.deduct('gap',10,`中断が ${D.mmss(gap)} に及んだ`);
       if(Math.abs(sp.rate-6)<.05)ctx.mark('rate');else ctx.deduct('rate',15,`再開時の流量が ${fmt(sp.rate)} mL/h（指示は 6.0）`);
       ctx.log(`中断時間 ${D.mmss(gap)}`,'info');
     }
   });
   const v=renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',supply:()=>supplied?null:(supplied=true,NAD())});
   const tray=el(`<div class="tray"><h3>準備台</h3><p>交換用シリンジ：ノルアドレナリン 3 mg/50 mL（60 µg/mL）、延長チューブ付き。プライミングはまだしていません。</p><p>古いシリンジを外すと「シリンジを装着」で取り付けられます。</p></div>`);
   return{nodes:[v.node,tray],tick:dt=>sp.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const sp=ctx.s.sp,p=ctx.patient;
   if(ctx.s.stopT==null&&!(sp.running&&sp.syringe===ctx.s.old))ctx.s.stopT=ctx.t;
   if(p.map<60)ctx.deduct('low',10,'交換の前後で MAP が 60 mmHg を下回った');
   if(ctx.s.newStart!=null&&sp.running&&sp.connected&&sp.stopcock&&sp.syringe!==ctx.s.old){
     ctx.s.run=(ctx.s.run||0)+dt;if(ctx.s.run>=180){ctx.mark('goal');ctx.finish(true,'シリンジ交換を完了しました。')}
   }
 },
 debrief:`<ul><li>残量アラームは「交換の準備を始める」合図です。新しいシリンジを先に手元にそろえます。</li>
  <li>ノルアドレナリンは半減期が数分と短く、<b>中断はそのまま血圧低下</b>につながります。</li>
  <li>新しいシリンジは<b>接続前にプライミング</b>。省くと、たるみ分（6 mL/h で約5分）薬が入りません。</li>
  <li>施設によっては、2台目のポンプで新しいシリンジを開始してから古いほうを止める方法をとります。手順を確認しておきましょう。</li></ul>`},

{id:'s5',title:'引き継いだベッドサイドの危険を探す',tag:'輸液・シリンジ',lv:'総合',summary:'前の担当者が準備したままのポンプに、危険が5つある。見つけて直す。',
 speed:1,timeout:300,timeoutMsg:'時間切れです。見つけられなかった危険があります。',hideSteps:true,
 patient:{label:'75歳 男性',weight:60,dx:'敗血症性ショック（肺炎）',baseMap:58,baseHr:112,spo2:93},
 lead:`<p>ICUへの搬送準備中のベッドサイドを引き継ぎました。前の担当者がセットしたままの状態です。</p><p>危険な設定・状態が<b>5つ</b>あります。制限時間5分で、すべて見つけて直してください。</p>`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">① ノルアドレナリン 3 mg/50 mL を 6.0 mL/h（0.1 γ）で開始予定</div><div class="rx">② セファゾリン 1 g／生食 100 mL を 200 mL/h（30分）</div><p>危険を5つ見つけて直す。</p>`,
 steps:[['seat','シリンジの押子がスライダーに固定されていない'],['height','シリンジポンプが患者より60 cm 高い（サイフォニング）'],['ff','輸液ポンプのドアが開いたまま、クレンメが開いている（フリーフロー）'],['swap','輸液ポンプの流量と予定量が入れ違い'],['route','抗菌薬がノルアドレナリンのルートの側管につながっている']],
 ev:[{t:2,msg:'前の担当医「ポンプは全部セットしてあるから、あとは開始するだけ。よろしく」'}],acts:pumpActs(['order','trace','site']),
 hint:`<p>見るところ：シリンジポンプの装着部と高さ、輸液ポンプのドアとクレンメ、輸液ポンプの数字と指示書、抗菌薬がどのルートにつながっているか。</p><p>血圧の変化にも注目してください。</p>`,
 build(ctx){
   const P=ctx.patient;
   const sp=new SyringePump({patient:P,syringe:NAD({vol:40,primed:true}),seated:false,height:60,connected:true,stopcock:true,rate:6});
   const ip=new InfusionPump({patient:P,bag:{name:'セファゾリン 1 g／生食 100 mL',vol:100,size:100},loaded:true,doorOpen:true,clampOpen:true,rate:100,vtbi:200});
   ctx.s.sp=sp;ctx.s.ip=ip;ctx.s.route='side';
   ip.on(t=>{
     if(t==='start'){
       if(ctx.s.route==='side'){ctx.deduct('side',25,'ノルアドレナリンの側管から抗菌薬を流し始めた → ライン内のノルアドレナリンが押し出された');P.give(60)}
       if(!(ip.rate===200&&ip.vtbi===100))ctx.deduct('ipset',10,'流量・予定量を直さずに開始した');
     }
   });
   const vs=renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL'});
   const vi=renderInfusion(ip,{label:'セファゾリン 1 g',lineName:'つながっているルート（下の「接続先」）'});
   const rt=el(`<div class="tray"><h3>抗菌薬の接続先</h3><p class="r-t"></p><button class="btn r-b" type="button"></button></div>`);
   const paint=()=>{const side=ctx.s.route==='side';$('.r-t',rt).textContent=side?'いま：ノルアドレナリンの中心静脈ラインの側管（三方活栓）':'いま：別の末梢静脈ルート（単独）';$('.r-b',rt).textContent=side?'別の末梢ルートにつなぎ替える':'ノルアドレナリンの側管に戻す'};
   $('.r-b',rt).addEventListener('click',()=>{ctx.s.route=ctx.s.route==='side'?'sep':'side';paint()});paint();
   return{nodes:[vs.node,vi.node,rt],tick:dt=>{sp.tick(dt);ip.tick(dt)},update:r=>{vs.update(r);vi.update(r)}};
 },
 check(ctx,dt){
   const {sp,ip}=ctx.s,p=ctx.patient;
   if(sp.seated)ctx.mark('seat');
   if(sp.height===0)ctx.mark('height');
   if(!ip.freeflow&&!(ip.doorOpen&&ip.clampOpen))ctx.mark('ff');
   if(ip.rate===200&&ip.vtbi===100)ctx.mark('swap');
   if(ctx.s.route==='sep')ctx.mark('route');
   if(p.map>95)ctx.deduct('hyper',10,'MAP が 95 mmHg を超えた');
   if(ctx.marks.size>=5){if(ctx.t>180)ctx.deduct('slow',10,'見つけるまでに3分以上かかった');ctx.finish(true,`${D.mmss(ctx.t)} で5つすべて見つけました。`)}
 },
 debrief:`<ul><li><b>押子が固定されていない＋ポンプが高い</b> → サイフォニング。開始前でもノルアドレナリンが勝手に流れ込み、血圧が上がっていきます。</li>
  <li><b>ドア開放＋クレンメ開放</b> → フリーフロー。ドアの開け閉めはクレンメを閉じてから。</li>
  <li><b>200 mL/h で 100 mL</b> が正解。入れ違うと 100 mL/h で 200 mL を入れようとします（30分の指示が2時間に）。</li>
  <li><b>カテコラミンの側管</b>から抗菌薬を流すと、ライン内のカテコラミンが押し出されます。原則、別ルートで。</li>
  <li>引き継ぎのときは「機器ごとに、ポンプ → ライン → 患者」と指でたどる習慣をつけます。</li></ul>`},
{id:'s6',title:'抗菌薬が終わったら',tag:'輸液ポンプ',lv:'基本',summary:'完了アラームからボトル交換、積算クリア、次の輸液の開始まで。',
 speed:2,timeout:1200,patient:{label:'70歳 男性',weight:62,dx:'肺炎',baseMap:80,baseHr:92,spo2:95},
 lead:`<p>70歳男性、肺炎で入院中。セファゾリン 1 g／生食 100 mL を 200 mL/h で投与していて、もうすぐ終わります。</p><p>終わったら、続けて維持輸液に切り替える指示が出ています。新しいボトルはベッドサイドにあります。</p>`,
 order:`<div class="rx">① セファゾリン 1 g／生食 100 mL　200 mL/h（投与中）</div><div class="rx">② 終了後　ソルデム3A 500 mL　80 mL/h</div>`,
 steps:[['ack','完了アラームを確認して止める'],['clamp','クレンメを閉じてからボトルを交換する'],['clear','積算量をクリアする'],['set','流量 80・予定量 500 に設定する'],['start','開始して1分間送液する']],
 ev:[{c:c=>c.s.ip&&c.s.ip.alarm&&c.s.ip.alarm.code==='done',msg:'看護師「抗菌薬、終わったみたいです。次のソルデム、そこにあります」'}],acts:pumpActs(['order','trace','site']),
 hint:`<p>完了したら「停止・消音」。ボトル交換は<b>クレンメを閉じてから</b>。</p><p>積算量が 100 mL のままだと、次の予定量の計算や記録がずれます。「積算クリア」を忘れずに。</p>`,
 build(ctx){
   const ip=new InfusionPump({patient:ctx.patient,bag:{name:'セファゾリン 1 g／生食 100 mL',vol:4,size:100},loaded:true,doorOpen:false,clampOpen:true,rate:200,vtbi:100,infused:96,running:true});ctx.s.ip=ip;
   ip.on((t,p)=>{
     if(t==='done')ctx.log('予定量 完了','info');
     if(t==='silence'&&p.code==='done')ctx.mark('ack');
     if(t==='clear'){if(ctx.s.swapped)ctx.mark('clear');ctx.log('積算クリア')}
     if(t==='freeflow')ctx.deduct('ff',15,'ドアを開けたままクレンメを開けた（フリーフロー）');
     if(t==='start'&&ctx.s.swapped){
       if(ip.rate===80&&ip.vtbi===500)ctx.mark('set');else{ctx.deduct('set',15,`設定が指示と違う（${ip.rate} mL/h・${ip.vtbi} mL）`);if(ip.rate>=300){ctx.finish(false,`流量 ${ip.rate} mL/h で始まりました。`);return}}
       if(!ctx.marks.has('clear'))ctx.deduct('noclear',5,'積算量をクリアせずに開始した');
     }
   });
   const tray=el(`<div class="tray"><h3>新しいボトル</h3><p>ソルデム3A 500 mL（輸液セットは同じものを使う）</p><button class="btn b-sw" type="button">ボトルを差し替える</button></div>`);
   $('.b-sw',tray).addEventListener('click',()=>{
     if(ctx.s.swapped){toast('交換済みです');return}
     if(ip.running){toast('送液中です。先に停止してください');return}
     if(ip.clampOpen)ctx.deduct('swapclamp',15,'クレンメを開けたままボトルを交換した（空気の混入・逆流の恐れ）');else ctx.mark('clamp');
     ip.bag={name:'ソルデム3A 500 mL',vol:500,size:500};ctx.s.swapped=true;$('.b-sw',tray).disabled=true;ctx.log('ボトルをソルデム3A 500 mL に交換','info');
   });
   const v=renderInfusion(ip,{label:'輸液ポンプ'});
   return{nodes:[v.node,tray],tick:dt=>ip.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const ip=ctx.s.ip;
   if(ctx.s.swapped&&ip.running&&ip.flowNow>0&&ip.rate===80&&ip.vtbi===500){ctx.mark('start');ctx.s.r=(ctx.s.r||0)+dt;if(ctx.s.r>=60)ctx.finish(true,'次の輸液に安全に切り替えられました。')}else ctx.s.r=0;
 },
 debrief:`<ul><li>完了アラームは「次の指示を確認する」合図です。</li>
  <li>ボトル交換は<b>クレンメを閉じてから</b>。開けたままだと空気が入ったり、逆流したりします。</li>
  <li><b>積算クリア</b>を忘れると、予定量に早く達したり、投与量の記録を間違えたりします。</li>
  <li>前の輸液と流量・予定量が違うことが多いので、毎回指示書と照合します。</li></ul>`},

{id:'s7',title:'ドパミン 0.3% 製剤を始める',tag:'シリンジポンプ',lv:'基本',summary:'プレフィルドの 0.3% 製剤。体重 50 kg の「1 mL/h ＝ 1 γ」を使う。',
 speed:10,timeout:2400,patient:{label:'84歳 女性',weight:50,dx:'低血圧（心不全）',baseMap:57,baseHr:96,spo2:94},
 lead:`<p>84歳女性、心不全の増悪で血圧が低めです。上級医からドパミンの開始を指示されました。</p><p>薬剤部から 0.3% のプレフィルドシリンジ（150 mg/50 mL）が届いています。</p><p class="note">時間は10倍速です。</p>`,
 order:`<p>体重 <b>50 kg</b></p><div class="rx">ドパミン 0.3%（150 mg/50 mL）<br>3 γ で開始。MAP 65 未満なら 5 γ まで増量</div>`,
 steps:[['dc','ハイリスク薬をダブルチェックする'],['set','シリンジを装着し押子を固定する'],['prime','接続前にプライミングする'],['connect','患者のラインに接続する'],['rate1','3 γ（3.0 mL/h）で開始する'],['titrate','MAP を見て 5 γ（5.0 mL/h）へ'],['goal','MAP 65 以上を2分間保つ']],
 ev:[{t:2,msg:'看護師「ドパミン、0.3% のプレフィルドが届きました。体重は今朝 50 kg でした」'}],acts:pumpActs(['dc','site','trace','call']),dcRate:3.0,
 hint:`<p>0.3% 製剤は 3000 µg/mL。3 γ × 50 kg × 60 ÷ 3000 ＝ <b>3 mL/h</b>。</p><p>体重 50 kg なら「1 mL/h ＝ 1 γ」と覚えておくと速い（体重が違えば換算し直す）。</p>`,
 build(ctx){
   const sp=new SyringePump({patient:ctx.patient,connected:false});ctx.s.sp=sp;let supplied=false;
   sp.on((t,p)=>{
     if(t==='primed')ctx.mark('prime');
     if(t==='connect'&&p){if(sp.syringe&&!sp.syringe.primed)ctx.deduct('noprime',10,'プライミングせずに接続した');ctx.mark('connect')}
     if(t==='ffbolus')ctx.deduct('ffb',20,'接続したまま早送りした（ボーラス）');
     if(t==='start'&&!ctx.s.started){ctx.s.started=true;
       if(sp.rate>=15){ctx.finish(false,`${fmt(sp.rate)} mL/h（${fmt(sp.gamma,1)} γ）で開始しました。3 γ ＝ 3.0 mL/h です。`);return}
       if(Math.abs(sp.rate-3)<.05)ctx.mark('rate1');else ctx.deduct('gamma',15,`開始流量 ${fmt(sp.rate)} mL/h（${fmt(sp.gamma,1)} γ）`)}
     if(t==='rate'&&ctx.s.started){if(p.v>5.05)ctx.deduct('over',10,'指示の上限 5 γ を超えた');if(Math.abs(p.v-5)<.05&&p.old<p.v)ctx.mark('titrate')}
   });
   const mk=()=>({drug:'ドパミン',label:'ドパミン 0.3% 150mg/50mL',conc:3000,pot:.015,size:50,vol:50,primed:false});
   const v=renderSyringe(sp,{label:'ドパミン 0.3%',supply:()=>supplied?null:(supplied=true,mk())});
   const tray=el(`<div class="tray"><h3>準備台</h3><p>ドパミン 0.3% プレフィルドシリンジ（150 mg/50 mL ＝ 3000 µg/mL）、延長チューブ付き。</p></div>`);
   return{nodes:[v.node,tray],tick:dt=>sp.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
   const sp=ctx.s.sp,p=ctx.patient;
   if(sp.syringe&&sp.seated)ctx.mark('set');
   if(sp.running&&sp.connected&&p.map>=65){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=120){ctx.mark('goal');ctx.finish(true,`MAP 65 以上を保てました（${fmt(sp.gamma,1)} γ）。`)}}else ctx.s.g=0;
 },
 debrief:`<ul><li>0.3% 製剤は「体重 50 kg で 1 mL/h ＝ 1 γ」。体重 60 kg なら 1 mL/h ≒ 0.83 γ です。</li>
  <li>プレフィルド製剤でも、<b>接続前のプライミング</b>と<b>接続後の早送り禁止</b>は同じです。</li>
  <li>ドパミンは頻脈・不整脈に注意。昇圧が主目的なら、ノルアドレナリンを選ぶことが多くなっています。</li></ul>`}
];

/* ================= 画面 ================= */
const SCN_P=SCN,LECTURE_P=LECTURE;
const TABS=[['lecture','講義'],['scenario','シナリオ演習'],['free','フリー操作'],['calc','γ計算']];
function progressText(){
  const lec=LECTURE.filter(c=>store.get('lec:'+c.id,false)).length;
  const sc=SCN.filter(s=>store.get('best:'+s.id,null)!=null).length;
  return `講義 ${lec}/${LECTURE.length}・シナリオ ${sc}/${SCN.length} クリア`;
}
function frame(app,tab,M={id:'pump',title:'輸液ポンプ・シリンジポンプ',progress:progressText,tabs:TABS}){
  const n=el(`<div><section class="band" style="padding-bottom:0">
    <div class="mhead"><h1>${esc(M.title)}</h1><span class="pill">${esc(M.progress())}</span></div>
    <nav class="tabs" aria-label="モジュール内の切り替え">${M.tabs.map(([id,l])=>`<a href="#${M.id}${id==='scenario'?'':'-'+id}" ${id===tab?'aria-current="page"':''}>${l}</a>`).join('')}</nav></section>
    <section class="band mbody" style="padding-top:20px"></section></div>`);
  app.appendChild(n);return $('.mbody',n);
}
function scenarioList(body,SCN=SCN_P,mid='pump'){
  /* 人工呼吸器道場と同じ：難易度ごとに並べ、最高点を表示 */
  const ORD=['入門','基本','初級','応用','中級','総合','上級'],lvs=[...new Set(SCN.map(s=>s.lv))].sort((a,b)=>ORD.indexOf(a)-ORD.indexOf(b));
  body.appendChild(el(`<div class="scw"><h2>シナリオ演習</h2><p class="note" style="max-width:66ch">症例を読み、機器の操作と処置で対応します。達成した課題は緑に変わります。迷ったら「ヒントを見る」で手がかりが出ます。アラーム音が鳴るので音量に注意してください。最高点はこの端末に保存されます。</p>
    ${lvs.map(lv=>`<h3 class="cath">${esc(lv)}</h3><div class="sclist">${SCN.filter(s=>s.lv===lv).map(s=>{const b=store.get('best:'+s.id,null);return `<a class="card sc case" href="#${mid}-play-${s.id}">
      <span class="lv">${esc(s.tag)}</span><h3>${esc(s.title)}</h3><p>${esc(s.summary)}</p>
      ${b==null?'':`<span class="best">最高 ${b} 点</span>`}</a>`}).join('')}</div>`).join('')}</div>`));
}
function lectureView(body,LECTURE=LECTURE_P,mid='pump'){
  /* 人工呼吸器道場と同じ講義の形：左に部ごとの目次、1章ずつ表示、章ごとに「この章のポイント」・確認問題・「シナリオで試す」 */
  let cur=Math.max(0,Math.min(LECTURE.length-1,store.get('lecat:'+mid,0)));
  const n=el(`<div class="lec"><button class="tocbtn" type="button" aria-expanded="false"><span class="tb-t"></span><span class="tb-i" aria-hidden="true">▾</span></button><nav class="toc" aria-label="章"></nav><article class="chap"></article></div>`);body.appendChild(n);
  const toc=$('.toc',n),art=$('.chap',n),tb=$('.tocbtn',n);
  const setOpen=o=>{n.classList.toggle('tocopen',o);tb.setAttribute('aria-expanded',o)};
  tb.addEventListener('click',()=>setOpen(!n.classList.contains('tocopen')));
  const paintToc=()=>{let part=null;toc.innerHTML=LECTURE.map((c,i)=>{const h=c.part&&c.part!==part?`<span class="tp">${esc(c.part)}</span>`:'';part=c.part||part;
    return h+`<button type="button" class="tc" data-i="${i}" aria-current="${i===cur}"><span>${i+1}. ${esc(c.title)}</span>${store.get('lec:'+c.id,false)?'<span class="dn">✓</span>':''}</button>`}).join('')};
  const show=(i,scroll=true)=>{
    cur=i;store.set('lecat:'+mid,i);const c=LECTURE[i];
    if(!c.quiz.length)store.set('lec:'+c.id,true);
    art.innerHTML=`<h2>${i+1}. ${esc(c.title)}</h2>${c.html}
      ${c.point?`<div class="box pt"><b>この章のポイント</b><br>${c.point}</div>`:''}
      ${c.try?`<a class="try" href="#${mid}-play-${c.try}">シナリオで試す</a>`:''}
      ${c.quiz.length?`<div class="quizw"><h3>確認問題</h3>${c.quiz.map((q,qi)=>`<div class="quiz" data-q="${qi}"><p class="qt">Q${qi+1}. ${esc(q.q)}</p><div class="opts">${q.o.map((o,oi)=>`<button type="button" data-o="${oi}">${esc(o)}</button>`).join('')}</div><p class="expl" hidden></p></div>`).join('')}</div>`:''}
      <div class="chnav">
        <button class="btn b-prev" type="button" ${i===0?'disabled':''}>← 前の章</button>
        ${i<LECTURE.length-1?`<button class="btn pri b-next" type="button">次の章 →</button>`:`<a class="btn pri" href="#${mid}" style="text-decoration:none;display:inline-flex;align-items:center">シナリオへ</a>`}</div>`;
    $$('.quiz',art).forEach(qz=>{
      const q=c.quiz[+qz.dataset.q];
      qz.addEventListener('click',e=>{
        const b=e.target.closest('[data-o]');if(!b||b.disabled)return;const oi=+b.dataset.o;
        b.classList.add(oi===q.a?'right':'wrong');
        if(D.quizMark)D.quizMark(mid,c,+qz.dataset.q,oi===q.a);
        const ex=$('.expl',qz);ex.hidden=false;ex.textContent=(oi===q.a?'正解。':'不正解。')+(oi===q.a?q.ex:'もう一度考えてみましょう。');
        if(oi===q.a){$$('[data-o]',qz).forEach(x=>x.disabled=true);store.set('lec:'+c.id,true);paintToc()}
      });
    });
    const p=$('.b-prev',art),nx=$('.b-next',art);
    p&&p.addEventListener('click',()=>show(cur-1));nx&&nx.addEventListener('click',()=>show(cur+1));
    paintToc();$('.tb-t',tb).textContent=`${i+1}/${LECTURE.length}　${c.title}`;setOpen(false);if(scroll)window.scrollTo({top:0});
  };
  toc.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)show(+b.dataset.i)});
  show(cur,false);
}
/* フリー操作の並び（人工呼吸器道場と同じ）：上に条件とトラブル、左に機器、右にモニターと記録 */
function freeLayout(n){
  const side=$('.play-side',n),cards=$$(':scope>.card',side),cond=cards.find(c=>/練習の条件/.test(c.textContent));
  if(cond){cond.classList.add('stem','freetop');const h=$('h3',cond);if(h)h.textContent='フリー操作';n.prepend(cond)}
  n.classList.add('free2');
  const dv=$('.dv',n);if(dv){D.freeChips(dv);D.fitHost(dv)}
}
function freeView(body){
  const sim=new D.Sim();let P,sp,ip,vs,vi,mon,logged={};
  const n=el(`<div class="free"><aside class="play-side"><div class="mon-slot"></div>
    <div class="card"><h3>練習の条件</h3><div class="form">
      <label>体重<select class="f-w">${[40,50,60,70,80].map(w=>`<option value="${w}" ${w===60?'selected':''}>${w} kg</option>`).join('')}</select></label>
      <label>シリンジの中身<select class="f-d"><option value="nad3">ノルアドレナリン 3mg/50mL（60 µg/mL）</option><option value="nad5">ノルアドレナリン 5mg/50mL（100 µg/mL）</option><option value="ns">生理食塩液 50mL</option></select></label></div>
      <div class="row" style="margin-top:12px"><div class="spd" role="group" aria-label="時間の速さ">${[1,5,10].map(v=>`<button type="button" data-s="${v}" aria-pressed="${v===1}">×${v}</button>`).join('')}</div><button class="btn b-reset" type="button">リセット</button></div>
      <p class="note">患者は、薬なしで MAP 約55 の敗血症性ショックとして反応します。体重・シリンジを変えたら「リセット」。</p></div>
    <div class="card"><h3>記録</h3><ul class="log"></ul></div></aside><div class="devs dv"></div></div>`);
  body.appendChild(n);freeLayout(n);const mk=D.mobileKit(n,()=>P,[['dev','機器'],['side','モニター・記録']],{sim});
  const log=(m,c='')=>{$('.log',n).prepend(el(`<li><time>${D.mmss(sim.t)}</time><span class="${c}">${esc(m)}</span></li>`))};
  const once=(k,m,c)=>{if(logged[k])return;logged[k]=1;log(m,c)};
  function setup(){
    const w=+$('.f-w',n).value,d=$('.f-d',n).value;logged={};sim.t=0;$('.log',n).innerHTML='';
    P=new D.Patient({label:'練習用患者',weight:w,dx:'敗血症性ショック',baseMap:55,baseHr:118,spo2:95});
    sp=new SyringePump({patient:P,connected:false});
    ip=new InfusionPump({patient:P,bag:{name:'生理食塩液 500 mL',vol:500,size:500},primed:false});
    sp.on((t,p)=>{
      if(t==='alarm')log('シリンジポンプ：'+p.msg+'アラーム','bad');
      if(t==='primed')log('先端まで満たされた（プライミング完了）','ok');
      if(t==='ffbolus')once('ffb','接続中の早送り → ボーラス投与になっています','bad');
      if(t==='relbolus')log(`ライン内にたまった ${fmt(p,2)} mL が一気に入った`,'bad');
      if(t==='siphon')once('si','サイフォニング発生','bad');
      if(t==='start')log(`シリンジポンプ開始 ${fmt(p)} mL/h`+(sp.gamma?`（${fmt(sp.gamma,3)} γ）`:''),'info');
    });
    ip.on((t,p)=>{
      if(t==='alarm')log('輸液ポンプ：'+p.msg+'アラーム','bad');
      if(t==='freeflow')once('ff','フリーフロー発生','bad');
      if(t==='start')log(`輸液ポンプ開始 ${p.rate} mL/h・予定量 ${p.vtbi} mL`,'info');
    });
    const dv=$('.dv',n);dv.innerHTML='';
    vs=renderSyringe(sp,{showGamma:true,label:'練習用',supply:()=>SYR_PRESET[$('.f-d',n).value]()});
    vi=renderInfusion(ip,{label:'生理食塩液 500 mL'});
    dv.appendChild(vs.node);dv.appendChild(vi.node);
    const ms=$('.mon-slot',n);ms.innerHTML='';mon=D.monitor(P,{sim,showDose:true,abp:true});ms.appendChild(mon.node);mon.update(1);
  }
  sim.on(dt=>{sp.tick(dt);ip.tick(dt);P.tick(dt)});
  sim.onRender((t,r)=>{mk.update(r);vs.update(r);vi.update(r);mon.update(r)});
  $('.spd',n).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;sim.speed=+b.dataset.s;$$('.spd button',n).forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $('.b-reset',n).addEventListener('click',setup);
  setup();sim.start();
  return{leave(){sim.stop()}};
}
const CALC=[
  {id:'nad3',n:'ノルアドレナリン 3mg/50mL',mg:3,ml:50,u:'min',g:.1},
  {id:'nad5',n:'ノルアドレナリン 5mg/50mL',mg:5,ml:50,u:'min',g:.1},
  {id:'adr',n:'アドレナリン 3mg/50mL',mg:3,ml:50,u:'min',g:.05},
  {id:'dop',n:'ドパミン 0.3%（150mg/50mL）',mg:150,ml:50,u:'min',g:3},
  {id:'dob',n:'ドブタミン 0.3%（150mg/50mL）',mg:150,ml:50,u:'min',g:3},
  {id:'nic',n:'ニカルジピン 原液（10mg/10mL）',mg:10,ml:10,u:'min',g:1},
  {id:'dex',n:'デクスメデトミジン 200µg/50mL',mg:.2,ml:50,u:'h',g:.4},
  {id:'cus',n:'自分で入力',mg:3,ml:50,u:'min',g:.1}
];
/* 成人の一般的な使い方の目安（施設の指示・添付文書を優先）。st：早見表の段階、start：開始量、max：上限の目安 */
const CALC_USE={
  nad3:'nad',nad5:'nad',
  nad:{st:[.03,.05,.1,.15,.2,.3,.5],start:.05,max:.5,maxL:'追加・見直しの目安',
    use:'敗血症性ショックなど、血管が開いて血圧が下がるショックの第一選択。十分な輸液をしても MAP 65 mmHg 未満のとき。',
    how:'0.05 γ（0.03〜0.1）で開始。MAP 65 以上を目標に、5〜15分ごとに 0.02〜0.05 γ ずつ増やす。',
    up:'0.25〜0.5 γ 前後でも足りなければ、バソプレシンの追加や原因（出血・心機能など）を見直す。',
    warn:'漏れると皮膚が壊死する。末梢から始めるなら太い静脈で短時間にし、早めに CV へ。急に止めない（交換は2台目を準備してから）。'},
  adr:{st:[.01,.02,.05,.1,.15,.2,.3],start:.02,max:.3,maxL:'見直しの目安',
    use:'ノルアドレナリンで足りないショックへの追加、アトロピンが効かない徐脈、筋注に反応しないアナフィラキシー。',
    how:'0.02〜0.05 γ で開始。5〜10分ごとに 0.02〜0.05 γ ずつ増やす。徐脈なら心拍数と血圧を見て調整。',
    up:'0.3 γ を超えるようなら、原因と他の手段（ペーシング、機械的補助など）を検討。',
    warn:'頻脈・不整脈、乳酸の上昇、高血糖。アナフィラキシーの最初の対応は 0.5 mg 筋注（持続静注ではない）。'},
  dop:{st:[2,3,5,7,10,15,20],start:3,max:20,
    use:'アトロピンが効かない症候性徐脈（ペーシングまでのつなぎ）、昇圧・強心。敗血症性ショックでは不整脈が多く、ノルアドレナリンが優先。',
    how:'3〜5 γ で開始。血圧と心拍数を見て、5〜10分ごとに 2〜5 γ ずつ増やす。',
    up:'10 γ を超えると血管収縮が強くなる。20 γ でも足りなければ他の薬へ。',
    warn:'頻脈・不整脈。漏れると組織障害。'},
  dob:{st:[1,2,3,5,7,10,15],start:2,max:15,
    use:'心拍出量が足りないとき（心原性ショック、低灌流のある心不全、敗血症で心機能が落ちたとき）。',
    how:'1〜2 γ で開始。尿量・乳酸・末梢の冷感などの灌流と血圧を見ながら、10〜15分ごとに 1〜2 γ ずつ増やす。通常 2〜10 γ。',
    up:'10〜15 γ でも灌流が改善しなければ、機械的補助を含めて検討。',
    warn:'頻脈・不整脈。血管が開いて血圧が下がることがある（昇圧薬が必要なことも）。'},
  nic:{st:[.5,1,2,3,4,5,6],start:.5,max:6,
    use:'高血圧緊急症、脳出血の降圧、大動脈解離（β遮断薬で心拍数を下げてから併用）。',
    how:'0.5〜1 γ で開始。目標の血圧まで、5〜15分ごとに 0.5〜1 γ ずつ増やす。目標値は病態で決める（下げすぎに注意）。',
    up:'6 γ でも目標に届かなければ、他の降圧薬の併用を検討。',
    warn:'反射性頻脈、頭痛、静脈炎（末梢は太い静脈で、刺入部をこまめに観察）。降圧しすぎによる脳・腎の虚血。'},
  dex:{st:[.1,.2,.3,.4,.5,.6,.7],start:.2,max:.7,
    use:'人工呼吸中や抜管後の鎮静。呼吸抑制が少なく、声をかけると起きる浅い鎮静に向く。',
    how:'0.2〜0.4 µg/kg/h で開始（初期負荷はしないことが多い）。RASS などの鎮静スケールを見て、30分ほどごとに 0.1〜0.2 ずつ調整。',
    up:'0.7 µg/kg/h で足りなければ、鎮痛が足りているかを先に見直し、他の鎮静薬を検討。',
    warn:'徐脈と低血圧。深い鎮静には向かない。'}
};
const useOf=id=>{let u=CALC_USE[id];return typeof u==='string'?CALC_USE[u]:u};
function calcView(body){
  const n=el(`<div><div class="card"><div class="form">
    <label>薬剤<select class="c-p">${CALC.map(c=>`<option value="${c.id}">${esc(c.n)}</option>`).join('')}</select></label>
    <label>薬の量（mg）<input class="c-mg" type="number" inputmode="decimal" step="any" min="0"></label>
    <label>総量（mL）<input class="c-ml" type="number" inputmode="decimal" step="any" min="0"></label>
    <label>単位<select class="c-u"><option value="min">µg/kg/min（γ）</option><option value="h">µg/kg/h</option></select></label>
    <label>体重（kg）<input class="c-w" type="number" inputmode="decimal" step="any" min="0" value="60"></label></div></div>
    <div class="calc-out">
      <div class="card"><h3>投与量 → 流量</h3><label class="form" style="display:block"><span class="note">投与量</span><input class="c-g" type="number" inputmode="decimal" step="any" min="0" style="width:100%;margin-top:4px;font-size:16px;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"></label><p style="margin:12px 0 0"><span class="big o-r">--</span> <span>mL/h</span></p></div>
      <div class="card"><h3>流量 → 投与量</h3><label class="form" style="display:block"><span class="note">流量（mL/h）</span><input class="c-r" type="number" inputmode="decimal" step="any" min="0" value="6" style="width:100%;margin-top:4px;font-size:16px;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"></label><p style="margin:12px 0 0"><span class="big o-g">--</span> <span class="o-gu">γ</span></p></div>
      <div class="card"><h3>濃度と目安</h3><p class="o-c" style="margin:0"></p><p class="o-one" style="margin:6px 0 0"></p></div></div>
    <div class="calc-pair"><div class="card o-use"></div>
    <div class="card c-tab"><h3>早見表</h3><div class="scroll"><table><thead><tr><th>投与量</th><th style="text-align:end">流量 mL/h</th></tr></thead><tbody class="o-t"></tbody></table></div></div></div>
    <p class="note">計算の確認用です。実際の投与は施設の希釈・指示・ダブルチェックに従ってください。</p></div>`);
  body.appendChild(n);const q=s=>$(s,n);
  const load=()=>{const c=CALC.find(x=>x.id===q('.c-p').value);q('.c-mg').value=c.mg;q('.c-ml').value=c.ml;q('.c-u').value=c.u;q('.c-g').value=c.g;calc()};
  function calc(){
    const mg=+q('.c-mg').value,ml=+q('.c-ml').value,w=+q('.c-w').value,u=q('.c-u').value;
    const conc=ml>0?mg*1000/ml:0,f=u==='min'?60:1,unit=u==='min'?'γ':'µg/kg/h';
    const ok=conc>0&&w>0;
    const g=+q('.c-g').value,r=+q('.c-r').value;
    q('.o-r').textContent=ok&&g>=0?fmt(g*w*f/conc,2):'--';
    q('.o-g').textContent=ok&&r>=0?fmt(r*conc/w/f,3):'--';q('.o-gu').textContent=unit;
    q('.o-c').textContent=ok?`濃度 ${fmt(conc,conc<10?2:1)} µg/mL`:'濃度と体重を入力してください';
    q('.o-one').textContent=ok?`1 mL/h ＝ ${fmt(conc/w/f,3)} ${unit}`:'';
    const id=q('.c-p').value,us=useOf(id),base=CALC.find(x=>x.id===id).g;
    const steps=us?us.st:[.25,.5,1,1.5,2,3].map(k=>+(base*k).toPrecision(2));
    q('.o-t').innerHTML=ok?steps.map(s=>`<tr><td>${s} ${unit}${us&&s===us.start?' <span class="pill">開始の目安</span>':''}${us&&s===us.max?` <span class="pill warn">${us.maxL||'上限の目安'}</span>`:''}</td><td style="text-align:end;font-family:'Share Tech Mono',monospace">${fmt(s*w*f/conc,2)}</td></tr>`).join(''):'';
    const ou=q('.o-use');ou.hidden=!us;
    if(us)ou.innerHTML=`<h3>使い方の目安（成人）</h3><dl class="use-dl"><dt>使う場面</dt><dd>${us.use}</dd><dt>開始と増量</dt><dd>${us.how}${ok?`<br><span class="note">この濃度・体重なら、開始の目安 ${us.start} ${unit} ＝ ${fmt(us.start*w*f/conc,2)} mL/h</span>`:''}</dd><dt>足りないとき</dt><dd>${us.up}</dd><dt>注意</dt><dd>${us.warn}</dd></dl><p class="note" style="margin:8px 0 0">一般的な目安です。施設の指示・添付文書・上級医の判断を優先してください。</p>`;
  }
  q('.c-p').addEventListener('change',load);
  $$('input,select',n).forEach(x=>{if(!x.classList.contains('c-p'))x.addEventListener('input',calc)});
  load();
}

D.register({id:'pump',name:'輸液・シリンジポンプ',progress:progressText,
  enter(app,sub){
    if(sub.startsWith('play-')){
      const sc=SCN.find(x=>x.id===sub.slice(5));
      if(sc){
        let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#pump'},onRetry:()=>{r.leave();run()}})};
        run();return{leave(){r&&r.leave()}};
      }
    }
    const tab=TABS.some(t=>t[0]===sub)?sub:'scenario';
    const body=frame(app,tab);
    if(tab==='lecture')lectureView(body);
    else if(tab==='free')return freeView(body);
    else if(tab==='calc')calcView(body);
    else scenarioList(body);
    return null;
  }
});
D.pump={SyringePump,InfusionPump,SCN,LECTURE,renderSyringe,renderInfusion,NAD,PACT,SHOCK};
D.mod={freeLayout,frame,scenarioList,lectureView};
D.ui={wireSvg,btn,key,lamp,tubePath,stopcockSvg,patientSvg,alarmSound,uid:()=>++UID};
})();
