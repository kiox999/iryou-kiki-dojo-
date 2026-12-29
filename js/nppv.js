/* 医療機器道場 — NPPV（マスクの人工呼吸）モジュール
   患者：1コンパートメント肺＋呼吸筋。回路：シングルリム（呼気ポート）＋マスクの漏れ。
   mach() が1呼吸ごとの圧・流量・容量を解き、画面の波形にも、probe() で求める換気量にも同じ式を使う。
   いずれも教育用の簡略モデル。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,clamp,mmss}=D;const U=D.ui,Ox=D.oxygen;const hold=Ox.hold;
const mix=(a,b,k)=>a+(b-a)*k,sm=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};

/* ================= モデル ================= */
const MODE={ST:'S/T',CPAP:'CPAP',T:'T'};
const newSet=o=>Object.assign({mode:'ST',ipap:8,epap:4,rr:15,ti:1.0,rise:2,fio2:40},o);
const newMask=o=>Object.assign({size:'M',tens:3,how:'off',pad:false,shift:0},o);
const FIT=['','指が3本以上入る（ゆるい）','指が2本入る','指が1〜2本入る','指がやっと1本（きつい）','指が入らない（締めすぎ）'];
/* すき間の大きさ。0.45 で漏れ 8 L/min くらい */
function gap(m,need,ipap){
  if(m.how==='off')return 14;
  let a=m.how==='hand'?.8:[0,3.2,1.1,.45,.35,.9][m.tens];
  if(m.size!==need)a+=2.8;a+=2.4*m.shift;
  return a*(1+Math.max(0,ipap-14)*(m.how==='strap'&&m.tens<3?.08:.04));
}
/* 呼吸の1ステップ。z：状態、c：条件 {on,set,gap,lung:{C,R,fl},rrN,pm}。流量は L/s、容量は mL */
const newZ=()=>({V:0,ph:.6,tn:9,insp:false,ti:0,tl:0,pk:0,P:0,Q:0,Vi:0,timed:false,used:true,late:0,n:0,trig:0,tim:0,miss:0,eff:0,vt:0});
function step(z,c,dt){
  const L=c.lung,s=c.set,iv=60/Math.max(3,c.rrN),Tn=Math.min(1,iv*.36);
  z.tn+=dt;if(z.tn>=iv){z.tn-=iv;if(!z.used)z.miss++;z.eff++;z.used=false}
  const pm=z.tn<Tn?c.pm*Math.sin(Math.PI*Math.min(1,z.tn/Tn*.62+.0)):c.pm*.93*Math.exp(-(z.tn-Tn)/.06);
  const leakAt=P=>c.gap*5*Math.sqrt(Math.max(0,P));
  const Pal=z.V/L.C;let ev='';
  z.tl+=dt;
  const base=c.on?s.epap:0;
  if(c.on&&s.mode!=='CPAP'){
    const lk=leakAt(base);
    if(!z.insp){
      // 患者の吸気流（呼気の流れを打ち消して、しきい値を超えたら吸気に切り替わる）
      const need=(2.4+Math.max(0,lk-18)*.09)/60;
      if(s.mode==='ST'&&z.tl>.35+z.ti*.2&&z.Q>need&&z.tn<Tn){z.insp=true;z.timed=false;z.used=true;ev='S'}
      else if(z.tl>=60/s.rr-(z.lastTi||0)){z.insp=true;z.timed=true;z.used=z.used||z.tn<Tn;ev='T'}
      if(z.insp){z.ti=0;z.pk=0;z.Vi=0;z.V0=z.V;z.n++;z.timed?z.tim++:z.trig++}
    }else{
      z.ti+=dt;z.pk=Math.max(z.pk,z.Q);
      const seen=z.Q+Math.max(0,leakAt(s.ipap)-40)*.004;
      const off=(z.timed||s.mode==='T')?z.ti>=s.ti:(z.ti>.25&&seen<z.pk*.25)||z.ti>=2;
      if(off){z.insp=false;z.tl=0;z.lastTi=z.ti;ev='E'}
    }
  }
  const tgt=c.on?(z.insp?Math.max(s.ipap,s.epap):s.epap):0;
  const lk=c.on?leakAt(tgt):0,cap=c.on?clamp(1-Math.max(0,lk-75)/170,.25,1):1;
  z.P+=(tgt*cap-z.P)*(1-Math.exp(-dt/(z.insp?.05*s.rise:.05)));
  const drv=z.P+pm-Pal;
  // 呼気：気道がつぶれる人は、肺胞の圧が fl まで下がると流れが止まる（内因性 PEEP）
  z.Q=drv>=0?drv/L.R:Math.min(0,(Math.max(z.P,L.fl||0)+pm-Pal)/(L.R*1.15));
  z.V=Math.max(0,z.V+z.Q*dt*1000);
  z.leak=lk;z.pm=pm;
  // 1回換気量：吸気流の積分
  if(z.Q>.01){z.vi=(z.vi||0)+z.Q*dt*1000;z.quiet=0}
  else{z.quiet=(z.quiet||0)+dt;if(z.vi>0&&z.quiet>.12){z.vt=z.vi;z.vi=0;ev=ev||'';z.done=z.vt}}
  return ev;
}
/* いまの条件で何呼吸か回して、平均の換気を出す */
function probe(c){
  const z=newZ();z.V=Math.max(c.on?c.set.epap:0,c.lung.fl||0)*c.lung.C;
  const dt=.01,N=2600,W=700;let vts=[],lk=0,pk=0,pmn=0,n0,e0,m0,t0,s0;
  for(let i=0;i<N;i++){step(z,c,dt);if(i===W){n0=z.n;e0=z.eff;m0=z.miss;t0=z.tim;s0=z.trig;vts=[]}
    if(i>=W){if(z.done){if(z.done>40)vts.push(z.done);z.done=0}lk+=z.leak;pmn+=z.P;pk=Math.max(pk,z.P)}else z.done=0}
  const T=(N-W)*dt/60,k=N-W,nb=z.n-n0;
  const sum=vts.reduce((a,b)=>a+b,0);
  return{vts,T,rr:vts.length/T,vt:vts.length?sum/vts.length:0,mv:sum/1000/T,leak:lk/k,pk,pmean:pmn/k,
    timed:nb?(z.tim-t0)/nb:0,miss:!c.lung.fl&&nb>=.75*(z.eff-e0)?0:z.eff-e0?(z.miss-m0)/(z.eff-e0):0,auto:z.V/c.lung.C};
}
const LUNG={
  copd:{vq:.8,C:46,R:14,fl:6,pm0:18.5,vdA:115,vdx:.42,vco2:.2,shunt:.15,grad:40,hco3:35},
  narc:{vq:.8,C:46,R:14,fl:6,pm0:18,vdA:115,vdx:.36,vco2:.2,shunt:.15,grad:40,hco3:37},
  pneu:{C:34,R:15,fl:5,pm0:18,vdA:115,vdx:.46,vco2:.24,shunt:.26,grad:50,hco3:31},
  acpe:{C:38,R:8,fl:0,pm0:15,vdA:115,vdx:.2,vco2:.23,shunt:.34,grad:55,hco3:23}
};
/* D.Patient を NPPV 用に差し替える。n = {lung,set,mask,need,on,bvm,...} */
function install(p,o={}){
  const lung=Object.assign({},LUNG[o.lung||'copd'],o.lungX||{});
  const n={lung,set:newSet(o.set),mask:newMask(o.mask),need:o.need||'M',on:!!o.on,ready:o.ready!==false,prep:null,
    bvm:{has:!!o.bvm,on:false,pace:'mid',two:false},o2:o.o2??.28,o2name:o.o2name||'鼻カニュラ 1 L/min',
    cs:o.co2||70,dis:o.dis??.6,disc:o.disc||0,talk:0,startle:0,gas:0,sec:o.sec||0,wet:0,skin:0,meds:0,pullT:0,pulls:0,onT:0,pr:null,prT:9,kx:'',worsen:o.worsen||0,map0:p.baseMap,hr0:p.baseHr,ev:()=>{}};
  p.niv=n;p.co2=o.co2||70;p.resp.hco3=lung.hco3;p.resp.copd=1;p.fio2=o.fio2??n.o2;
  const linked=()=>n.on&&n.mask.how!=='off';
  n.linked=linked;n.peak=()=>n.set.mode==='CPAP'?n.set.epap:Math.max(n.set.ipap,n.set.epap);
  n.cond=()=>{const k=narcOf(p),L=n.lung,sup=n.pr&&(linked()||n.bvm.on)?clamp(n.pr.vt/(7*p.weight),0,1)*(n.pr.as??1):0;
    n.sup=sup;const dis=n.dis;
    return{on:linked(),set:n.set,gap:gap(n.mask,n.need,n.peak()),
      lung:{C:L.C,R:(L.R*(1-.3*n.meds)+n.sec*14+Math.max(0,(L.obs||0)-(linked()?n.set.epap:6))*(L.obk||3.2)),fl:L.fl*(1-.2*n.meds)*(linked()?1:.4)},
      rrN:mix(17+(L.rrx||13)*dis,9,k),pm:(L.reg?clamp(1+(p.co2-L.reg)*.2,.45,3.2):1)*(L.pf&&linked()?L.pf:mix(L.pm0*(.38+.62*dis)*clamp((p.co2-(L.hco3/.6-16))/16,.12,1),L.pm0*.36,k))}};
  const narcOf=q=>sm(q.niv.cs,84,112);n.narc=()=>narcOf(p);
  const calcSp=()=>{const L=n.lung,mp=linked()?n.set.epap+(n.pr?(n.pr.pmean-n.set.epap)*.5:0):0;
    const PA=Math.max(0,p.fio2*713-p.co2/.8);
    // COPD の低酸素はおもに換気と血流のずれなので、高濃度の酸素ではほとんど消える
    const sh=clamp(L.shunt*(1-(L.vq||0)*clamp((p.fio2-.76)/.12,0,1))+n.sec*.12+n.wet*.15-Math.max(0,mp-2)*(L.shunt*.055)+Math.max(0,-p.adj.sp)*.012-Math.max(0,p.adj.sp)*.006,.02,.9);
    p.sa=(1-sh)*D.sat(Math.max(18,PA-L.grad))+sh*.6;p.spTarget=p.sa*100};
  p.respCalc=calcSp;
  n.vent=()=>{ // いまの肺胞換気量（L/min）
    const L=n.lung;let rr,vt,va,mask=0;
    const vd=v=>L.vdA+(linked()?15:0)+L.vdx*v+Math.max(0,p.spo2-93)*(n.bvm.on&&!linked()?1:4),net=v=>Math.max(v*.1,v-vd(v));
    // BVM：押した分に、患者が吸う力の一部が足される。押さない間の自分の呼吸も残る
    if(n.bvm.on&&!linked()){const c=n.cond(),own=probe(c),pc=n.bvm.pace,f={slow:8,mid:14,fast:30}[pc];p.rrN=c.rrN;
      vt=(n.bvm.two?590:470)*clamp(.6+.4*L.C/46,.6,1.05)*(1-n.sec*.4)*{slow:1.1,mid:1,fast:.7}[pc]+own.vt*(pc==='mid'?.4:.15);
      const rem=Math.max(0,c.rrN-f);rr=f+rem;va=(f*net(vt)+rem*net(own.vt))/1000;
      n.pr={vts:[],rr,vt,mv:(f*vt+rem*own.vt)/1000,leak:0,pk:0,pmean:5,timed:0,miss:0,va,as:Math.min(1,(f/c.rrN)**2)};return va}
    const c=n.cond(),q=n.pr=probe(c);p.rrN=c.rrN;
    va=q.vts.length?q.vts.reduce((a,v)=>a+net(v),0)/q.T/1000:q.rr*net(q.vt)/1000;
    q.va=va;return va};
  p.tick=dt=>{
    p.noise+=((Math.random()-.5)*1.2-p.noise*.08)*Math.min(1,dt);
    if(n.prep!=null&&!n.ready){n.prep-=dt;if(n.prep<=0){n.ready=true;n.ev('ready')}}
    n.prT+=dt;const kx=[n.on,n.mask.how,n.mask.tens,n.mask.size,n.mask.shift>.4,n.bvm.on,n.bvm.pace,n.bvm.two,JSON.stringify(n.set)].join();
    if(n.prT>=5||kx!==n.kx){n.kx=kx;n.prT=0;n.vent()}
    const lk=linked(),q=n.pr,nar=narcOf(p);
    // CO2：産生と肺胞換気のつり合い（無換気なら毎分 2 mmHg ほど上がり、下がるときは体の奥から出てくるぶん遅い）。意識は CO2 に数分遅れてついてくる
    const flx=863*n.lung.vco2-q.va*p.co2;p.co2=clamp(p.co2+flx/(flx>0?85:n.bvm.on&&!lk?60:135*(n.lung.slow||1))*dt/60+n.worsen*dt/60,28,160);
    n.cs+=(p.co2-n.cs)*(1-Math.exp(-dt/200));
    // 酸素
    const f=lk?n.set.fio2/100:n.bvm.on?.9:n.o2;p.fio2+=(f-p.fio2)*(1-Math.exp(-dt/12));
    calcSp();p.spo2+=(p.spTarget-p.spo2)*(1-Math.exp(-dt/22));
    // 呼吸のつらさ
    const dt0=clamp((p.co2-52)/45,0,.6)+(1-(n.sup||0))*.4+(p.spo2<85?.2:0)+n.sec*.2+(n.load||0);n.dis+=(clamp(dt0,0,1)-n.dis)*(1-Math.exp(-dt/90));
    // モニターの呼吸数は胸の動きを数えるので、装置が拾えなかった呼吸も入る
    p.rr+=(Math.max(q.rr||0,n.bvm.on&&!lk?0:p.rrN||0)-p.rr)*(1-Math.exp(-dt/8));
    // 胃に入る空気・痰・皮膚
    if(n.bvm.on&&!lk)n.gas+=dt/60*({slow:.02,mid:.045,fast:.3}[n.bvm.pace]);
    else if(lk&&n.peak()>20)n.gas+=dt/60*(n.peak()-20)*.004;
    if(lk)n.skin+=dt/3600*(n.mask.tens>=4?(n.mask.tens-3)*1.6:.25)*(n.pad||n.mask.pad?.35:1);
    n.meds=n.medsOn?n.meds+(1-n.meds)*(1-Math.exp(-dt/900)):n.meds;
    if(n.mask.how==='strap'&&n.mask.tens<=2)n.mask.shift=Math.min(1,n.mask.shift+dt/1800);
    // マスクの不快。目が覚めてくるころ（CO2 が下がる途中）がいちばん暴れやすい
    n.talk*=Math.exp(-dt/900);n.startle*=Math.exp(-dt/240);
    const wake=nar>.04&&nar<.5?.46:0;
    const dc=lk&&nar<.55?.12+n.startle+(q.leak>45?.22:0)+(n.mask.tens>=5&&n.mask.how==='strap'?.35:n.mask.tens===4?.12:0)+(q.miss>.25?.2:0)+wake+(n.anx||0)-n.talk*.45-(n.mask.how==='hand'?.1:0):0;
    n.disc+=(clamp(dc,0,1)-n.disc)*(1-Math.exp(-dt/45));
    if(lk&&n.disc>.52){n.pullT+=dt;if(n.pullT>60){n.pullT=0;n.pulls++;n.mask.how='off';n.disc=.2;n.ev('pull')}}else n.pullT=Math.max(0,n.pullT-dt*2);
    if(lk)n.onT+=dt;
    // 循環
    const trap=(n.bvm.on&&!lk&&n.bvm.pace==='fast')?14:lk?Math.max(0,q.pmean-13)*1.6:0;
    n.trap=(n.trap||0)+(trap-(n.trap||0))*(1-Math.exp(-dt/60));
    p.baseMap=n.map0-n.trap-(p.spo2<65?14:0);p.baseHr=n.hr0-14*(1-n.dis)+n.disc*14+(p.spo2<70?-25:0);
    p.calc();
    p.histT+=dt;if(p.histT>=5){p.histT=0;p.hist.push(p.map);p.histS.push(p.spo2);if(p.hist.length>240){p.hist.shift();p.histS.shift()}}
  };
  Object.defineProperty(p,'jcs',{configurable:true,get(){const c=n.cs;if(c>=110)return'III-100';if(c>=98)return'II-20';if(c>=88)return'II-10';if(c>=76)return'I-2';if(n.disc>.5)return'I-1（不穏）';return'0'}});
  calcSp();p.spo2=o.spo2??p.spTarget;p.histS=[p.spo2];n.vent();p.rr=n.pr.rr;
  return n;
}
/* 挿管などで NPPV を終えるとき：患者を元のモデルに戻す */
const uninstall=p=>{const n=p.niv;if(!n)return;delete p.tick;delete p.respCalc;delete p.jcs;p.baseMap=n.map0;p.baseHr=n.hr0;p.niv=null;p.calc()};
const E={step,probe,newZ,install,uninstall,LUNG,gap,newSet,newMask};

/* ================= 見た目 ================= */
document.head.appendChild(el(`<style>
.nv-face{position:relative}.nv-lab{display:block;font-size:13px;color:var(--mut);margin:12px 0 0;font-weight:700}
.nv-lab+.ctl{margin-top:4px}.nv-fit{align-self:center;font-size:14px;flex:1 1 9em}
.nv-bvm{margin-top:14px;padding-top:2px;border-top:1px dashed var(--dev2)}
.nv{background:var(--dev);border-color:var(--dev2)}
.nv-body{border-radius:26px 26px 34px 34px;padding:16px 16px 14px;background:linear-gradient(#f1f3f0,#dfe3df 60%,#c7cdc8);box-shadow:inset 0 2px 0 #fff,inset 0 -5px 9px #9aa39c,0 4px 10px rgba(0,0,0,.18)}
.nv-bez{background:#33424b;border-radius:14px;padding:9px;box-shadow:inset 0 2px 5px #18222a}
.nv-scr{background:#0d2740;color:#eaf3fb;border-radius:6px;overflow:hidden}
.nv-top{display:flex;gap:8px;align-items:center;padding:4px 8px;background:#16456e;color:#fff;font-size:13px;min-height:34px}
.nv-top b{font-size:15px;white-space:nowrap}.nv-pw{font-style:normal;font-size:11px;border:1px solid #9fc1df;border-radius:4px;padding:0 5px;flex:none}
.nv-ph{flex:none;width:40px;text-align:center;border-radius:4px;font-size:12px;font-weight:700;line-height:20px;background:#0d2740;color:#9fb8ce}.nv-ph.in{background:#ffd166;color:#2c2000}
.nv-al{flex:1;min-width:0;border-radius:4px;padding:2px 8px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#cfe1f1;font-size:13px}
.nv-al.on{background:#d6322a;color:#fff}.nv-al.note2{background:#dcefff;color:#173a5a}
.nv-num{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:#2b5478;border-bottom:1px solid #2b5478}
.nv-num>div{background:#0f3154;min-width:0;text-align:center;padding:3px 2px 4px}
.nv-num small{display:block;font-size:12px;line-height:1.4;color:#c4d9eb;white-space:nowrap}
.nv-num b,.nv-set b{font:600 24px/1.15 "Share Tech Mono","Zen Kaku Gothic New",monospace}
.nv-num b{color:#fff}.nv-num i,.nv-set i{font-style:normal;font-size:11px;color:#b3cbe0}.nv-num i{margin-left:3px}
.nv-num .bad{background:#8f1f1a}.nv-num .bad small,.nv-num .bad i{color:#ffe0dc}
.nv-cv{display:block;width:100%;height:216px}
.nv-pg{display:none;padding:7px 6px 0;border-top:1px solid #2b5478}.nv[data-page=set] [data-pg=set],.nv[data-page=calc] [data-pg=calc]{display:block}
.nv-set{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
.nv-set>*{background:#1f6096;border:1px solid #5b9bcf;border-radius:5px;min-width:0;min-height:62px;text-align:center;padding:3px 1px;color:#fff;display:flex;flex-direction:column;justify-content:flex-start;align-items:center;font-family:inherit}
.nv-set button{cursor:pointer}.nv-set small{font-size:12px;line-height:1.4;font-weight:700;white-space:nowrap;color:#e3f0fb}.nv-set b{font-size:22px}.nv-set i{line-height:1.2;color:#cfe3f4}
.nv-set button[aria-pressed=true]{outline:3px solid #f0a21c;outline-offset:-1px;background:#fff3cf;color:#12283c}.nv-set button[aria-pressed=true] :is(small,i){color:#4a3a10}.nv-set button.ed b{color:#a34a05}.nv-set button:disabled{opacity:.38}
.nv-set .out{background:none;border:1px dashed #5b9bcf}
.nv-tab{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;padding:6px}
.nv-tab button{min-height:40px;border:1px solid #5b7f9f;border-radius:4px;background:#173a59;color:#cfe1f1;font-size:14px;font-weight:700;padding:0 2px;cursor:pointer}.nv-tab button[aria-pressed=true]{background:#e4edf6;color:#12283c;border-color:#e4edf6}
.nv-ctl{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:12px;margin-top:14px;color:#26343c}
.nv-ctl button{cursor:pointer}.nv-ctl button:disabled{opacity:.45}
.nv-mute{width:54px;min-height:54px;border-radius:12px;border:1px solid #a88a1c;background:linear-gradient(#ffe27a,#efc233);color:#3b2f00;display:grid;place-items:center;padding:4px 0}.nv-mute svg{width:24px;height:24px}.nv-mute span{font-size:11px;font-weight:700}.nv-mute.on{box-shadow:inset 0 2px 5px #8a6d00}
html[data-ui=tablet] .nv-cv{height:var(--cvh,216px)}html[data-ui=tablet] .nv-num{grid-template-columns:repeat(6,minmax(0,1fr))}html[data-ui=tablet] .nv-num small{font-size:11.5px}html[data-ui=tablet] .nv-num b{font-size:22px}html[data-ui=tablet] .nv-num i{font-size:10px;margin-left:2px}
html[data-ui=tablet] .nv-body{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:stretch;max-width:760px;margin:0 auto}
html[data-ui=tablet] .nv-ctl{grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr auto;justify-items:center;margin:0;width:142px}html[data-ui=tablet] .nv-knob{width:136px;height:136px}html[data-ui=tablet] .nv-knob .cp{inset:36px}html[data-ui=tablet] .nv-mute{width:84px;min-height:60px}
.nv-kn{display:grid;justify-items:center;gap:4px}
.nv-knob{position:relative;width:122px;height:122px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fbfcfb,#a9b2ac 72%);box-shadow:0 6px 12px -4px rgba(0,0,0,.5),inset 0 2px 3px #fff;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;outline-offset:4px}
.nv-knob:active{cursor:grabbing}.nv-knob.on{box-shadow:0 0 0 4px #f0a21c,0 6px 12px -4px rgba(0,0,0,.5)}
.nv-knob .rg{position:absolute;inset:6px;border-radius:50%;background:repeating-conic-gradient(#5d6a72 0 6deg,#46535b 6deg 12deg);box-shadow:inset 0 2px 4px rgba(0,0,0,.5)}
.nv-knob .rg i{position:absolute;left:50%;top:5px;width:9px;height:9px;margin-left:-4.5px;border-radius:50%;background:#fff}
.nv-knob .cp{position:absolute;inset:32px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 40% 32%,#fff,#c3cbc5);box-shadow:0 2px 4px rgba(0,0,0,.5);color:#26343c;font-size:13px;font-weight:700;cursor:pointer;transition:transform .08s}
.nv-knob.pr .cp{transform:scale(.92);filter:brightness(.88)}
.nv-kh{font-size:12px;min-height:18px;line-height:1.5;white-space:nowrap}
.nv-pwr{display:grid;justify-items:center;gap:2px;min-width:72px}.nv-pwr button{width:58px;height:58px;border-radius:50%;border:3px solid #8b9690;background:radial-gradient(circle at 50% 35%,#5b6b74,#33424b);color:#dfe8ee;display:grid;place-items:center}.nv-pwr svg{width:30px;height:30px}
.nv-pwr button.on{border-color:#39b56a;color:#8ff0b2;box-shadow:0 0 10px #39b56a88}.nv-pwr span{font-size:12px;font-weight:700;white-space:nowrap}
.nv-prep{padding:34px 18px;text-align:center}.nv-prep p{margin:0 0 12px;color:#dbe9f5;font-size:15px}
.nv-prep .bar{height:8px;border-radius:9px;background:#c3d3e2;overflow:hidden;margin:12px auto 0;max-width:320px}.nv-prep .bar i{display:block;height:100%;background:#2f8f5a}
@media(max-width:420px){.nv-body{padding:11px 10px 12px}.nv-ctl{gap:6px;margin-top:10px}.nv-bez{padding:6px}.nv-num b{font-size:22px}.nv-set b{font-size:20px}.nv-set>*{min-height:58px}.nv-cv{height:180px}.nv-knob{width:112px;height:112px}.nv-knob .cp{inset:29px}.nv-pwr{min-width:64px}}
.nv-pick{display:grid;grid-template-columns:1fr 1fr;gap:26px 12px;margin:14px 0 18px}.nv-pick .q{grid-column:1/-1;margin:0;padding:11px 14px;border-radius:12px;background:#1d3f63;color:#fff;font-weight:700;font-size:18px;text-align:center}
.nv-pick>div{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;padding:14px 12px;border-radius:12px;border:2px solid var(--c);background:var(--panel)}.nv-pick .c1{--c:#2f8f5a}.nv-pick .c2{--c:#3b82d6}
.nv-pick>div::before{content:"";position:absolute;top:-22px;left:50%;margin-left:-8px;border:8px solid transparent;border-top:14px solid var(--c)}.nv-pick small{font-size:13px;color:var(--mut);line-height:1.5}.nv-pick strong{font-size:21px;line-height:1.35;margin:4px 0}.nv-pick span{font-size:15px;line-height:1.7;text-align:left}
@media(max-width:420px){.nv-pick{gap:26px 8px}.nv-pick>div{padding:12px 9px}.nv-pick strong{font-size:18px}.nv-pick span{font-size:14px}}
.chap table+h3{margin-top:22px}.chap h3{margin-bottom:6px}
.dcard .device-nppv{background:url("artwork/nppv.svg") center/contain no-repeat}
</style>`));

/* 患者のイラスト。o = {who:'m'|'b'|'f', eye:0 開く・1 半開き・2 閉じる, dist:0〜1 苦しさ, cy:青い, rise:胸の上がり 0〜3, rr} */
function person(o){
  const id=o.id,low=o.dist>.45||o.cy,src='artwork/face-'+(o.who==='f'?'f':'m')+(low?'-low':'')+'.webp';
  const T=(60/Math.max(8,o.rr||16)).toFixed(2),k=[0,2.5,6,10][o.rise||0];
  const lid=x=>`<g transform="translate(${x} ${low?114:112}) scale(${x<180?1:-1} 1)">
    <path d="M-21 6Q-8 -17 17 -3L18 3Q-1 14 -21 6" fill="url(#${id}skin)" opacity=".97"/>
    <path d="M-20 5Q-4 11 17 2Q-1 ${o.eye===1?1:10} -20 5" fill="#41261d" stroke="#59372a" stroke-width="1.2"/>
    <path d="M-16 0Q-3 -7 12 -3" fill="none" stroke="#8c5541" opacity=".5"/>
  </g>`;
  return `<defs>
    <linearGradient id="${id}skin" x2="0" y2="1"><stop stop-color="#ae7253"/><stop offset=".52" stop-color="#e2b28d"/><stop offset="1" stop-color="#b67d61"/></linearGradient>
    <clipPath id="${id}chest"><rect y="242" width="360" height="100"/></clipPath>
    <image id="${id}pt" href="${src}" width="360" height="360" y="-6"/>
  </defs>
  <use href="#${id}pt"/>
  ${k?`<g clip-path="url(#${id}chest)"><g transform="translate(0 242)"><animateTransform attributeName="transform" additive="sum" type="scale" values="1 1;1 ${1-k/112};1 1" keyTimes="0;.36;1" dur="${T}s" repeatCount="indefinite"/><use href="#${id}pt" y="-242"/></g></g>`:''}
  ${o.eye?lid(148)+lid(212):''}
  ${o.cy?'<ellipse cx="180" cy="187" rx="24" ry="7" fill="#53447e" opacity=".38"/><rect width="360" height="330" fill="#284588" opacity=".12"/>':''}`;
}

function glove(x,y,f){
  return `<g transform="translate(${x} ${y}) scale(${f} 1) rotate(-18) scale(1.17)"><image href="artwork/niv-hand.webp" x="-192" y="-25" width="204" height="137"/></g>`;
}
const SZ={S:'S',M:'M',L:'L'};
/* 患者とマスク */
function renderPt(p,opt={}){
  const n=p.niv,m=n.mask,b=n.bvm,chg=(k,v)=>opt.onChange&&opt.onChange(k,v);
  const root=el(`<div class="dev nvp"><div class="dev-cap"><b>患者とマスク</b><span>${esc(p.label)}</span></div>
    <div class="nv-face"><svg class="devsvg" viewBox="0 0 360 330" role="img" aria-label="患者とマスク"></svg></div>
    ${b.has?`<div class="nv-bvm"><span class="nv-lab">BVM（用手換気）</span><div class="ctl"><button class="chip" type="button" data-b="on"></button>
      <button class="chip" type="button" data-b="one">1人で（片手で密着）</button><button class="chip" type="button" data-b="two">2人で（両手で密着）</button></div>
      <div class="ctl" role="group" aria-label="押す速さ">${[['slow','ゆっくり 8回/分'],['mid','呼吸に合わせて 14回/分'],['fast','速く 30回/分']].map(([k,l])=>`<button class="chip" type="button" data-pace="${k}">${l}</button>`).join('')}</div></div>`:''}
    <span class="nv-lab">NPPV マスク（鼻と口を覆うタイプ）</span>
    <div class="ctl" role="group" aria-label="マスクの当て方">${[['off','外す'],['hand','手で当てる'],['strap','ベルトで固定']].map(([k,l])=>`<button class="chip" type="button" data-how="${k}">${l}</button>`).join('')}</div>
    <div class="ctl" role="group" aria-label="マスクのサイズ">${Object.keys(SZ).map(k=>`<button class="chip" type="button" data-sz="${k}">${k}</button>`).join('')}<button class="chip" type="button" data-a="gauge">ゲージで測る</button></div>
    <div class="ctl"><button class="chip" type="button" data-a="loose">ゆるめる</button><button class="chip" type="button" data-a="tight">締める</button><span class="nv-fit"></span></div>
    <div class="ctl"><button class="chip" type="button" data-a="refit">当て直す</button><button class="chip" type="button" data-a="pad"></button></div>
    <p class="flowtxt nv-st"></p></div>`);
  const svg=$('svg',root),who=/女性/.test(p.label)?'f':/7[79]歳|8\d歳/.test(p.label)?'b':'m',pid='p'+U.uid();
  root.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
    if(d.how&&d.how!==m.how){const was=m.how;m.how=d.how;
      if(d.how!=='off'){if(b.on){b.on=false}if(was==='off')m.shift=0;
        if(n.on&&was==='off')n.startle=Math.max(n.startle,clamp((n.peak()-9)/14,0,.7)*(d.how==='strap'?1:.45)*(1-n.talk*.5))}
      chg('how',d.how)}
    if(d.sz&&d.sz!==m.size){m.size=d.sz;m.shift=0;chg('size',d.sz)}
    if(d.a==='tight'&&m.tens<5){m.tens++;chg('tens',m.tens)}if(d.a==='loose'&&m.tens>1){m.tens--;chg('tens',m.tens)}
    if(d.a==='refit'){m.shift=0;chg('refit')}if(d.a==='pad'){m.pad=!m.pad;chg('pad',m.pad)}
    if(d.a==='gauge')chg('gauge',n.need);
    if(d.b==='on'){b.on=!b.on;if(b.on&&m.how!=='off'){m.how='off'}chg('bvm',b.on)}
    if((d.b==='two'||d.b==='one')&&b.two!==(d.b==='two')){b.two=d.b==='two';chg('two',b.two)}
    if(d.pace&&d.pace!==b.pace){b.pace=d.pace;chg('pace',d.pace)}
    update()});

  const VOM='<path d="M150 186Q180 172 210 186Q220 200 206 207Q180 217 154 207Q140 200 150 186Z" fill="#b4923f" opacity=".82"/>';
  function mask(){
    const k={S:.88,M:1,L:1.16}[m.size],x=180+m.shift*9,y=160+m.shift*5.4;
    // 額の左右から頭頂部を回るフレーム。下側は耳の後ろに隠す。
    const crown=`<defs><linearGradient id="${pid}frame" x2="0" y2="1">
      <stop stop-color="#aab6bf"/><stop offset=".34" stop-color="#f7fcff"/><stop offset="1" stop-color="#b9c8d1"/>
    </linearGradient></defs>`;
    const ears=`<clipPath id="${pid}ears"><path d="M78 145H103L107 183Q90 191 78 163ZM282 145H257L253 183Q270 191 282 163Z"/></clipPath><use href="#${pid}pt" clip-path="url(#${pid}ears)"/>`;
    const band=(side)=>{
      const a=x+side*45*k,b=x+side*59*k,top=y-84*k,bot=y+34*k;
      const sag=(3-m.tens)*4,end=180+side*91;
      const d=`M${a} ${top} Q${end-side*14} ${top+sag} ${end} 122 M${b} ${bot} C${end-side*10} ${bot+sag+6} ${end-side*7} 190 ${end-side*7} 161`;
      const arch=`M${a} ${top+6} C${a+side*7} ${top-26} ${180+side*45} 17 ${180+side*18} -6 `;
      return `<g fill="none">
        <path d="${arch}" stroke="#23242a" stroke-width="19" opacity=".74"/>
        <path d="${arch}" stroke="url(#${pid}frame)" stroke-width="17"/>
        <path d="${arch}" stroke="#fff" stroke-opacity=".38" stroke-width="10"/><path d="${d}" stroke="#201917" stroke-opacity=".34" stroke-width="18" transform="translate(0 2)"/>
        <path d="${d}" stroke="#14151b" stroke-width="16"/><path d="${d}" stroke="#3a3c43" stroke-width="13"/>
        <path d="${d}" stroke="#91a3b2" stroke-dasharray=".5 1.5" stroke-width="12" opacity=".45"/>
        <path d="${d}" stroke="#272931" stroke-width="9"/></g>`;
    };
    const tube=`M${x} ${y+83*k} C${x} ${y+83*k+42} 136 303 72 346`;
    const q=n.pr&&n.linked()?n.pr.leak:0;
    const air=q>30?[-1,1].slice(0,q>55?2:1).map(s=>`<g transform="translate(${x+s*46*k} ${y-7*k}) scale(${s} 1)" stroke="#33caff" stroke-width="3" fill="none" stroke-linecap="round">
      <path d="M0 0q12 -16 24 -15M3 7q17 -11 29 -8"/><animate attributeName="opacity" values="1;.25;1" dur=".9s" repeatCount="indefinite"/></g>`).join(''):'';
    return (m.how==='strap'?crown+band(-1)+band(1)+ears:'')+`
      <g fill="none"><path d="${tube}" stroke="#445566" stroke-width="24" opacity=".3" transform="translate(2 3)"/>
      <path d="${tube}" stroke="#758b9e" stroke-width="22"/><path d="${tube}" stroke="#c5d7df" stroke-width="22" stroke-dasharray="3 1.8"/>
      <path d="${tube}" stroke="white" opacity=".48" stroke-width="9" stroke-dasharray="2 2.8"/></g>
      ${n.vom?VOM:''}
      <g transform="translate(${x} ${y}) scale(${k}) translate(-180 -160)">
      ${m.pad?'<path d="M161 113Q180 101 199 113L196 131Q180 123 164 131Z" fill="#f7d9b1" stroke="#b98d62"/>':''}
      <path d="M180 108C157 110 164 130 135 164Q104 222 180 222Q256 222 225 164C196 130 203 110 180 108Z" fill="#9dc6d9" fill-opacity=".09" stroke="#543220" stroke-width="7" stroke-opacity=".18"/>
      <image href="artwork/niv-mask.webp" x="112" y="60" width="136" height="184"/>
      <rect x="168" y="237" width="24" height="10" rx="2" fill="#93abba" stroke="#657d8f"/><path d="M170 240h20" stroke="#e7f0f3" stroke-width="2"/></g>`
      +(m.how==='hand'?glove(x-38*k,y,1)+glove(x+38*k,y,-1):'')+air;
  }

  function bvmSvg(){
    const period=(60/({slow:8,mid:14,fast:30}[b.pace]||14)).toFixed(2);
    return `<defs>
        <image id="${pid}cushion" href="artwork/bvm-mask.webp" x="123" y="115" width="114" height="112"/>
        <clipPath id="${pid}half"><rect x="122" y="114" width="58.4" height="114"/></clipPath>
      </defs>
      <use href="#${pid}cushion" clip-path="url(#${pid}half)"/>
      <use href="#${pid}cushion" clip-path="url(#${pid}half)" transform="translate(360 0) scale(-1 1)"/>
      ${glove(151,163,1)}${b.two?glove(209,163,-1):''}
      <g transform="translate(180 182) rotate(39)">
        <image href="artwork/bvm-mask.webp" x="-57" y="-67" width="114" height="112" clip-path="url(#${pid}valve)"/>
        <defs><clipPath id="${pid}valve"><circle r="22"/><rect y="-11" width="46" height="22"/></clipPath></defs>
        <g><animateTransform attributeName="transform" type="scale" values="1 1;1 .74;1 1;1 1" keyTimes="0;.18;.42;1" dur="${period}s" repeatCount="indefinite"/>
          <path d="M144 40L188 40L206 145H144Z" fill="#73a8d9"/>
          <image href="artwork/bvm-bag.webp" x="38" y="-61" width="256" height="128"/>
        </g>
      </g>`;
  }
  const o2dev=()=>/リザーバー/.test(n.o2name)?`<path d="M180 121Q193 121 199 136L224 168Q231 182 219 200Q211 216 180 219Q149 216 141 200Q129 182 136 168L161 136Q167 121 180 121Z" fill="#b8e9ec" fill-opacity=".4" stroke="#26304d" stroke-width="3"/><path d="M156 226h48q9 34 0 70h-48q-9-34 0-70z" fill="#dff0e6" fill-opacity=".85" stroke="#26304d" stroke-width="2.6"/><path d="M172 214h16v12h-16z" fill="#cfe2ee" stroke="#26304d"/>`
    :`<g fill="none" stroke-linecap="round"><path d="M0 300C60 300 96 270 110 230C116 200 104 170 91 144Q108 132 130 150C150 166 160 160 172 158M269 144Q252 132 230 150C210 166 200 160 188 158" stroke="#315f58" stroke-width="5"/><path d="M0 300C60 300 96 270 110 230C116 200 104 170 91 144Q108 132 130 150C150 166 160 160 172 158M269 144Q252 132 230 150C210 166 200 160 188 158" stroke="#a1d5bd" stroke-width="3"/></g><rect x="168" y="157" width="24" height="9" rx="4" fill="#cfe9d8" stroke="#7fae8f"/>`;
  // 絵に出す様子：目、苦しさ、顔色、胸の上がり（1回換気量に合わせる）
  const look3=()=>{const v=(n.pr?n.pr.vt:0)/p.weight,eye=n.cs>98?2:n.cs>86?1:0;return{eye,dist:eye===2?0:Math.round(Math.max(n.dis*.95,n.linked()&&n.disc>.45?.9:0)*3)/3,cy:p.spo2<84,rise:v<2.5?0:v<4.5?1:v<6.5?2:3,rr:Math.round(p.rr/4)*4}};
  let sig='';
  function draw(){
    let g=person({who,id:pid,...look3()});
    if(n.vom&&m.how==='off')g+=VOM;
    if(m.how!=='off')g+=mask();
    else if(b.on)g+=bvmSvg();else g+=o2dev();
    svg.innerHTML=g;
  }
  function update(){
    const lk=n.pr&&n.linked()?n.pr.leak:0,s=[m.how,m.size,m.tens,m.pad,Math.round(m.shift*4),b.on,b.two,b.pace,JSON.stringify(look3()),lk>55?2:lk>30?1:0,!!n.vom].join();
    if(s!==sig){sig=s;draw();
      $$('[data-how]',root).forEach(x=>x.setAttribute('aria-pressed',x.dataset.how===m.how));$$('[data-sz]',root).forEach(x=>x.setAttribute('aria-pressed',x.dataset.sz===m.size));
      $$('[data-pace]',root).forEach(x=>x.setAttribute('aria-pressed',x.dataset.pace===b.pace));
      $('.nv-fit',root).textContent=FIT[m.tens];$('[data-a=pad]',root).textContent=m.pad?'鼻の保護材：あり（はがす）':'鼻に保護材を貼る';
      if(b.has){$('[data-b=on]',root).textContent=b.on?'BVM を止める':'BVM で換気する';$('[data-b=on]',root).setAttribute('aria-pressed',b.on);$('[data-b=two]',root).setAttribute('aria-pressed',b.two);$('[data-b=one]',root).setAttribute('aria-pressed',!b.two)}
    }
    const t=n.vom?'吐いた。口の中に吐物がある。':m.how==='off'?(b.on?'BVM で換気している（酸素 10 L/min 以上）。':`${n.o2name}。`):!n.on?'マスクを当てたが、装置はまだ動いていない。':m.how==='hand'?'マスクを手で当てている。':'マスクをベルトで固定している。';
    const x=lk>55?'横から大きく漏れている。':lk>30?'目のほうに漏れている。':'';
    const st=$('.nv-st',root),tx=t+x+(n.disc>.5&&n.linked()?'手でマスクを外そうとしている。':'');if(st.textContent!==tx)st.textContent=tx;
  }
  update();return{node:root,update};
}

/* NPPV の装置（据え置きの小型機。特定の製品の再現ではない） */
const SETS=[['mode','モード','',null],['ipap','IPAP','cmH₂O',[4,30,1]],['epap','EPAP','cmH₂O',[3,15,1]],['rr','回数','回/分',[4,30,1]],['ti','吸気時間','秒',[.6,2,.1]],['rise','立ち上がり','',[1,5,1]],['fio2','FiO₂','%',[21,100,1]]];
const showV=(k,v)=>k==='mode'?MODE[v]:k==='ti'?fmt(v,1):String(v);
const setName=(k,mode)=>k==='epap'&&mode==='CPAP'?'CPAP':SETS.find(x=>x[0]===k)[1];
const CALC=[['sex','性別',''],['h','身長','cm',[130,195,1]],['k','目標','mL/kg',[5,10,1]],['f','呼吸数','回/分',[8,35,1]]];
function renderDev(p,opt={}){
  const n=p.niv,s=n.set,chg=(k,v,o)=>opt.onChange&&opt.onChange(k,v,o);
  const root=el(`<div class="dev nv"><div class="dev-cap"><b>NPPV 装置</b><span>二相性の陽圧・酸素ブレンダー付き</span></div>
    <div class="nv-body"><div class="nv-bez"><div class="nv-scr">
      <div class="nv-top"><b class="nv-mode"></b><span class="nv-ph" aria-hidden="true">呼気</span><span class="nv-al" role="status"></span><i class="nv-pw">AC</i></div>
      <div class="nv-prep" hidden><p></p><button class="btn pri" type="button">回路を組んで準備する</button><div class="bar" hidden><i style="width:0"></i></div></div>
      <div class="nv-run">
        <div class="nv-num">${[['rr','呼吸数','回/分'],['vt','1回換気量','mL'],['mv','分時換気量','L/分'],['pk','最高圧','cmH₂O'],['lk','リーク','L/分'],['sp','自発','%']].map(([k,l,u])=>`<div data-n="${k}"><small>${l}</small><b>--</b><i>${u}</i></div>`).join('')}</div>
        <canvas class="nv-cv" role="img" aria-label="圧・流量・換気量の波形"></canvas>
        <div class="nv-pg" data-pg="set"><div class="nv-set">${SETS.map(([k,l,u])=>`<button type="button" data-s="${k}"><small>${l}</small><b></b><i>${u}</i></button>`).join('')}<div class="out"><small>PS（差）</small><b class="c-ps"></b><i>cmH₂O</i></div></div></div>
        <div class="nv-pg" data-pg="calc"><div class="nv-set">${CALC.map(([k,l,u])=>`<button type="button" data-c="${k}"><small>${l}</small><b></b><i>${u}</i></button>`).join('')}<div class="out"><small>理想体重</small><b class="c-w"></b><i>kg</i></div><div class="out"><small>1回換気量</small><b class="c-v"></b><i>mL</i></div><div class="out"><small>分時換気量</small><b class="c-m"></b><i>L/分</i></div></div></div>
        <div class="nv-tab" role="group" aria-label="画面の切り替え">${[['set','設定'],['calc','換気量計算']].map(([k,l])=>`<button type="button" data-p="${k}">${l}</button>`).join('')}</div>
      </div></div></div>
      <div class="nv-ctl"><button class="nv-mute" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.6 1.6H4.4zM10 20.5h4M4 4l16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>消音</span></button>
        <div class="nv-kn"><div class="nv-knob" role="slider" tabindex="0" aria-label="つまみ（回して変え、真ん中を押して決定）" aria-valuetext=""><div class="rg"><i></i></div><div class="cp">押す</div></div><span class="nv-kh"></span></div>
        <div class="nv-pwr"><button class="k-start" type="button" aria-label="スタート・ストップ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v8M7.3 6.6a7.2 7.2 0 1 0 9.4 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button><span>スタート</span></div></div></div></div>`);
  const cv=$('canvas',root),kn=$('.nv-knob',root),cp=$('.cp',kn);let W=0,H=0,cur=null,val=null,page='set',cc=null,stopT=0;
  const calc={sex:/女/.test(p.label)?'女':'男',h:p.height||160,k:7,f:20};
  const fit=()=>{const r=cv.getBoundingClientRect(),d=window.devicePixelRatio||1;if(!r.width)return;W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;cv.getContext('2d').setTransform(d,0,0,d,0,0)};
  if(window.ResizeObserver)new ResizeObserver(fit).observe(cv);
  const R=25,N=300,B={p:new Float32Array(N),f:new Float32Array(N),v:new Float32Array(N),k:new Array(N).fill(''),i:0};let z=newZ(),acc=0,mute=0,al={},ab=0,shown=1;
  const keys=()=>{SETS.forEach(([k,l])=>{const b=$(`[data-s=${k}]`,root),on=cur===k;$('small',b).textContent=setName(k,s.mode);$('b',b).textContent=showV(k,on?val:s[k]);b.classList.toggle('ed',on&&val!==s[k]);b.setAttribute('aria-pressed',on);b.disabled=s.mode==='CPAP'&&['ipap','rr','ti','rise'].includes(k)});$('.c-ps',root).textContent=s.mode==='CPAP'?'--':Math.max(0,(cur==='ipap'?val:s.ipap)-(cur==='epap'?val:s.epap))};
  const pbw=()=>Math.max(30,(calc.sex==='男'?50:45.5)+.91*(calc.h-152.4));
  const view=()=>{root.dataset.page=page;$$('[data-p]',root).forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===page));keys();
    CALC.forEach(([k])=>{const b=$(`[data-c=${k}]`,root);$('b',b).textContent=calc[k];b.setAttribute('aria-pressed',cc===k)});const w=pbw();$('.c-w',root).textContent=fmt(w,1);$('.c-v',root).textContent=Math.round(w*calc.k/5)*5;
    $('.c-m',root).textContent=fmt(w*calc.k*calc.f/1000,1);
    const act=page==='set'&&cur!=null||page==='calc'&&cc!=null;kn.classList.toggle('on',act);kn.setAttribute('aria-valuetext',page==='set'&&cur!=null?setName(cur,s.mode)+' '+showV(cur,val):page==='calc'&&cc?String(calc[cc]):'');hint(act?(page==='set'?'回す → 押して決定':'回して変える'):'項目をタッチ')};
  const hint=x=>{const h=$('.nv-kh',root);if(h.textContent!==x)h.textContent=x};
  const go=k=>{page=k;cur=null;cc=null;view()};
  const step1=d=>{if(page==='calc'&&cc){if(cc==='sex')calc.sex=calc.sex==='男'?'女':'男';else{const r=CALC.find(x=>x[0]===cc)[3];calc[cc]=clamp(calc[cc]+d*r[2],r[0],r[1])}view();return}
    if(cur==null)return;if(cur==='mode'){const M=Object.keys(MODE);val=M[(M.indexOf(val)+d+M.length)%M.length]}else{const r=SETS.find(x=>x[0]===cur)[3];val=clamp(Math.round((val+r[2]*d)*10)/10,r[0],r[1])}view()};
  /* つまみ：外側をなぞって回す、真ん中を押して決定（人工呼吸器道場と同じ操作） */
  const push=()=>{if(page==='calc'){cc=null;view();return}
    if(cur==null){hint('項目をタッチ');return}
    let v=val;const old=s[cur],k=cur;
    if(k==='ipap')v=Math.max(v,s.epap);if(k==='epap'){if(s.mode==='CPAP')s.ipap=Math.max(s.ipap,v);else v=Math.min(v,s.ipap)}
    if(v!==old){const was=n.peak();s[k]=v;if(n.peak()-was>4&&n.linked())n.startle=Math.min(.7,n.startle+.15);chg('set',k,{v,old})}cur=null;view()};
  let deg=0;const rot=d=>{deg+=d*18;$('.rg',kn).style.transform=`rotate(${deg}deg)`;if(page==='set'&&cur!=null||page==='calc'&&cc){step1(d);D.beep(1500,.012,.015)}else hint('先に項目をタッチ')};
  let drag=null,turned=0,cap=false;
  const ang=e=>{const r=kn.getBoundingClientRect();return Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2))*180/Math.PI};
  const inCap=e=>{const r=cp.getBoundingClientRect();return Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2))<=r.width/2+2};
  kn.addEventListener('pointerdown',e=>{e.preventDefault();kn.focus({preventScroll:true});try{kn.setPointerCapture(e.pointerId)}catch(x){}if(inCap(e)){cap=true;drag=null;kn.classList.add('pr')}else{cap=false;drag=ang(e);turned=0}});
  kn.addEventListener('pointermove',e=>{if(drag==null)return;const a=ang(e);let d=a-drag;if(d>180)d-=360;if(d<-180)d+=360;drag=a;turned+=d;while(turned>=18){turned-=18;rot(1)}while(turned<=-18){turned+=18;rot(-1)}});
  kn.addEventListener('pointerup',e=>{if(cap&&inCap(e))push();cap=false;drag=null;kn.classList.remove('pr')});
  kn.addEventListener('pointercancel',()=>{cap=false;drag=null;kn.classList.remove('pr')});
  kn.addEventListener('wheel',e=>{e.preventDefault();rot(e.deltaY<0?1:-1)},{passive:false});
  kn.addEventListener('keydown',e=>{const k=e.key;if(k==='ArrowUp'||k==='ArrowRight')rot(1);else if(k==='ArrowDown'||k==='ArrowLeft')rot(-1);else if(k==='Enter'||k===' ')push();else if(k==='Escape'){cur=null;cc=null;view()}else return;e.preventDefault()});
  root.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
    if(d.p){go(d.p);return}
    if(d.c){cc=cc===d.c?null:d.c;view();return}
    if(d.s){if(cur===d.s)cur=null;else{cur=d.s;val=s[cur]}view();return}
    if(t.classList.contains('nv-mute')){mute=Date.now()+120000;shown=9;return}
    if(t.classList.contains('k-start')){
      if(!n.ready)return;
      if(!n.on){n.on=true;stopT=0;if(n.mask.how!=='off')n.startle=Math.max(n.startle,clamp((n.peak()-9)/14,0,.7)*(n.mask.how==='strap'?1:.45)*(1-n.talk*.5));chg('power',true)}
      else if(Date.now()-stopT<5000){n.on=false;stopT=0;chg('power',false)}else stopT=Date.now();
      shown=9;return}
    if(t.closest('.nv-prep'))chg('prep');
  });
  function draw(){
    if(!W)fit();if(!W)return;const c=cv.getContext('2d');c.fillStyle='#07131f';c.fillRect(0,0,W,H);
    const L0=30,B0=15,X=i=>L0+(W-L0-4)*i/(N-1),F='"Zen Kaku Gothic New",sans-serif',h=(H-B0)/3;
    const lane=[['圧',B.p,0,Math.max(20,Math.ceil((Math.max(s.ipap,s.epap)+4)/10)*10),'#ffd166'],['流量',B.f,-80,80,'#5fe0a4'],['換気量',B.v,0,800,'#7cc4ff']];
    c.font='10px '+F;c.textAlign='center';c.lineWidth=1;for(let x=0;x<=12;x+=2){const px=X(x*R);c.strokeStyle='#17324a';c.beginPath();c.moveTo(px,0);c.lineTo(px,H-B0);c.stroke();c.fillStyle='#9db6cb';c.fillText(x===12?'12秒':String(x),Math.min(px,W-13),H-4)}
    lane.forEach(([l,b,lo,hi,col],j)=>{const y0=j*h,z0=lo<0?0:lo,Y=v=>y0+h-4-(clamp(v,lo,hi)-lo)/(hi-lo)*(h-20);
      if(j){c.strokeStyle='#2b5478';c.beginPath();c.moveTo(0,y0);c.lineTo(W,y0);c.stroke()}
      c.strokeStyle='#3b5a75';c.beginPath();c.moveTo(L0,Y(z0));c.lineTo(W,Y(z0));c.stroke();
      c.font='10px '+F;c.fillStyle='#9db6cb';c.textAlign='right';c.fillText(String(hi),L0-4,Y(hi)+4);c.fillText(String(lo),L0-4,Y(lo)+1);
      c.fillStyle=col;c.globalAlpha=.28;for(let i=0;i<N-1;i++){if((i-B.i+N)%N<6||(i+1-B.i+N)%N<6)continue;c.beginPath();c.moveTo(X(i),Y(z0));c.lineTo(X(i),Y(b[i]));c.lineTo(X(i+1)+.4,Y(b[i+1]));c.lineTo(X(i+1)+.4,Y(z0));c.fill()}c.globalAlpha=1;
      c.strokeStyle=col;c.lineWidth=1.8;c.beginPath();let pen=0;for(let i=0;i<N;i++){if((i-B.i+N)%N<6){pen=0;continue}pen?c.lineTo(X(i),Y(b[i])):c.moveTo(X(i),Y(b[i]));pen=1}c.stroke();c.lineWidth=1;
      c.font='bold 11px '+F;c.textAlign='left';c.fillStyle=col;c.fillText(l,L0+4,y0+12);
      if(!j){c.textAlign='center';c.font='bold 12px "Share Tech Mono",monospace';for(let i=0;i<N;i++)if(B.k[i]&&X(i)>L0+26&&X(i)<W-10){c.fillStyle=B.k[i]==='S'?'#5fe0a4':'#ff9f6b';c.fillText(B.k[i],X(i)+4,y0+12)}}});
    if(n.on){c.strokeStyle='#dbe9f5';c.globalAlpha=.7;c.beginPath();c.moveTo(X(B.i),0);c.lineTo(X(B.i),H-B0);c.stroke();c.globalAlpha=1}
    const m=!n.on?'待機中':!n.linked()?'マスクが外れている':'';if(m){c.fillStyle='rgba(7,19,31,.72)';c.fillRect(0,0,W,H);c.fillStyle='#eaf3fb';c.textAlign='center';c.font='bold 16px '+F;c.fillText(m,W/2,H/2+5)}
  }
  function alarms(rdt){
    const q=n.pr||{},L=[],lk=n.linked();
    if(n.on&&!lk)L.push(['off','回路外れ・低圧']);
    if(lk){if(q.leak>55)L.push(['leak','リーク大']);if(q.vt*(q.vts.length?1:0)<p.weight*4.5)L.push(['vt','低換気量']);if(q.rr>32)L.push(['rr','頻呼吸'])}
    const on=new Set(L.map(x=>x[0]));Object.keys(al).forEach(k=>{if(!on.has(k))delete al[k]});L.forEach(([k])=>al[k]=(al[k]||0)+rdt);
    const A=L.filter(([k])=>al[k]>(k==='off'?2:8)),a=$('.nv-al',root),quiet=mute>Date.now();
    a.classList.toggle('on',!!A.length);root.classList.toggle('al-in',!!A.length);a.classList.toggle('al-on',!!A.length);
    const back=lk&&!A.length&&s.mode!=='CPAP'&&q.timed>.7;a.classList.toggle('note2',!!back);
    a.textContent=A.length?A.map(x=>x[1]).join('・')+(quiet?'（消音中）':''):back?(s.mode==='T'?'時間で送っています':'自発が弱い：バックアップで換気中'):n.on?'アラームなし':'';
    if(A.length&&!quiet&&rdt>0){ab-=rdt;if(ab<=0){D.beep(A[0][0]==='off'?1050:880,.16,.04);ab=1.6}}
  }
  function update(rdt){
    rdt=rdt||0;const prep=$('.nv-prep',root);prep.hidden=n.ready;$('.nv-run',root).hidden=!n.ready;
    if(!n.ready){const g=n.prep!=null;$('p',prep).textContent=g?'回路とマスクをつなぎ、電源と酸素を確認しています…':'装置はベッドサイドにあります。回路とマスクはまだつないでいません。';$('button',prep).hidden=g;$('.bar',prep).hidden=!g;if(g)$('.bar i',prep).style.width=(100*(1-n.prep/n.prepT)).toFixed(0)+'%'}
    const ks=$('.k-start',root),ask=n.on&&Date.now()-stopT<5000;ks.disabled=!n.ready;ks.classList.toggle('on',n.on);const kt=ask?'もう一度で停止':n.on?'運転中':'スタート',ke=ks.nextElementSibling;if(ke.textContent!==kt)ke.textContent=kt;
    if(n.ready){
      if(rdt>0&&n.on){const c=n.cond(),h=1/R/8;if(z.warm!==c.on){z.warm=c.on;if(c.on)for(let i=0;i<1200;i++){const q0=z.Q;step(z,c,.01);if(q0<=.01&&z.Q>.01)z.b0=z.V}}acc+=Math.min(rdt,.25);while(acc>=1/R){acc-=1/R;let k='';for(let i=0;i<8;i++){const q0=z.Q,ev=step(z,c,h);if(ev==='S'||ev==='T')k=ev;if(q0<=.01&&z.Q>.01)z.b0=z.V}
        const lk=n.linked(),i=B.i;B.p[i]=z.P;B.f[i]=lk?z.Q*60:0;B.v[i]=lk?Math.max(0,z.V-(z.b0||0)):0;B.k[i]=k;B.i=(i+1)%N}}
      draw();const pi=n.on&&n.linked()&&(s.mode==='CPAP'?z.Q>.05:z.insp),ph=$('.nv-ph',root);if(ph.classList.contains('in')!==!!pi){ph.classList.toggle('in',!!pi);ph.textContent=pi?'吸気':'呼気'}shown+=rdt;
      if(shown>.4){alarms(Math.min(1,shown));shown=0;const q=n.pr,lk=n.linked(),set=(k,v,bad)=>{const d=$(`[data-n=${k}]`,root);$('b',d).textContent=v;d.classList.toggle('bad',!!bad)};
        set('vt',lk?Math.round(q.vt/5)*5:'--',lk&&q.vt<p.weight*5.5);set('rr',lk?Math.round(q.rr):'--',lk&&q.rr>30);set('mv',lk?fmt(q.mv,1):'--');set('lk',lk?Math.round(q.leak):n.on?'>99':'--',lk?q.leak>40:n.on);set('pk',lk?Math.round(q.pk):'--');set('sp',lk?(s.mode==='CPAP'?'--':Math.round((1-q.timed)*100)):'--');
        $('.nv-mode',root).textContent=MODE[s.mode];$('.nv-mute',root).classList.toggle('on',mute>Date.now());
        keys()}
    }else alarms(0);
  }
  view();update(0);return{node:root,update};
}

/* ================= 講義 ================= */
const FIG_P=`<svg class="fig" viewBox="0 0 560 210" role="img" aria-label="IPAPとEPAPの圧の波形。差がプレッシャーサポート"><path d="M46 176H540M46 176V16" stroke="var(--mut)" fill="none"/>
  <path d="M46 148H96C104 148 104 52 114 52H186C194 52 194 148 202 148H286C294 148 294 52 304 52H376C384 52 384 148 392 148H540" fill="none" stroke="var(--pri)" stroke-width="3.5"/>
  <path d="M46 52H440M46 148H440" stroke="var(--line)" stroke-dasharray="4 5"/><text x="8" y="57" font-size="14" fill="var(--ink)">IPAP</text><text x="8" y="152" font-size="14" fill="var(--ink)">EPAP</text>
  <path d="M420 56V144M415 63l5-8 5 8M415 137l5 8 5-8" stroke="var(--alarm)" stroke-width="2" fill="none"/><text x="432" y="92" font-size="14" fill="var(--alarm)">差＝PS</text><text x="432" y="112" font-size="13" fill="var(--alarm)">換気を助ける</text>
  <text x="432" y="168" font-size="13" fill="var(--ink)">PEEP の役目</text><text x="150" y="40" font-size="13" text-anchor="middle" fill="var(--ink)">吸う</text><text x="246" y="138" font-size="13" text-anchor="middle" fill="var(--ink)">吐く</text><text x="290" y="200" font-size="13" text-anchor="middle" fill="var(--mut)">時間</text></svg>`;
const LECTURE=[
{id:'n-what',part:'基礎',try:'n0',title:'NPPV のしくみ',point:'IPAP と EPAP の<b>差（PS）</b>が換気を助け、CO₂ を下げる。EPAP は PEEP の役目。<br>バックアップ回数があるのは <b>S/T</b>。',html:`
  <p>NPPV（非侵襲的陽圧換気）は、挿管せずにマスクで陽圧をかけて換気を助けます。</p>${FIG_P}
  <table class="stack"><thead><tr><th>設定</th><th>はたらき</th></tr></thead><tbody>
  <tr><td><b>IPAP</b></td><td>吸うときの圧。上げると PS が増え、1回換気量が増える</td></tr>
  <tr><td><b>EPAP</b></td><td>吐くときの圧。酸素化を助け、呼気を呼気ポートから逃がす。息を吸い始めるきっかけも拾いやすくなる</td></tr>
  <tr><td><b>回数</b></td><td>自発呼吸が出ないときに、装置が送るバックアップの回数</td></tr>
  <tr><td><b>FiO₂</b></td><td>SpO₂ を見て調整</td></tr></tbody></table>
  <h3>モード</h3><ul><li><b>S/T</b>：患者の呼吸に合わせ、来なければ時間で送る。急性期の基本。</li><li><b>T</b>：決めた回数で送る。</li><li><b>CPAP</b>：圧が一定。換気は助けない。心原性肺水腫ではこれでもよい。</li></ul>
  `,
 quiz:[{q:'PaCO₂ を下げたい。まず動かすのは？',o:['IPAP を上げる','EPAP を上げる','FiO₂ を上げる','CPAP にする'],a:0,ex:'IPAP と EPAP の差（PS）が増えると、1回換気量が増えて CO₂ が下がります。EPAP だけ上げると差が縮みます。'}]},
{id:'n-pick',part:'基礎',try:'n6',title:'CO₂ で選ぶ：HFNC・CPAP・S/T',point:'まず <b>CO₂ が高いか</b>を見る。高ければ <b>NPPV の S/T</b>。<br>高くなければ HFNC か NPPV。<b>CPAP は換気を助けない</b>。',html:`
  <div class="nv-pick"><p class="q">血液ガスで、CO₂ は高い？</p>
   <div class="c1"><b>高くない（Ⅰ型）</b><small>PaCO₂ 45 mmHg 以下</small><strong>HFNC か NPPV</strong><span>肺炎なら HFNC から。心原性肺水腫なら CPAP。NPPV が使えないときは HFNC。</span></div>
   <div class="c2"><b>高い（Ⅱ型）</b><small>PaCO₂ 45 mmHg を超え、pH 7.35 未満</small><strong>NPPV の S/T</strong><span>IPAP と EPAP の差で換気を助け、CO₂ を下げる。</span></div></div>
  <h3>CPAP で CO₂ が下がらないわけ</h3><p>CPAP は、吸うときも吐くときも同じ圧です。肺胞を開いて酸素化は助けますが、吸う息を後押しする差（PS）がないので、1回換気量は増えません。</p>
  <h3>この分け方に当てはまらないとき</h3><ul>
  <li><b>心原性肺水腫</b>：CO₂ が少し高くても、まず CPAP でよい。下がらない、息苦しさが残るなら S/T へ。</li>
  <li><b>CO₂ は高いが pH は正常</b>：ふだんから高い人かもしれない。前の値と比べ、急いで下げない。</li>
  <li><b>途中で CO₂ が上がってきた</b>：Ⅰ型で始めても、疲れると換気が落ちる。HFNC や CPAP のまま粘らず、血液ガスを測り直す。</li></ul>
  <p class="note">日本呼吸器学会「NPPV ガイドライン 改訂第2版」、ERS の HFNC ガイドライン（2022）によります。ERS は低酸素の呼吸不全では NPPV より HFNC を、COPD の高 CO₂ 性の呼吸不全では先に NPPV を試すことを、条件付きで勧めています。</p>`,
 quiz:[{q:'COPD 増悪。pH 7.27、PaCO₂ 72。どれを選ぶ？',o:['HFNC 50 L/分','NPPV の S/T','NPPV の CPAP','リザーバー付きマスク'],a:1,ex:'CO₂ が高く pH が下がっているので、換気を助ける S/T です。HFNC と CPAP では換気の助けが足りません。'},
  {q:'肺炎で SpO₂ 86%。PaCO₂ 34。嘔吐を繰り返している。どれを選ぶ？',o:['NPPV の S/T','NPPV の CPAP','HFNC','鼻カニュラ 2 L/分のまま待つ'],a:2,ex:'CO₂ は高くありません。吐いている人にマスクを当てると誤嚥の危険があるので、HFNC を選びます。悪くなれば挿管です。'}]},
{id:'n-ind',part:'基礎',try:'n1',title:'適応と、使ってはいけないとき',point:'よい適応は <b>COPD 増悪</b>と<b>心原性肺水腫</b>。<br>意識障害はふつう適応外だが、<b>CO₂ ナルコーシスは例外</b>。挿管の準備をして試す。',html:`
  <div class="key"><b>COPD 増悪で始める目安</b>pH 7.35 以下で PaCO₂ 45 mmHg 以上、または呼吸補助筋を使う強い呼吸困難。pH 7.25 未満では成功率が下がるので、早めに始めます。</div>
  <h3>使えない</h3><ul><li>自発呼吸が止まっている（BVM と挿管へ）</li><li>顔の外傷や熱傷などで、マスクが当てられない</li></ul>
  <h3>慎重に</h3><ul><li>吐きそう、痰が多くて出せない</li><li>ショック、コントロールできない不整脈・心筋虚血</li><li>不穏で協力が得られない</li><li>気胸（先にドレナージ）</li></ul>
  <div class="key"><b>CO₂ ナルコーシスは例外</b>意識障害はふつう適応外です。ただ、CO₂ ナルコーシスによる意識障害は、NPPV で換気がつくと戻ることが期待できます。慣れた施設で、<b>すぐ挿管できる態勢</b>をとって試し、反応を見て続けるか決めます。</div>
  <p class="note">日本呼吸器学会「NPPV ガイドライン 改訂第2版」、BTS/ICS ガイドライン（2016）によります。</p>`,
 quiz:[{q:'COPD の CO₂ ナルコーシスで JCS II-20。自発呼吸は弱いがある。NPPV は？',o:['挿管の準備をしたうえで試してよい','意識障害があるので絶対に使えない','意識が戻るまで酸素だけで待つ','準備なしで病棟で始めてよい'],a:0,ex:'CO₂ による意識障害は、換気で戻ることが期待できます。ただし反応が悪ければすぐ挿管できる態勢が条件です。'}]},
{id:'n-mask',part:'基礎',try:'n0',title:'マスクとリーク',point:'鼻と口を覆うマスクから。<b>手で当てて慣らしてから</b>ベルトで固定。<br>漏れは<b>締める前に</b>、サイズとずれを見る。',html:`
  <h3>当てるまで</h3><ol><li>ゲージでサイズを測る。迷ったら小さいほう。</li><li>「風が来ます。苦しければ手を挙げてください」と声をかける。</li><li>低い圧で始め、<b>手で当てて</b>呼吸が合うのを待つ。</li><li>ベルトは左右同じ強さで。指が1〜2本入るくらい。</li></ol>
  <h3>漏れたら</h3><ol><li>ずれていないか（いったん顔から浮かせて当て直す）</li><li>サイズは合っているか</li><li>それでも漏れるときに、少しだけ締める</li></ol>
  <div class="key"><b>漏れはゼロでなくてよい</b>締めすぎると鼻の付け根に傷ができ、かえって形がゆがんで漏れます。設定した圧と換気量が保てて、目に風が当たらなければ許容します。</div>
  <ul><li>回路には<b>わざと息を逃がす穴（呼気ポート）</b>があります。ふさがないこと。</li><li>鼻の付け根は、始めるときから保護材を貼っておくと傷を防ぎやすくなります。</li></ul>
  <p class="note">このアプリの「患者リーク」は呼気ポートの分を除いた値で、40 L/分を目安にしています。表示のしかたと許容量は機種で違います。</p>`,
 quiz:[{q:'患者リークが 60 L/分。最初にすることは？',o:['マスクのずれとサイズを確かめる','ベルトを強く締める','IPAP を上げる','アラームを消して様子を見る'],a:0,ex:'ずれやサイズ違いのまま締めても漏れは止まらず、皮膚を傷つけます。圧を上げると漏れはもっと増えます。'}]},
{id:'n-set',part:'設定',try:'n1',title:'始める設定と、上げ方',point:'S/T、<b>EPAP 4・IPAP 8〜10・回数 15</b> から。FiO₂ は高めで始めても<b>すぐ下げる</b>。<br>IPAP は <b>1回換気量 6〜10 mL/kg・呼吸数 25 以下</b>をめざして上げる。',html:`
  <h3>S/T（COPD 増悪のとき）</h3><table class="stack"><thead><tr><th></th><th>始める値</th><th>そのあと</th></tr></thead><tbody>
  <tr><td><b>EPAP</b></td><td>4 cmH₂O</td><td>酸素化が足りなければ、10 くらいまで上げてよい（IPAP も一緒に）</td></tr>
  <tr><td><b>IPAP</b></td><td>8〜10 cmH₂O</td><td>8〜15 で調節。耐えられれば 20 まで。めざすのは PaCO₂ の低下、呼吸数 25 以下、1回換気量 6〜10 mL/kg</td></tr>
  <tr><td><b>FiO₂</b></td><td>高めから（100% で始めてもよい）</td><td>SpO₂ 90% 前後（88〜92%）になるよう、<b>すぐに下げる</b></td></tr>
  <tr><td><b>回数</b></td><td>15 回/分</td><td>合わなければ、患者の呼吸数から 10〜20% 引いた値にしてみる</td></tr></tbody></table>
  <p>BTS/ICS（2016）は IPAP 15 くらいから始め、10〜30分で 20〜30 まで上げます。始める圧は資料で違っても、<b>始めた圧のままにしない</b>のは同じです。</p>
  <div class="key"><b>FiO₂ の下げ忘れに注意</b>COPD では、酸素が多すぎると CO₂ がたまりやすくなります。SpO₂ が 92% を超えたら、その場で下げます。</div>
  <p class="note">CPAP の始め方は「CPAP と心不全」の章にあります。日本呼吸器学会「NPPV ガイドライン 改訂第2版」、BTS/ICS（2016）、則末泰博ほか「人工呼吸管理レジデントマニュアル」（医学書院）によります。FiO₂ を 100% で始めるかどうかは、施設の手順に合わせてください。</p>
  <h3>困ったら、どこを動かすか</h3><table class="stack"><thead><tr><th>困っていること</th><th>動かすもの</th></tr></thead><tbody>
  <tr><td>CO₂ が下がらない</td><td>漏れを直す → <b>IPAP を上げる</b></td></tr><tr><td>SpO₂ が低い</td><td>FiO₂ を上げる、EPAP を上げる（<b>IPAP も同じだけ</b>上げないと PS が減る）</td></tr>
  <tr><td>吸おうとしても入ってこない</td><td>漏れを直す → EPAP を 4 → 6 → 8 と上げてみる</td></tr><tr><td>SpO₂ が目標を超える（COPD なら 92%）</td><td>FiO₂ を下げる</td></tr></tbody></table>`,
 quiz:[{q:'IPAP 10・EPAP 4 から、EPAP だけ 8 に上げた。1回換気量は？',o:['減る','増える','変わらない','酸素化も悪くなる'],a:0,ex:'PS が 6 から 2 に減ります。EPAP を上げるときは IPAP も一緒に上げます。'}]},
{id:'n-narc',part:'実践',try:'n2',title:'BVM から NPPV へつなぐ',point:'まず<b>BVM で換気</b>。応援を呼び、挿管の準備をしながら NPPV を用意する。<br>胸が上がる量で、<b>吐ききれる速さ</b>で押す。',html:`
  <ol><li><b>BVM で補助する</b>：2人法で密着させ、弱い自発に合わせて押す。</li><li><b>人を呼ぶ</b>：マスクを押さえる人、押す人、NPPV を組む人。挿管できる医師と道具もそろえる。</li>
  <li><b>NPPV を用意する</b>：回路・マスク・酸素・設定まで済ませてから替える。</li><li><b>替える</b>：マスクは手で当てたまま、胸の上がりと1回換気量を見る。自発が弱いので<b>バックアップ回数</b>が命綱。</li>
  <li><b>IPAP を上げる</b>：低い圧のままでは CO₂ は抜けません。</li></ol>
  <div class="key"><b>BVM で速く押さない</b>COPD は吐くのに時間がかかります。速く押すと空気がたまって血圧が下がり、胃にも入って吐きます。胸が下がりきってから次を押します。</div>
  <div class="key"><b>目が覚めるころに暴れる</b>CO₂ が下がってくると、急に目が覚めてマスクを外そうとします。そばを離れず、声をかけ、手で当て直します。</div>
  <p>SpO₂ が 100% でも換気ができているとは限りません。見るのは<b>胸の上がり、呼吸数、意識、血液ガス</b>です。</p>`,
 quiz:[{q:'COPD の患者に BVM を1分30回で押していたら、血圧が下がってきた。まず？',o:['押すのを遅くして、息を吐かせる','もっと速く押す','酸素を止める','そのまま続ける'],a:0,ex:'空気がたまり、心臓に戻る血液が減ったと考えます。いったんバッグを外して吐かせます。戻らなければ気胸も疑います。'}]},
{id:'n-eval',part:'実践',try:'n4',title:'効いているか、いつ挿管するか',point:'<b>30分〜1時間で血液ガス</b>。pH・PaCO₂・呼吸数・意識がよくなっているか。<br>直すところを直しても悪ければ、<b>挿管を遅らせない</b>。',html:`
  <h3>見るもの</h3><ul><li><b>すぐ</b>：胸の上がり、呼吸数、呼吸補助筋、同調、漏れ</li><li><b>30分〜1時間</b>：血液ガス。良くなっていれば 2〜4 時間後にもう一度</li><li><b>4時間以内</b>に呼吸数が減り pH が上がれば、うまくいく見込みが高い</li></ul>
  <h3>良くないとき、先に直すもの</h3><p>漏れ／同調／IPAP 不足／痰／FiO₂ の上げすぎ／気胸</p>
  <h3>挿管に切り替える</h3><ul><li>直しても pH・PaCO₂ が悪くなる</li><li>意識が悪くなる、呼吸が止まりそう</li><li>吐く、痰が出せない、気道が守れない</li><li>マスクがどうしても続けられない</li></ul>
  <div class="key"><b>始めるときに決めておく</b>うまくいかなければ挿管するのか、NPPV までにするのか。本人の希望、家族、上級医と先に確認します。</div>
  <div class="key"><b>吐いたら</b>すぐマスクを外し、顔を横に向けて吸引します。陽圧をかけたままだと、吐いた物を肺に押し込みます。</div>`,
 quiz:[{q:'NPPV 中に嘔吐した。最初にすることは？',o:['マスクを外す','IPAP を下げる','ベルトを締める','血液ガスをとる'],a:0,ex:'陽圧で吐物が気管に押し込まれます。まず外し、顔を横に向けて吸引します。'}]},
{id:'n-tr',part:'実践',try:'n3',title:'合わないときの直し方',point:'順番は <b>①漏れ → ②同調 → ③圧 → ④不安</b>。<br>アラームは消す前に患者を見る。',html:`
  <table class="stack"><thead><tr><th>起きていること</th><th>考えること・すること</th></tr></thead><tbody>
  <tr><td><b>リーク大</b></td><td>ずれ、サイズ、口の開き。最後にベルト</td></tr>
  <tr><td><b>胸は動くのに装置が送らない</b></td><td>漏れ、内因性 PEEP（EPAP を 4 → 6 → 8）</td></tr>
  <tr><td><b>息を吐きたいのに送り続ける</b></td><td>漏れで吸気が終わらない。漏れを直す</td></tr>
  <tr><td><b>低換気量</b></td><td>漏れ、IPAP 不足、痰、気胸</td></tr>
  <tr><td><b>回路外れ</b></td><td>マスクを外した、チューブが抜けた。まず患者へ</td></tr>
  <tr><td><b>急に不穏・胸痛・SpO₂ 低下</b></td><td>気胸を疑う。聴診して胸部X線</td></tr></tbody></table>
  <p>「風が強い」「怖い」には、圧を一度下げる、手で当て直す、付き添って声をかける。鎮静薬は呼吸を弱めるので、上級医と相談してから使います。</p>`,
 quiz:[{q:'吸おうとしているのに装置が反応しない。患者リークは 10 L/分。次は？',o:['EPAP を少し上げる','EPAP を下げる','FiO₂ を上げる','ベルトを締める'],a:0,ex:'COPD では息を吐ききれず、内因性 PEEP が残ります。EPAP を上げると、吸い始めを装置が拾いやすくなります。'}]}
];

/* 正解の位置がかたよらないように、選択肢を章ごとに回す */
LECTURE.forEach((c,i)=>c.quiz.forEach(q=>{const k=(i*3+1)%q.o.length;q.o=q.o.slice(-k).concat(q.o.slice(0,-k));q.a=(q.a+k)%q.o.length}));

/* ================= シナリオ ================= */
const look=ctx=>{const p=ctx.patient,n=p.niv,q=n.pr,a=[],r=Math.round(p.rr);
  if(n.vom)a.push('口の中に吐物がある');
  if(n.linked()||n.bvm.on)a.push(q.vt>=p.weight*6?'胸がよく上がっている':q.vt>=p.weight*4.5?'胸の上がりは浅め':'胸がほとんど上がらない');
  a.push(n.narc()>.6?(n.bvm.on||n.linked()?'自発呼吸は弱い':`呼吸数 ${r}、浅くて弱い`):r>=28?`呼吸数 ${r}、肩で息をしている`:r>=23?`呼吸数 ${r}、少し速い`:`呼吸数 ${r}、落ち着いている`);
  if(n.linked()){if(q.leak>40)a.push(`マスクの${n.mask.shift>.4?'位置がずれて':'ふちから'}漏れ、目に風が当たっている`);if(q.miss>.2)a.push(`お腹に力が入っても、装置が送らないことがある（${Math.round(q.miss*100)}%）`);if(n.mask.tens>=5)a.push('鼻の付け根が赤い')}
  if(n.sec>.3)a.push('ゴロゴロと痰の音');else a.push(n.snd||(n.lung.fl?'呼気延長と wheeze':'両側に coarse crackles'));if(n.gas>.6)a.push('お腹が張っている');
  return a.join('。')+'。'};
const ACT={
  look:{l:'視診・聴診する',f:ctx=>{ctx.log(look(ctx),'info');ctx.s.looked=1}},
  jcs:{l:'意識を確認する',f:ctx=>{const j=ctx.patient.jcs;ctx.log('意識：'+(j==='0'?'清明。名前を言える':j.startsWith('III')?`JCS ${j}。痛み刺激で手を払うだけ`:j.startsWith('II')?`JCS ${j}。大きな声や刺激で目を開けるが、すぐ閉じる`:`JCS ${j}。ぼんやりしているが、答えられる`),'info')}},
  talk:{l:'声をかけて説明する',f:ctx=>{const n=ctx.patient.niv;if(n.narc()>.55){ctx.log('反応がない','info');return}n.talk=1;ctx.s.talked=ctx.t||.1;ctx.log('「風が来ます。マスクに合わせてゆっくり吸ってください。苦しければ手を挙げて」と伝えた。うなずいた','info')}},
  call:{l:'応援を呼び、挿管の準備を頼む',f:ctx=>{if(ctx.s.called){ctx.log('応援は来ています','info');return}ctx.s.called=ctx.t||.1;ctx.log('上級医・麻酔科と人手を呼んだ。挿管の道具と薬もベッドサイドへ')}},
  meds:{l:'気管支拡張薬・ステロイドを始める',f:ctx=>{if(ctx.patient.niv.medsOn)return;ctx.patient.niv.medsOn=true;ctx.s.meds=1;ctx.log('吸入の気管支拡張薬と、ステロイドの点滴を始めた')}},
  suc:{l:'顔を横に向けて吸引する',f:ctx=>{const n=ctx.patient.niv;if(n.linked()){ctx.log('マスクが付いたままでは吸引できない','info');return}n.sec=Math.max(ctx.s.secMin||0,n.sec-.3);if(n.vom){n.vom=false;ctx.s.cleared=ctx.t}ctx.log('顔を横に向け、口の中を吸引した')}},
  cxr:{l:'胸部X線を頼む',f:ctx=>{ctx.s.cxr=1;ctx.log(ctx.sc.cxr||'胸部X線：肺は膨らみすぎ、横隔膜は平ら。気胸はない','info')}},
  dec:{l:'続けるか挿管かを決める',f:async ctx=>{const was=ctx.sim.paused;ctx.sim.paused=true;const g=ctx.s.abgs||[];
    const v=await D.modal({title:'NPPV をどうする？',html:g.length?`<table><thead><tr><th>時間</th><th>pH</th><th>PaCO₂</th></tr></thead><tbody>${g.map(x=>`<tr><td>${mmss(x.t)}</td><td>${x.ph.toFixed(2)}</td><td>${Math.round(x.co2)}</td></tr>`).join('')}</tbody></table>`:'<p>血液ガスはまだありません。</p>',actions:[{label:'まだ決めない',value:0},{label:'挿管に切り替える',value:'tube'},{label:'NPPV を続ける',value:'go'}]});
    ctx.sim.paused=was;if(v&&!ctx.done)ctx.sc.decide(ctx,v)}}
};
const acts=ks=>ks.map(k=>ACT[k]);
/* 患者・装置・血ガスの3つを並べて、操作の記録をつける */
function build(ctx,o,x={}){
  const p=ctx.patient,n=install(p,o);ctx.s.n=n;
  n.ev=(k)=>{
    if(k==='ready'){ctx.log('NPPV の準備ができた。設定を確かめてからマスクを当てる','info');x.ready&&x.ready()}
    if(k==='pull'){slow(ctx);ctx.call('看護師「マスクを自分で外してしまいました！」');x.pull&&x.pull()}};
  const NM={mode:'モード',ipap:'IPAP',epap:'EPAP',rr:'回数',ti:'吸気時間',rise:'立ち上がり',fio2:'FiO₂'},UN={ipap:' cmH₂O',epap:' cmH₂O',rr:' 回/分',ti:' 秒',fio2:'%',rise:'',mode:''};
  const on=(k,v,e)=>{
    if(k==='how')ctx.log(v==='off'?'マスクを外した':v==='hand'?'マスクを手で当てた':'マスクをベルトで固定した');
    if(k==='size')ctx.log(`マスクを ${v} サイズに替えた`);if(k==='tens')ctx.log(`ベルト：${FIT[v]}`);if(k==='refit')ctx.log('マスクを当て直した');if(k==='pad')ctx.log(v?'鼻の付け根に保護材を貼った':'保護材をはがした');
    if(k==='gauge')ctx.log(`ゲージで測った：${v} サイズ`,'info');
    if(k==='bvm')ctx.log(v?'BVM で換気を始めた':'BVM を止めた');if(k==='two')ctx.log(v?'2人で BVM（1人は両手でマスク）':'1人で BVM');if(k==='pace')ctx.log('BVM：'+({slow:'ゆっくり押す',mid:'呼吸に合わせて押す',fast:'速く押す'})[v]);
    if(k==='set')ctx.log(`${v==='epap'&&n.set.mode==='CPAP'?'CPAP':NM[v]} ${showV(v,e.old)} → ${showV(v,e.v)}${UN[v]}`);if(k==='power')ctx.log(v?'NPPV を開始した':'NPPV を待機にした');
    if(k==='prep'&&!n.ready&&n.prep==null){
      if(n.bvm.on&&n.bvm.two&&!(ctx.s.called&&ctx.t-ctx.s.called>30)){ctx.log(ctx.s.called?'2人とも BVM で手がふさがっている。応援がもうすぐ着く':'2人とも BVM で手がふさがっている。組み立てる人がいない','info');D.toast('手が足りません');return}
      n.prep=n.prepT=ctx.s.called?75:130;ctx.log('NPPV の回路を組み始めた')}
    x.on&&x.on(k,v,e)};
  const a=renderPt(p,{onChange:on}),d=renderDev(p,{onChange:on});
  const g=Ox.abgCard(p,(r,t)=>{const l=ctx.s.abgs=ctx.s.abgs||[];l.push({t:ctx.t,ph:r.ph,co2:r.paco2,o2:r.pao2,f:p.fio2,onT:n.onT});ctx.log('血ガス：'+t,'info');x.abg&&x.abg(l)});
  return{nodes:[a.node,d.node,g],tick:dt=>x.tick&&x.tick(dt),update:r=>{a.update(r);d.update(r)}};
}
const okStart=s=>s.mode!=='CPAP'&&s.ipap>=8&&s.ipap<=15&&s.epap>=3&&s.epap<=6&&s.rr>=10&&s.rr<=22;
const vtOk=(n,v=330)=>n.linked()&&n.pr.vt>=v&&n.pr.leak<=45;
/* どのシナリオでも見る失敗 */
function common(ctx,dt){
  const p=ctx.patient,n=p.niv;
  if(hold(ctx,dt,'tight',n.linked()&&n.mask.how==='strap'&&n.mask.tens>=5,120))ctx.deduct('tight',8,'ベルトを締めすぎた（鼻の付け根の傷のもと）');
  if(hold(ctx,dt,'cpap',!ctx.sc.cpapOk&&n.linked()&&n.set.mode==='CPAP',60))ctx.deduct('cpap',12,'CPAP では換気を助けられず、CO₂ が下がらない');
  if(hold(ctx,dt,'hio2',n.linked()&&p.spo2>(ctx.sc.spMax||95.5),600))ctx.deduct('hio2',8,`SpO₂ ${ctx.sc.spMax?Math.floor(ctx.sc.spMax):95}% 超えが10分以上続いた（酸素の上げすぎ）`);
  if(hold(ctx,dt,'lost',!ctx.sc.offOk&&n.on&&n.mask.how==='off'&&!n.bvm.on&&!n.vom,120))ctx.deduct('lost',10,'マスクが外れたまま2分以上たった');
  if(hold(ctx,dt,'fast',n.bvm.on&&n.bvm.pace==='fast',45))ctx.deduct('fast',10,'BVM が速すぎた（吐ききれずに空気がたまる・胃に入る）');
  if(n.gas>.6&&!ctx.s.gasMsg){ctx.s.gasMsg=1;ctx.call('看護師「お腹が張ってきました」')}
  if(hold(ctx,dt,'sp',p.spo2<72,120)){ctx.finish(false,'強い低酸素が続き、徐脈になりました。');return true}
  if(p.co2>=148){ctx.finish(false,'換気が足りず、呼吸が止まりました。');return true}
  return false;
}
const bandOk=(ctx,dt,s=120)=>hold(ctx,dt,'band',ctx.patient.niv.linked()&&ctx.patient.spo2>=87.5&&ctx.patient.spo2<=92.9,s);
const SPD=[1,2,5,10,30];
/* 目を離せない場面では、早送りを ×2 に戻す */
const slow=ctx=>{if(ctx.sim.speed<=2)return;const b=document.querySelector('.play .spd [data-s="2"]');b?b.click():ctx.sim.speed=2};
const PT={copd:{label:'74歳 男性',weight:55,dx:'COPD 急性増悪',baseMap:92,baseHr:112,resp:{}},narc:{label:'76歳 男性',weight:55,dx:'COPD・CO₂ ナルコーシス',baseMap:90,baseHr:108,resp:{}},f:{label:'71歳 女性',weight:50,dx:'COPD 急性増悪',baseMap:90,baseHr:114,resp:{}}};
const MON={trend:'spo2',band:[88,92]};
const SCN=[
{id:'n0',title:'操作練習：マスクの当て方と設定',tag:'操作',lv:'入門',summary:'サイズを測る、手で当てる、固定する、圧を変える。はじめての人向け。',
 speed:1,speeds:SPD,timeout:3600,patient:{...PT.copd,label:'練習用 男性'},monitor:MON,
 lead:`<p>操作の練習です。課題を左から順にやってみましょう。わからなければ「ヒントを見る」を押してください。</p>`,order:`<div class="rx">S/T　IPAP 8・EPAP 4・回数 15 で開始</div><p>SpO₂ 88〜92%</p>`,
 steps:[['size','① ゲージで測ってサイズを合わせる'],['hand','② スタートして、マスクを手で当てる'],['strap','③ ベルトで固定し、リークを 40 以下に'],['ipap','④ IPAP を 14 に上げる'],['fio2','⑤ FiO₂ を動かして SpO₂ 88〜92%'],['look','⑥ 視診・聴診する'],['abg','⑦ 血液ガスを測る']],
 tips:['① 「患者とマスク」の「ゲージで測る」を押し、記録に出たサイズを選ぶ。','② 装置の「スタート」→ マスクの「手で当てる」。胸の上がりと波形を見る。','③ 「ベルトで固定」。リークが多いときは「当て直す」→ それでもだめなら1段だけ「締める」。','④ 装置の IPAP をタッチ → つまみの外側をなぞって 14 まで回す → 真ん中を押して決定。画面の上の1回換気量が増えるのを見る。','⑤ 同じように「FiO₂」を下げる。SpO₂ が落ち着くまで少し待つ（右上の速さで早送りできる）。','⑥ 「処置・評価」の「視診・聴診する」。','⑦ 「検査」の「血液ガスを測る」。'],
 acts:acts(['look','jcs','talk']),
 build:ctx=>build(ctx,{lung:'copd',co2:70,set:{fio2:45},mask:{size:'L',tens:2}},{on:(k,v)=>{if(k==='gauge')ctx.s.g=1},abg:()=>ctx.mark('abg')}),
 check(ctx,dt){const n=ctx.s.n,p=ctx.patient;if(ctx.s.g&&n.mask.size===n.need)ctx.mark('size');if(n.linked()&&n.mask.how==='hand')ctx.mark('hand');
   if(ctx.marks.has('hand')&&hold(ctx,dt,'l',n.linked()&&n.mask.how==='strap'&&n.pr.leak<=40,10))ctx.mark('strap');if(n.set.ipap===14&&n.linked())ctx.mark('ipap');
   if(bandOk(ctx,dt,30)&&ctx.marks.has('ipap'))ctx.mark('fio2');if(ctx.s.looked)ctx.mark('look');
   if(ctx.marks.size===7)ctx.finish(true,'ひととおり操作できました。')},
 debrief:`<ul><li>サイズ → 手で当てる → ベルト、の順。漏れは締める前に、ずれとサイズを見ます。</li><li>IPAP を上げると1回換気量が増え、CO₂ が下がります。酸素化は FiO₂ と EPAP。</li></ul>`},

{id:'n1',title:'COPD 増悪で NPPV を始める',tag:'導入',lv:'基本',summary:'意識はある。怖がらせずに始めて、圧を上げ、血液ガスで確かめる。',
 speed:5,speeds:SPD,timeout:7200,patient:PT.copd,monitor:MON,
 lead:`<p>74歳男性、COPD の急性増悪。鼻カニュラ 1 L/min で SpO₂ 88%、肩で息をしています。会話は単語だけ。</p><p>血液ガスは pH 7.28、PaCO₂ 76。上級医から「NPPV を始めて」と言われました。マスクは S・M・L があります。</p>`,
 order:`<div class="rx">NPPV 開始　S/T　SpO₂ 88〜92%</div><p>設定は低めから。血液ガスは30分〜1時間後に再検</p>`,
 steps:[['talk','始める前に説明する'],['start','S/T で低めの圧から始める',2],['hand','手で当てて慣らしてから固定する'],['up','IPAP を上げ、1回換気量 330 mL 以上に',2],['o2','SpO₂ を 88〜92% に合わせる'],['meds','薬の治療も始める'],['abg','30分〜1時間で血液ガスを再検する',2],['goal','pH 7.35 以上、呼吸数 25 以下になる',2]],
 ev:[{t:3,msg:'患者「はぁ、はぁ…苦しい…」'}],
 tips:['まず「処置・評価」から声をかける。何をされるか分からないままマスクを当てると、外されてしまう。','ゲージで測ってサイズを選ぶ。設定は S/T、IPAP 8〜10、EPAP 4〜5、回数 15 くらいから。FiO₂ は高めで始めてもよいが、SpO₂ を見てすぐ下げる。','「スタート」を押して「手で当てる」。20秒以上つき合ってから「ベルトで固定」。','低い圧のままでは CO₂ は下がらない。2 cmH₂O くらいずつ IPAP を上げ、1回換気量 6〜10 mL/kg を目標に。','SpO₂ が 92% を超えたら FiO₂ を下げる。速さを ×10 や ×30 にして30分待ち、血液ガスを測る。'],
 acts:acts(['look','jcs','talk','meds','call','suc','cxr']),
 build:ctx=>build(ctx,{lung:'copd',co2:76,o2:.285,set:{ipap:12,epap:4,fio2:40},mask:{size:'L',tens:2}},{
   on:(k,v)=>{const n=ctx.s.n;if((k==='how'||k==='power')&&n.linked()&&!ctx.s.st){ctx.s.st=1;if(ctx.s.talked)ctx.mark('talk');if(okStart(n.set))ctx.mark('start');else if(n.set.ipap>15)ctx.log('患者「うっ、風が強い…！」','call')}
     if(k==='how'&&v==='strap'&&(ctx.s.handT||0)>=20)ctx.mark('hand')},
   pull:()=>ctx.deduct('pull',10,'苦しくて、患者がマスクを外した'),abg:l=>{const o=l[l.length-1].onT;if(o>=1500&&o<=5400)ctx.mark('abg');else if(o>0&&o<1500)ctx.log('まだ始めたばかり。30分たってからもう一度','info')}}),
 check(ctx,dt){const n=ctx.s.n,p=ctx.patient;if(common(ctx,dt))return;
   if(n.linked()&&n.mask.how==='hand')ctx.s.handT=(ctx.s.handT||0)+dt;
   if(hold(ctx,dt,'vt',vtOk(n)&&n.set.ipap>=12&&n.set.mode!=='CPAP'&&n.onT>60,90)&&n.set.ipap-n.set.epap>=7)ctx.mark('up');
   if(bandOk(ctx,dt))ctx.mark('o2');if(ctx.s.meds)ctx.mark('meds');
   if(hold(ctx,dt,'g',n.onT>1200&&n.linked()&&p.ph>=7.35&&p.rr<=25,60)){ctx.mark('goal');if(ctx.marks.has('abg'))ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。会話ができるようになりました。`)}},
 debrief:`<ul><li>最初の数分のつき合い方で、続けられるかが決まります。説明 → 低い圧 → 手で当てる → 固定。</li><li>始めた圧のままにせず、<b>IPAP を上げて</b>1回換気量をかせぎます。</li><li>NPPV は薬が効くまでのつなぎ。気管支拡張薬・ステロイド・（感染があれば）抗菌薬も並行します。</li><li>30分〜1時間で血液ガス。良くなっていれば続けます。</li></ul>`},

{id:'n2',title:'CO₂ ナルコーシス：BVM から NPPV へ',tag:'急変',lv:'応用',summary:'呼びかけに反応しない。BVM でつなぎながら人を集め、NPPV に乗せて、意識が戻るまで。',
 speed:2,speeds:SPD,timeout:7200,patient:PT.narc,monitor:{...MON},hideSteps:true,
 lead:`<p>76歳男性、COPD。夜間に息苦しくなり、リザーバー付きマスク 10 L/min で運ばれてきました。SpO₂ は 98%。</p><p>来たときは話せたのに、いまは<b>呼びかけに反応しません</b>。呼吸は浅く、1分に9回。血液ガスは pH 7.13、PaCO₂ 114。そばにいるのは看護師1人です。</p>`,
 order:`<div class="rx">（まだ指示はありません）</div><p>家族「できる治療は全部してください」</p>`,
 steps:[['bag','BVM で補助換気を始める',2],['call','応援を呼び、挿管の準備を頼む',2],['prep','BVM を続けながら NPPV を用意する'],['start','S/T・バックアップ回数ありで NPPV に替える',2],['up','IPAP を上げ、1回換気量 330 mL 以上を保つ',2],['o2','SpO₂ を 88〜92% に合わせる'],['abg','30分〜1時間で血液ガスを再検する',2],['dec','続けるか挿管かを決める'],['goal','PaCO₂ が下がり、意識が戻る',2]],
 ev:[{t:2,msg:'看護師「○○さん！ …反応ないです。さっきまで話してたのに」'},{t:55,c:c=>c.t>55&&!c.s.n.bvm.on&&!c.s.n.linked(),msg:'看護師「息、すごく浅いです。どうしますか！」'},{c:c=>c.s.called&&c.t-c.s.called>30,msg:'応援の看護師と臨床工学技士が来た「NPPV、組みましょうか」'},{c:c=>c.s.n.linked()&&c.s.n.cs<96&&c.s.n.cs>80,f:slow,msg:'患者が急に目を開け、マスクに手を伸ばしている'}],
 tips:['SpO₂ 98% でも換気はできていない。まず「BVM で換気する」。1人では密着しにくいので「2人で」。','「応援を呼び、挿管の準備を頼む」。2人で BVM をしていると、NPPV を組む人がいない。','装置の「回路を組んで準備する」。その間も BVM は止めない。速く押さない。','替える前に設定を見る。S/T、IPAP 8〜15、EPAP 4〜6、回数 12〜20。自発が弱いのでバックアップ回数が大事。','マスクを当てたら、胸の上がりと1回換気量を見ながら IPAP を 16〜20 まで上げる。低い圧のままでは CO₂ が上がっていく。','落ち着いたら ×10 や ×30 で30分進め、血液ガスを測る。目が覚めるころは声をかけて手で当て直す。','血液ガスの2回を見比べて「続けるか挿管かを決める」。'],
 acts:acts(['look','jcs','call','talk','meds','suc','cxr','dec']),
 build:ctx=>build(ctx,{lung:'narc',co2:114,o2:.75,fio2:.75,o2name:'リザーバー付きマスク 10 L/min',ready:false,bvm:true,set:{mode:'CPAP',ipap:8,epap:4,rr:4,fio2:50},mask:{size:'M',tens:2}},{
   ready:()=>{ctx.s.abgs=[{t:0,ph:7.13,co2:114,onT:0},...(ctx.s.abgs||[])];if(ctx.s.n.bvm.on)ctx.mark('prep')},
   on:(k,v)=>{const n=ctx.s.n;if((k==='how'||k==='power')&&n.linked()&&!ctx.s.st){ctx.s.st=1}},
   pull:()=>ctx.deduct('pull',8,'目が覚めたときに、患者がマスクを外した'),abg:l=>{const o=l[l.length-1].onT;if(o>=1500&&o<=5400)ctx.mark('abg');else if(o>0&&o<1500)ctx.log('替えてからまだ30分たっていない。あとでもう一度','info')}}),
 decide(ctx,v){const p=ctx.patient,n=ctx.s.n;
   if(!ctx.marks.has('abg')){ctx.log(v==='tube'&&!n.linked()?'上級医「準備はしておく。まず換気をつないで」':'上級医「血液ガスを見てから決めよう」','call');return}
   const better=p.co2<100;if(v==='go'&&better){ctx.mark('dec');ctx.log(`上級医「pH ${p.ph.toFixed(2)}、上がってるね。このまま続けよう」`,'call')}
   else if(v==='tube'&&better)ctx.log('上級医「CO₂ は下がってるし、意識も戻ってきてる。もう少し続けていいんじゃない？」','call');
   else if(v==='tube'){ctx.mark('dec');ctx.finish(true,'NPPV では換気が足りず、挿管に切り替えました。IPAP と漏れを早めに見直せたか振り返りましょう。')}
   else ctx.log('上級医「良くなってないよ。設定か、挿管か、どっちか動かそう」','call')},
 check(ctx,dt){const n=ctx.s.n,p=ctx.patient;if(common(ctx,dt))return;
   if(hold(ctx,dt,'bag',n.bvm.on&&n.bvm.pace!=='fast',20))ctx.mark('bag');if(ctx.s.called)ctx.mark('call');
   if(ctx.t>180&&!ctx.marks.has('bag'))ctx.deduct('late',15,'換気が弱いまま3分以上、補助換気を始めなかった');
   if(hold(ctx,dt,'gapv',!n.bvm.on&&!n.linked()&&ctx.marks.has('bag')&&n.cs>95,60))ctx.deduct('gapv',10,'BVM も NPPV もしていない時間が1分以上あった');
   if(n.linked()&&n.set.mode!=='CPAP'&&n.set.rr>=10&&n.set.rr<=25&&hold(ctx,dt,'st',true,20))ctx.mark('start');
   if(hold(ctx,dt,'norate',n.linked()&&n.set.mode==='ST'&&n.set.rr<8&&n.narc()>.5,60))ctx.deduct('norate',10,'自発が弱いのに、バックアップ回数が少ないままだった');
   if(hold(ctx,dt,'vt',vtOk(n)&&n.set.mode!=='CPAP',180))ctx.mark('up');
   if(hold(ctx,dt,'lowp',n.linked()&&n.pr.vt<300&&n.narc()>.4,600))ctx.deduct('lowp',10,'1回換気量が足りない設定のまま10分以上たった');
   if(ctx.marks.has('start')&&bandOk(ctx,dt))ctx.mark('o2');
   if(n.linked()&&n.onT>900&&n.cs<84&&p.ph>7.25)ctx.mark('goal');
   if(['goal','dec','abg'].every(k=>ctx.marks.has(k))&&!ctx.done)ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。名前を言えるまで戻りました。`)},
 debrief:`<ul><li><b>SpO₂ が良くても、換気はできていないことがある</b>。意識と呼吸の深さを見ます。</li><li>最初にやるのは酸素でも NPPV でもなく、<b>BVM で換気すること</b>。COPD では速く押さず、吐く時間をとります。</li><li>2人法の BVM と NPPV の準備は、1人では同時にできません。<b>早く人を呼びます</b>。</li><li>昏睡の患者は自発が弱いので、<b>S/T とバックアップ回数</b>が必要です。CPAP では換気できません。</li><li>この患者は IPAP 16〜20 くらいで CO₂ が下がり始めます。低い圧のままだと悪くなります。</li><li>30分〜1時間で反応がなければ挿管。その準備は最初にしておきます。</li></ul>`},

{id:'n3',title:'NPPV が合わない：リークと同調不良',tag:'トラブル',lv:'応用',summary:'アラームが鳴り続け、患者はマスクを外したがっている。順番に直す。',
 speed:2,speeds:SPD,timeout:2400,patient:PT.f,monitor:MON,
 lead:`<p>71歳女性、COPD 増悪。40分前に NPPV を始めましたが、<b>リークのアラームが鳴りっぱなし</b>です。目がしょぼしょぼして、マスクに何度も手をやっています。</p><p>S/T、IPAP 14・EPAP 4・回数 12、FiO₂ 35%。</p>`,
 order:`<div class="rx">NPPV 継続　SpO₂ 88〜92%</div>`,
 steps:[['look','まず患者とマスクを見る'],['size','合うサイズのマスクに替える',2],['leak','患者リークを 40 L/分以下にする',2],['talk','声をかけて落ち着かせる'],['trig','吸い始めを装置が拾えるようにする',2],['vt','1回換気量 300 mL 以上に'],['keep','5分間、落ち着いて続けられる']],
 ev:[{t:2,msg:'看護師「アラームが止まらなくて。もう少し締めましょうか？」'}],
 tips:['アラームを消す前に「視診・聴診する」。どこから漏れているか、呼吸と装置が合っているかを見る。','「ゲージで測る」。サイズが合わないまま締めても、漏れは止まらない。','サイズを替えて「当て直す」。ベルトは指が1〜2本入るくらい。','漏れが止まっても、お腹に力が入るだけで装置が送らないことがある。内因性 PEEP を疑い、EPAP を 6〜8 に上げる。IPAP も一緒に上げて差を保つ。'],
 acts:acts(['look','jcs','talk','call','suc','cxr']),
 build:ctx=>build(ctx,{lung:'copd',lungX:{fl:10,pf:6.2,R:9,C:52,vdx:.34},co2:70,o2:.26,on:true,disc:.3,need:'S',set:{ipap:14,epap:4,rr:12,fio2:35},mask:{size:'L',tens:2,how:'strap',shift:.5}},{
   on:(k,v,e)=>{const n=ctx.s.n;if(k==='set'&&v==='ipap'&&e.v>e.old&&n.pr.leak>45)ctx.deduct('upleak',8,'漏れたまま IPAP を上げた（漏れがさらに増える）')},pull:()=>ctx.deduct('pull',10,'患者がマスクを外した')}),
 check(ctx,dt){const n=ctx.s.n,p=ctx.patient;n.anx=.1;if(common(ctx,dt))return;if(ctx.s.looked)ctx.mark('look');if(n.mask.size===n.need)ctx.mark('size');
   if(hold(ctx,dt,'lk',n.linked()&&n.pr.leak<=40,30))ctx.mark('leak');if(ctx.s.talked)ctx.mark('talk');
   if(ctx.marks.has('leak')&&hold(ctx,dt,'tr',n.linked()&&n.pr.miss<.1&&n.set.mode==='ST',45))ctx.mark('trig');if(ctx.marks.has('leak')&&hold(ctx,dt,'vt',vtOk(n,300),45))ctx.mark('vt');
   if(ctx.marks.has('trig')&&hold(ctx,dt,'kp',n.linked()&&n.disc<.4&&n.pr.leak<=40&&n.pr.vt>=300,300)){ctx.mark('keep');ctx.finish(true,'漏れも同調も直り、うとうとしながら続けられるようになりました。')}},
 debrief:`<ul><li>直す順番は、漏れ → 同調 → 圧 → 不安。漏れていると、装置は吸い始めも吸い終わりも読みまちがえます。</li><li>合わないサイズを締めても漏れは止まらず、鼻に傷ができます。</li><li>COPD で「吸おうとしているのに送ってこない」のは内因性 PEEP のことが多く、EPAP を少しずつ上げると拾えるようになります。</li></ul>`},

{id:'n4',title:'NPPV で良くならない',tag:'撤退',lv:'上級',summary:'肺炎を合併した COPD。吐いて、意識も悪くなっていく。どこで見切るか。',
 speed:2,speeds:SPD,timeout:2400,patient:{label:'79歳 男性',weight:55,dx:'肺炎＋COPD',baseMap:80,baseHr:120,resp:{}},monitor:MON,hideSteps:true,cxr:'胸部X線：右下肺野の浸潤影が広がっている。気胸はない',
 lead:`<p>79歳男性、肺炎を合併した COPD。1時間前から NPPV（S/T、IPAP 18・EPAP 6、FiO₂ 50%）。漏れは少なく、設定も見直し済みです。</p><p>30分前の血液ガスは pH 7.22、PaCO₂ 82。痰が多く、声かけへの返事が遅くなってきました。本人も家族も、必要なら挿管を希望しています。</p>`,
 order:`<div class="rx">NPPV 継続　次の血液ガスで方針を決める</div>`,
 steps:[['abg','血液ガスを再検する',2],['off','吐いたらすぐマスクを外す',2],['clear','顔を横に向けて吸引する',2],['call','応援を呼び、挿管の準備を頼む',2],['bag','挿管まで BVM で換気をつなぐ'],['dec','挿管に切り替える',2]],
 ev:[{t:2,msg:'看護師「さっきより返事が遅い気がします」'}],
 tips:['まず血液ガスを再検する。30分前（pH 7.22、PaCO₂ 82）と比べる。','設定も漏れも直してあって悪くなっているなら、NPPV で粘る場面ではない。早めに応援を呼ぶ。','吐いたら、最初にマスクを外す。陽圧のままだと吐物を押し込む。','外したら顔を横に向けて吸引し、BVM で換気をつなぐ。落ち着いたら「続けるか挿管かを決める」。'],
 acts:acts(['look','jcs','suc','call','talk','cxr','dec']),
 build(ctx){ctx.s.abgs=[{t:0,ph:7.22,co2:82,onT:0}];ctx.s.secMin=.35;const b=build(ctx,{lung:'pneu',lungX:{hco3:32.5,vdx:.5},co2:86,sec:.5,o2:.5,on:true,bvm:true,set:{ipap:18,epap:6,rr:16,fio2:50},mask:{size:'M',tens:3,how:'strap'},worsen:.55},{
     on:(k,v)=>{const n=ctx.s.n;if(k==='how'&&v==='off'&&n.vom&&ctx.t-ctx.s.vomT<=60)ctx.mark('off');if(k==='how'&&v!=='off'&&n.vom)ctx.deduct('remask',15,'吐物を取らずにマスクを当てた')},
     abg:l=>{ctx.mark('abg');const x=l[l.length-1];if(x.ph<7.2)ctx.log('30分前より悪くなっている','info')},
     tick:dt=>{const n=ctx.s.n;if(!ctx.s.vomT&&ctx.t>=170){ctx.s.vomT=ctx.t;if(!n.linked())return;n.vom=true;slow(ctx);ctx.call('患者が「オエッ」とえずき、マスクの中に吐いた！')}
       if(n.vom&&n.linked()){n.wet=Math.min(1,n.wet+dt/90)}}});return b},
 decide(ctx,v){const n=ctx.s.n;if(v==='go'){ctx.deduct('go',15,'悪化しているのに NPPV を続けると決めた');ctx.log('上級医「設定は直した。それでも悪くなってる。続けても遅れるだけだよ」','call');return}
   if(n.vom){ctx.log('先に口の中をきれいにしよう','info');return}
   ctx.mark('dec');if(!ctx.s.called)ctx.log('まだ誰も呼んでいない。道具も人もそろっていない','info');ctx.s.dec=ctx.t},
 check(ctx,dt){const n=ctx.s.n,p=ctx.patient;if(common(ctx,dt))return;
   if(n.vom&&n.linked()&&ctx.t-ctx.s.vomT>60)ctx.deduct('asp',20,'吐いたまま陽圧をかけ続けた（誤嚥）');
   if(ctx.s.cleared)ctx.mark('clear');if(ctx.s.called)ctx.mark('call');if(ctx.marks.has('clear')||ctx.s.dec||ctx.t>200){if(hold(ctx,dt,'bg',n.bvm.on&&n.bvm.pace!=='fast'&&!n.vom,20))ctx.mark('bag')}
   if(ctx.s.dec&&ctx.s.called&&ctx.t-Math.max(ctx.s.dec,ctx.s.called)>40)ctx.finish(true,'準備を整えて挿管しました。');
   if(ctx.t>1500&&!ctx.s.dec)ctx.finish(false,'NPPV で粘っているうちに呼吸が止まりました。')},
 debrief:`<ul><li>肺炎の合併、多い痰、意識の悪化は、NPPV がうまくいかないサインです。</li><li>漏れ・圧・同調を直しても血液ガスが悪くなるなら、<b>挿管を遅らせません</b>。</li><li>吐いたら <b>外す → 横を向ける → 吸引 → BVM</b>。</li><li>挿管するかどうかは、NPPV を始めるときに本人・家族・上級医と決めておきます。</li></ul>`}
];

/* ================= 画面 ================= */
const TABS=[['lecture','講義'],['scenario','シナリオ演習'],['free','フリー操作']];
const progress=()=>`講義 ${LECTURE.filter(c=>store.get('lec:'+c.id,false)).length}/${LECTURE.length}・シナリオ ${SCN.filter(s=>store.get('best:'+s.id,null)!=null).length}/${SCN.length} クリア`;
const FREE={copd:['COPD 増悪（意識あり）',{lung:'copd',co2:74,o2:.26},PT.copd],narc:['CO₂ ナルコーシス（昏睡）',{lung:'narc',co2:112,o2:.5},PT.narc],peep:['内因性 PEEP が強い COPD',{lung:'copd',lungX:{fl:10,pf:6.2,R:9,C:52,vdx:.34},co2:72,o2:.26,need:'S'},PT.f],acpe:['心原性肺水腫',{lung:'acpe',co2:48,o2:.5,o2name:'リザーバー付きマスク 10 L/min'},{label:'80歳 女性',weight:50,dx:'心原性肺水腫',baseMap:112,baseHr:118,resp:{}}]};
function freeView(body){
  const sim=new D.Sim();let P,a,d,mon;
  const n=el(`<div class="free"><aside class="play-side"><div class="mon-slot"></div>
    <div class="card"><h3>練習の条件</h3><div class="form"><label>患者<select class="f-p">${Object.entries(FREE).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('')}</select></label></div>
      <div class="row" style="margin-top:12px"><div class="spd" role="group" aria-label="時間の速さ">${[1,5,10,30].map(v=>`<button type="button" data-s="${v}" aria-pressed="${v===5}">×${v}</button>`).join('')}</div><button class="btn b-talk" type="button">声をかける</button><button class="btn b-look" type="button">視診・聴診</button><button class="btn b-reset" type="button">リセット</button></div></div>
    <div class="abg-slot"></div><div class="card"><h3>記録</h3><ul class="log"></ul></div></aside><div class="devs dv"></div></div>`);
  body.appendChild(n);D.mod.freeLayout(n);const mk=D.mobileKit(n,()=>P,[['dev','機器'],['side','モニター・記録']],{sim});sim.speed=5;
  const log=(m,c='')=>$('.log',n).prepend(el(`<li><time>${mmss(sim.t)}</time><span class="${c}">${esc(m)}</span></li>`));
  function setup(){
    const f=FREE[$('.f-p',n).value];sim.t=0;$('.log',n).innerHTML='';P=new D.Patient(f[2]);const v=install(P,{...f[1],bvm:true,set:{},mask:{tens:2}});
    v.ev=k=>{if(k==='pull')log('患者がマスクを外した','bad')};
    a=renderPt(P,{onChange:(k,x)=>{if(k==='gauge')log(`ゲージで測った：${x} サイズ`,'info')}});d=renderDev(P,{onChange:(k,x,e)=>{if(k==='set')log(`${SETS.find(s=>s[0]===x)[1]} ${showV(x,e.old)} → ${showV(x,e.v)}`)}});
    const dv=$('.dv',n);dv.innerHTML='';dv.append(a.node,d.node);
    const ms=$('.mon-slot',n);ms.innerHTML='';mon=D.monitor(P,{sim,trend:'spo2',band:f[1].lung==='acpe'?[92,96]:[88,92]});ms.appendChild(mon.node);mon.update(1);
    const as=$('.abg-slot',n);as.innerHTML='';as.appendChild(Ox.abgCard(P,(g,t)=>log('血ガス：'+t,'info')));
  }
  sim.on(dt=>P.tick(dt));sim.onRender((t,r)=>{mk.update(r);a.update(r);d.update(r);mon.update(r)});
  $('.spd',n).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;sim.speed=+b.dataset.s;$$('.spd button',n).forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $('.b-talk',n).addEventListener('click',()=>{if(P.niv.narc()>.55)log('反応がない','info');else{P.niv.talk=1;log('声をかけた。うなずいた','info')}});
  $('.b-look',n).addEventListener('click',()=>log(look({patient:P}),'info'));
  $('.b-reset',n).addEventListener('click',setup);$('.f-p',n).addEventListener('change',setup);setup();sim.start();
  return{leave(){sim.stop()}};
}
const M={id:'nppv',title:'NPPV（マスクの人工呼吸）',progress,tabs:TABS};
D.register({id:'nppv',name:'NPPV',progress,enter(app,sub){
  if(sub.startsWith('play-')){const sc=SCN.find(x=>x.id===sub.slice(5));if(sc){let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#nppv'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}}}}
  const tab=TABS.some(t=>t[0]===sub)?sub:'scenario',body=D.mod.frame(app,tab,M);
  if(tab==='lecture')D.mod.lectureView(body,LECTURE,'nppv');else if(tab==='free')return freeView(body);else D.mod.scenarioList(body,SCN,'nppv');return null}});
D.nppv={E,SCN,LECTURE,build,ACT,acts,okStart,vtOk,common,bandOk,slow,SPD,FREE};
})();
