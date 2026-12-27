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
    timed:nb?(z.tim-t0)/nb:0,miss:z.eff-e0?(z.miss-m0)/(z.eff-e0):0,auto:z.V/c.lung.C};
}
const LUNG={
  copd:{C:46,R:14,fl:6,pm0:18.5,vdA:115,vdx:.42,vco2:.2,shunt:.15,grad:40,hco3:35},
  narc:{C:46,R:14,fl:6,pm0:18,vdA:115,vdx:.36,vco2:.2,shunt:.15,grad:40,hco3:37},
  pneu:{C:34,R:15,fl:5,pm0:18,vdA:115,vdx:.46,vco2:.24,shunt:.26,grad:50,hco3:31},
  acpe:{C:38,R:8,fl:0,pm0:15,vdA:115,vdx:.2,vco2:.23,shunt:.34,grad:55,hco3:23}
};
/* D.Patient を NPPV 用に差し替える。n = {lung,set,mask,need,on,bvm,...} */
function install(p,o={}){
  const lung=Object.assign({},LUNG[o.lung||'copd'],o.lungX||{});
  const n={lung,set:newSet(o.set),mask:newMask(o.mask),need:o.need||'M',on:!!o.on,ready:o.ready!==false,prep:null,
    bvm:{has:!!o.bvm,on:false,pace:'mid',two:false},o2:o.o2??.28,o2name:o.o2name||'鼻カニュラ 1 L/min',
    cs:o.co2||70,dis:.6,disc:o.disc||0,talk:0,startle:0,gas:0,sec:o.sec||0,wet:0,skin:0,meds:0,pullT:0,pulls:0,onT:0,pr:null,prT:9,kx:'',worsen:o.worsen||0,map0:p.baseMap,hr0:p.baseHr,ev:()=>{}};
  p.niv=n;p.co2=o.co2||70;p.resp.hco3=lung.hco3;p.resp.copd=1;p.fio2=o.fio2??n.o2;
  const linked=()=>n.on&&n.mask.how!=='off';
  n.linked=linked;
  n.cond=()=>{const k=narcOf(p),L=n.lung,sup=n.pr&&linked()?clamp(n.pr.vt/(7*p.weight),0,1):0;
    n.sup=sup;const dis=n.dis;
    return{on:linked(),set:n.set,gap:gap(n.mask,n.need,n.set.ipap),
      lung:{C:L.C,R:(L.R*(1-.3*n.meds)+n.sec*14),fl:L.fl*(1-.2*n.meds)*(linked()?1:.4)},
      rrN:mix(17+13*dis,9,k),pm:L.pf&&linked()?L.pf:mix(L.pm0*(.38+.62*dis)*clamp((p.co2-(L.hco3/.6-16))/16,.12,1),L.pm0*.36,k)}};
  const narcOf=q=>sm(q.niv.cs,84,112);n.narc=()=>narcOf(p);
  const calcSp=()=>{const L=n.lung,mp=linked()?n.set.epap+(n.pr?(n.pr.pmean-n.set.epap)*.5:0):0;
    const PA=Math.max(0,p.fio2*713-p.co2/.8);
    const sh=clamp(L.shunt+n.sec*.12+n.wet*.15-Math.max(0,mp-2)*(L.shunt*.055)+Math.max(0,-p.adj.sp)*.012-Math.max(0,p.adj.sp)*.006,.02,.9);
    p.sa=(1-sh)*D.sat(Math.max(18,PA-L.grad))+sh*.6;p.spTarget=p.sa*100};
  p.respCalc=calcSp;
  n.vent=()=>{ // いまの肺胞換気量（L/min）
    const L=n.lung;let rr,vt,va,mask=0;
    if(n.bvm.on&&!linked()){const f={slow:8,mid:14,fast:30}[n.bvm.pace];vt=(n.bvm.two?470:330)*(L.C/48)*(1-n.sec*.4);if(n.bvm.pace==='fast')vt*=.72;rr=Math.max(f,mix(0,p.rrN||0,.0));
      n.pr={vts:[],rr,vt,mv:rr*vt/1000,leak:0,pk:0,pmean:5,timed:0,miss:0};}
    else{const c=n.cond();n.pr=probe(c);p.rrN=c.rrN}
    const q=n.pr,vd=v=>L.vdA+(linked()?15:0)+L.vdx*v+Math.max(0,p.spo2-93)*4;
    va=q.vts.length?q.vts.reduce((a,v)=>a+Math.max(v*.1,v-vd(v)),0)/q.T/1000:q.rr*Math.max(q.vt*.1,q.vt-vd(q.vt))/1000;
    q.va=va;return va};
  p.tick=dt=>{
    p.noise+=((Math.random()-.5)*1.2-p.noise*.08)*Math.min(1,dt);
    if(n.prep!=null&&!n.ready){n.prep-=dt;if(n.prep<=0){n.ready=true;n.ev('ready')}}
    n.prT+=dt;const kx=[n.on,n.mask.how,n.mask.tens,n.mask.size,n.mask.shift>.4,n.bvm.on,n.bvm.pace,n.bvm.two,JSON.stringify(n.set)].join();
    if(n.prT>=5||kx!==n.kx){n.kx=kx;n.prT=0;n.vent()}
    const lk=linked(),q=n.pr,nar=narcOf(p);
    // CO2：産生と肺胞換気のつり合い（無換気なら毎分 2 mmHg ほど上がり、下がるときは体の奥から出てくるぶん遅い）。意識は CO2 に数分遅れてついてくる
    const flx=863*n.lung.vco2-q.va*p.co2;p.co2=clamp(p.co2+flx/(flx>0?85:135)*dt/60+n.worsen*dt/60,28,160);
    n.cs+=(p.co2-n.cs)*(1-Math.exp(-dt/200));
    // 酸素
    const f=lk?n.set.fio2/100:n.bvm.on?.9:n.o2;p.fio2+=(f-p.fio2)*(1-Math.exp(-dt/12));
    calcSp();p.spo2+=(p.spTarget-p.spo2)*(1-Math.exp(-dt/22));
    // 呼吸のつらさ
    const dt0=clamp((p.co2-52)/45,0,.6)+(1-(n.sup||0))*.4+(p.spo2<85?.2:0)+n.sec*.2;n.dis+=(clamp(dt0,0,1)-n.dis)*(1-Math.exp(-dt/90));
    // モニターの呼吸数は胸の動きを数えるので、装置が拾えなかった呼吸も入る
    p.rr+=(Math.max(q.rr||0,n.bvm.on&&!lk?0:p.rrN||0)-p.rr)*(1-Math.exp(-dt/8));
    // 胃に入る空気・痰・皮膚
    if(n.bvm.on&&!lk)n.gas+=dt/60*({slow:.02,mid:.045,fast:.3}[n.bvm.pace]);
    else if(lk&&n.set.ipap>20)n.gas+=dt/60*(n.set.ipap-20)*.004;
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
const E={step,probe,newZ,install,LUNG,gap,newSet,newMask};

/* ================= 見た目 ================= */
document.head.appendChild(el(`<style>
.nv-face{position:relative}.nv-lab{display:block;font-size:13px;color:var(--mut);margin:12px 0 0;font-weight:700}
.nv-lab+.ctl{margin-top:4px}.nv-fit{align-self:center;font-size:14px;flex:1 1 9em}
.nv-bvm{margin-top:14px;padding-top:2px;border-top:1px dashed var(--dev2)}
.nv{background:var(--dev);border-color:var(--dev2)}
.nv-scr{background:#071015;color:#dfeaf2;border-radius:12px;overflow:hidden;border:5px solid #26313a}
.nv-top{display:flex;gap:8px;align-items:center;padding:6px 10px;background:#12212b;font-size:13px;min-height:36px}
.nv-top b{font-size:15px;white-space:nowrap}.nv-al{flex:1;min-width:0;border-radius:6px;padding:2px 8px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8fa6b5;font-size:13px}
.nv-al.on{background:#e4572e;color:#fff}.nv-al.note2{background:#1c4a63;color:#d6f0ff}
.nv-mute{flex:none;border:1px solid #3c5361;background:#1b2d38;color:#dfeaf2;border-radius:8px;min-height:32px;padding:2px 10px;font-size:12px}
.nv-cv{display:block;width:100%;height:250px}
.nv-num{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:#22333e}
.nv-num>div{background:#0b1820;padding:6px 8px;min-width:0}.nv-num small{display:block;font-size:11px;color:#9db4c2;white-space:nowrap}
.nv-num b{font:600 24px/1.1 "Share Tech Mono",monospace;color:#fff}.nv-num .bad b{color:#ff8d6b}.nv-num i{font-style:normal;font-size:10px;color:#7f97a6;margin-left:3px}
.nv-set{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;padding:8px;background:#12212b}
.nv-set button{border:1px solid #35505f;background:linear-gradient(#24404f,#1a303c);color:#fff;border-radius:9px;min-height:56px;padding:4px 2px;line-height:1.15}
.nv-set button small{display:block;font-size:11px;color:#a9c3d1}.nv-set button b{font:600 21px "Share Tech Mono",monospace}
.nv-set button[aria-pressed=true]{background:#ffd23f;color:#1b1600;border-color:#ffd23f}.nv-set button[aria-pressed=true] small{color:#4a3d00}
.nv-set button:disabled{opacity:.35}
.nv-adj{display:flex;gap:8px;align-items:center;padding:8px;background:#0b1820;flex-wrap:wrap}.nv-adj[hidden]{display:none}
.nv-adj .v{flex:1 1 7em;font-size:14px}.nv-adj .v b{font:600 26px "Share Tech Mono",monospace;color:#ffd23f;margin:0 4px}
.nv-adj button{min-height:46px;min-width:52px;border-radius:10px;border:1px solid #47606f;background:#20333f;color:#fff;font-size:18px;font-weight:700}
.nv-adj .ok{background:#2a9a58;border-color:#2a9a58;font-size:15px;padding:0 16px}.nv-adj .no{font-size:14px;font-weight:500;padding:0 12px}
.nv-keys{display:flex;gap:10px;margin-top:12px}.nv-keys .k{flex:1;height:52px;font-size:15px}
.nv-prep{padding:26px 18px;text-align:center;background:#0b1820}.nv-prep p{margin:0 0 12px;color:#cfe0ea;font-size:15px}
.nv-prep .bar{height:8px;border-radius:9px;background:#22333e;overflow:hidden;margin:12px auto 0;max-width:320px}.nv-prep .bar i{display:block;height:100%;background:#3ef0a0}
@media(max-width:520px){.nv-cv{height:200px}.nv-adj .v{flex-basis:100%}.nv-adj button{flex:1}}
.chap table+h3{margin-top:22px}.chap h3{margin-bottom:6px}
.dcard .device-nppv{background:url("artwork/nppv.svg") center/contain no-repeat}
</style>`));

/* 患者のイラスト。o = {who:'m'|'b'|'f', eye:0 開く・1 半開き・2 閉じる, dist:0〜1 苦しさ, cy:青い, rise:胸の上がり 0〜3, rr} */
const LN='#26304d',NW=(w=3.2)=>`stroke="${LN}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
function person(o){
  const sk=o.cy?'#d9c3c0':'#f6d2b0',sh=o.cy?'#bfa5a8':'#e6b48f',lip=o.cy?'#8d7fa3':'#d98a7a',hr=o.who==='f'?'#b9bec9':'#a9afbb',hs=o.who==='f'?'#99a0ae':'#8a91a0';
  const T=(60/Math.max(8,o.rr||16)).toFixed(2),k=[0,2.5,6,10][o.rise||0];
  const an=k?`<animateTransform attributeName="transform" type="translate" values="0 0;0 ${-k};0 0;0 0" keyTimes="0;.35;.75;1" dur="${T}s" repeatCount="indefinite"/>`:'';
  const hairBack=o.who==='f'?`<path d="M96 122C84 54 126 6 180 6S276 54 264 122C268 160 266 190 252 208H108C94 190 92 160 96 122Z" fill="${hs}" ${NW()}/>`:'';
  const hair=o.who==='b'
    ?`<path d="M106 128C94 112 94 82 108 64C112 82 112 104 114 122ZM254 128C266 112 266 82 252 64C248 82 248 104 246 122Z" fill="${hr}" ${NW()}/><path d="M150 34q30-10 60 0M158 44q22-6 44 0" fill="none" stroke="${sh}" stroke-width="2.6" stroke-linecap="round"/>`
    :o.who==='f'
    ?`<path d="M106 130C90 88 100 13 180 12C260 13 270 88 254 130C251 104 246 88 238 76C214 84 188 74 172 52C162 74 134 86 122 82C112 96 109 112 106 130Z" fill="${hr}" ${NW()}/><path d="M172 52Q178 34 196 24M128 44q12-14 28-18M226 44q10 10 15 24" fill="none" stroke="#d3d7df" stroke-width="3" stroke-linecap="round"/>`
    :`<path d="M104 124C92 96 94 62 112 42C126 18 156 8 182 9C216 8 244 24 252 48C266 68 266 98 256 124C254 108 251 94 246 84C240 74 236 68 234 60C220 70 206 66 196 58C186 68 166 70 154 60C146 70 134 72 126 66C122 76 116 82 113 92C109 102 107 112 104 124Z" fill="${hr}" ${NW()}/><path d="M132 32q10-9 22-11M172 22q16-2 28 3M222 38q8 6 11 13" fill="none" stroke="#c9ced8" stroke-width="3" stroke-linecap="round"/>`;
  const eye=x=>{const m=x<180?-1:1;
    if(o.eye===2)return `<path d="M${x-14} 111Q${x} 121 ${x+14} 111" fill="none" ${NW(3.4)}/><path d="M${x-9} 117l-3 4M${x} 119v5M${x+9} 117l3 4" fill="none" ${NW(2)}/>`;
    const h=o.eye===1?5.5:9;return `<path d="M${x-14} 112Q${x} ${112-h*1.5} ${x+14} 112Q${x} ${112+h*1.1} ${x-14} 112Z" fill="#fff" stroke="none"/>
      <clipPath id="${o.id}${x}"><path d="M${x-14} 112Q${x} ${112-h*1.5} ${x+14} 112Q${x} ${112+h*1.1} ${x-14} 112Z"/></clipPath><g clip-path="url(#${o.id}${x})"><circle cx="${x}" cy="112" r="6.4" fill="#3b2f2f"/><circle cx="${x+2}" cy="${o.eye===1?111:109.5}" r="1.9" fill="#fff"/></g>
      <path d="M${x-15} 112Q${x} ${112-h*1.6} ${x+15} 112" fill="none" ${NW(3.4)}/><path d="M${x-11} ${116+h*.35}Q${x} ${119+h*.5} ${x+11} ${116+h*.35}" fill="none" stroke="${sh}" stroke-width="2.4" stroke-linecap="round"/>`};
  const d=o.dist||0,bw=x=>{const m=x<180?1:-1,inn=x+m*15,out=x-m*17;return `<path d="M${out} ${94+d*3}Q${x} ${84-d*1} ${inn} ${90-d*7}" fill="none" stroke="${hs}" stroke-width="6" stroke-linecap="round"/>`};
  const mouth=d>.55||o.eye===2?`<path d="M164 192Q180 ${o.eye===2?184:182} 196 192Q198 207 180 208Q162 207 164 192Z" fill="#7b3a3f" ${NW(2.8)}/><path d="M168 203Q180 197 192 203" stroke="${lip}" stroke-width="4" fill="none" stroke-linecap="round"/>`:`<path d="M162 196Q180 ${200-d*8} 198 196" fill="none" ${NW(3)}/><path d="M172 204h16" stroke="${lip}" stroke-width="3.4" stroke-linecap="round"/>`;
  return `<rect width="360" height="354" fill="#dfeaf2"/>
   <path d="M20 64Q26 14 82 14Q180-6 278 14Q334 14 340 64Q354 150 340 238Q334 276 284 274H76Q26 276 20 238Q6 150 20 64Z" fill="#fff" ${NW()}/><path d="M42 60q10-22 34-24M318 60q-10-22-34-24M38 226q8 22 30 28M322 226q-8 22-30 28" fill="none" stroke="#c4d3df" stroke-width="3" stroke-linecap="round"/>
   ${hairBack}
   <path d="M148 206V258Q180 286 212 258V206Z" fill="${sh}" ${NW()}/>
   <g>${an}<path d="M-14 366C-12 304 36 276 104 264L146 250Q180 292 214 250L256 264C324 276 372 304 374 366Z" fill="#a9cdec" ${NW()}/><path d="M146 250Q152 292 180 316Q208 292 214 250" fill="${sk}" ${NW()}/><path d="M149 247Q160 274 180 274Q200 274 211 247Z" fill="${sh}"/><path d="M138 253Q146 300 180 328Q214 300 222 253" fill="none" stroke="#6fa0c9" stroke-width="5" stroke-linecap="round"/><path d="M60 300q-8 22-8 46M300 300q8 22 8 46" fill="none" stroke="#7fb0d6" stroke-width="3" stroke-linecap="round"/></g>
   <path d="M108 112C92 104 86 122 92 138C96 152 106 156 114 148ZM252 112C268 104 274 122 268 138C264 152 254 156 246 148Z" fill="${sk}" ${NW()}/><path d="M98 122q6 6 5 16M262 122q-6 6-5 16" fill="none" stroke="${sh}" stroke-width="2.6" stroke-linecap="round"/>
   <path d="M106 104C102 50 138 22 180 22S258 50 254 104C256 152 250 186 232 208C214 230 198 238 180 238S146 230 128 208C110 186 104 152 106 104Z" fill="${sk}" ${NW()}/>
   ${o.cy?'':'<ellipse cx="128" cy="150" rx="13" ry="8" fill="#f0a58c" opacity=".45"/><ellipse cx="232" cy="150" rx="13" ry="8" fill="#f0a58c" opacity=".45"/>'}
   ${hair}${d>.45?`<path d="M176 ${92}v-9M184 ${92}v-9" stroke="${sh}" stroke-width="2.6" stroke-linecap="round"/>`:''}
   <path d="M130 128q6 5 14 5M230 128q-6 5-14 5M146 172q-7 9-6 20M214 172q7 9 6 20" fill="none" stroke="${sh}" stroke-width="2.6" stroke-linecap="round"/>
   ${bw(147)}${bw(213)}${eye(147)}${eye(213)}
   <path d="M176 118Q172 146 166 158Q166 168 180 168Q194 168 194 158" fill="none" ${NW(2.8)}/>${mouth}
   ${d>.6&&o.eye<2?`<path d="M246 74q8 12 0 17q-8-5 0-17ZM116 62q7 11 0 15q-7-4 0-15Z" fill="#8fd0f2" ${NW(2)}/>`:''}`;
}
/* 手袋の手。(x,y) はマスクのふち、f=1 で画面の左から */
function glove(x,y,f=1,pinch=true){
  const c='#8fb4ee',st=(d,w)=>`<path d="${d}" fill="none" stroke="${LN}" stroke-width="${w+6}" stroke-linecap="round" stroke-linejoin="round"/>`,fi=(d,w)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const F=[['M-44 34Q-22 40 6 46',12],['M-46 26Q-22 28 8 32',12.5],['M-48 16Q-24 14 6 16',13]],th='M-50 14Q-44-12-14-14',arm='M-124 122Q-92 78-62 40';
  return `<g transform="translate(${x} ${y}) scale(${f} 1)">${st('M-128 128Q-100 88-84 68',42)}${fi('M-128 128Q-100 88-84 68',42).replace(c,'#2f8f86')}${st('M-80 60Q-68 42-52 28',34)}${F.map(([d,w])=>st(d,w)).join('')}${fi('M-80 60Q-68 42-52 28',34)}${F.map(([d,w])=>fi(d,w)).join('')}${st(th,14)}${fi(th,14)}${fi('M-62 40Q-56 26-50 16',26)}<path d="M-96 58l24 20" stroke="${LN}" stroke-width="3" stroke-linecap="round"/></g>`;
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
        if(n.on&&was==='off')n.startle=Math.max(n.startle,clamp((n.set.ipap-9)/14,0,.7)*(d.how==='strap'?1:.45)*(1-n.talk*.5))}
      chg('how',d.how)}
    if(d.sz&&d.sz!==m.size){m.size=d.sz;m.shift=0;chg('size',d.sz)}
    if(d.a==='tight'&&m.tens<5){m.tens++;chg('tens',m.tens)}if(d.a==='loose'&&m.tens>1){m.tens--;chg('tens',m.tens)}
    if(d.a==='refit'){m.shift=0;chg('refit')}if(d.a==='pad'){m.pad=!m.pad;chg('pad',m.pad)}
    if(d.a==='gauge')chg('gauge',n.need);
    if(d.b==='on'){b.on=!b.on;if(b.on&&m.how!=='off'){m.how='off'}chg('bvm',b.on)}
    if((d.b==='two'||d.b==='one')&&b.two!==(d.b==='two')){b.two=d.b==='two';chg('two',b.two)}
    if(d.pace&&d.pace!==b.pace){b.pace=d.pace;chg('pace',d.pace)}
    update()});
  const hose=(d,w=13)=>`<path d="${d}" fill="none" stroke="#7d8b95" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#d3dce2" stroke-width="${w-4}" stroke-dasharray="3 3"/>`;
  const VOM='<path d="M150 186Q180 172 210 186Q220 200 206 207Q180 217 154 207Q140 200 150 186Z" fill="#b4923f" opacity=".82"/>';
  function mask(){
    const k={S:.88,M:1,L:1.16}[m.size],sh=m.shift*9,loose=m.how==='strap'?m.tens:3;
    const strap=m.how==='strap'?`<g fill="none" stroke-linecap="round"><path d="M136 188Q104 186 88 170M224 188Q256 186 272 170" stroke="#26343e" stroke-width="10"/><path d="M168 92Q120 ${loose<3?66:78} 92 90M192 92Q240 ${loose<3?66:78} 268 90" stroke="#26343e" stroke-width="10"/><path d="M136 188Q104 186 88 170M224 188Q256 186 272 170M168 92Q120 ${loose<3?66:78} 92 90M192 92Q240 ${loose<3?66:78} 268 90" stroke="#5f7f92" stroke-width="5"/></g>`:'';
    const q=n.pr&&n.linked()?n.pr.leak:0,air=q>30?[[122,150,-1],[238,150,1]].slice(0,q>55?2:1).map(([x,y,s])=>`<g stroke="#2f9fd0" stroke-width="3.5" fill="none" stroke-linecap="round"><path d="M${x} ${y}q${s*10}-8 ${s*22}-4M${x+s*2} ${y+13}q${s*12}-5 ${s*26} 1"><animate attributeName="opacity" values="1;.2;1" dur=".9s" repeatCount="indefinite"/></path></g>`).join(''):'';
    return strap+`<g transform="translate(${180+sh} ${160+sh*.6}) scale(${k}) translate(-180 -160)">
      <path d="M180 82Q190 82 192 94L196 122Q204 136 224 166Q236 190 222 208Q206 224 180 224Q154 224 138 208Q124 190 136 166Q156 136 164 122L168 94Q170 82 180 82Z" fill="#8fb7cf" fill-opacity=".55" stroke="#26304d" stroke-width="3"/>
      <path d="M180 112Q190 112 195 128Q203 144 215 168Q224 188 213 199Q200 211 180 211Q160 211 147 199Q136 188 145 168Q157 144 165 128Q170 112 180 112Z" fill="#dff1f7" fill-opacity=".62" stroke="#5f8ba3" stroke-width="2"/>
      <path d="M150 176Q156 156 166 140" stroke="#fff" stroke-width="4" fill="none" opacity=".9" stroke-linecap="round"/>
      ${n.vom?VOM:''}${m.pad?'<path d="M171 96h18l3 24h-24z" fill="#e9c9a6" stroke="#b18a62"/>':''}
      <circle cx="180" cy="180" r="17" fill="#e6edf1" stroke="#26304d" stroke-width="2.5"/><circle cx="180" cy="180" r="8" fill="#a9bac5"/></g>`
      +hose(`M${180+sh} ${186+sh*.6}C${184+sh} 236 150 282 60 322`)+`<g stroke="#26304d" stroke-width="1.6"><path d="M168 226l9 3M166 233l9 3M163 240l9 3"/></g>`+air;
  }
  function bvmSvg(){return `<path d="M180 118Q192 118 199 138L222 170Q230 190 216 206Q202 218 180 218Q158 218 144 206Q130 190 138 170L161 138Q168 118 180 118Z" fill="#cfe8f0" fill-opacity=".72" stroke="#26304d" stroke-width="3"/>
    <rect x="168" y="168" width="24" height="24" rx="6" fill="#e4ecef" stroke="#26304d" stroke-width="2"/>${glove(142,158,1)}${b.two?glove(218,158,-1):''}
    <g transform="translate(192 180) rotate(20)"><rect x="0" y="-9" width="22" height="18" fill="#d9e2e7" stroke="#26304d" stroke-width="2"/><g><path d="M22-12Q34-34 74-34Q112-34 122-10V10Q112 34 74 34Q34 34 22 12Z" fill="#5fa7c4" stroke="#26304d" stroke-width="3"/><path d="M46-29Q42 0 46 29M70-33Q66 0 70 33M94-30Q91 0 94 30" stroke="#26304d" stroke-width="2" fill="none" opacity=".55"/>${b.on?`<animateTransform attributeName="transform" type="scale" values="1 1;1 .62;1 1;1 1" keyTimes="0;.18;.42;1" dur="${(60/({slow:8,mid:14,fast:30}[b.pace])).toFixed(2)}s" repeatCount="indefinite"/>`:''}</g></g>`}
  const o2dev=()=>/リザーバー/.test(n.o2name)?`<path d="M180 121Q193 121 199 136L224 168Q231 182 219 200Q211 216 180 219Q149 216 141 200Q129 182 136 168L161 136Q167 121 180 121Z" fill="#b8e9ec" fill-opacity=".4" stroke="#26304d" stroke-width="3"/><path d="M156 226h48q9 34 0 70h-48q-9-34 0-70z" fill="#dff0e6" fill-opacity=".85" stroke="#26304d" stroke-width="2.6"/><path d="M172 214h16v12h-16z" fill="#cfe2ee" stroke="#26304d"/>`
    :`<g fill="none" stroke-linecap="round"><path d="M0 300C60 300 96 270 110 230C116 200 104 170 91 144Q108 132 130 150C150 166 160 160 172 158M269 144Q252 132 230 150C210 166 200 160 188 158" stroke="#315f58" stroke-width="7"/><path d="M0 300C60 300 96 270 110 230C116 200 104 170 91 144Q108 132 130 150C150 166 160 160 172 158M269 144Q252 132 230 150C210 166 200 160 188 158" stroke="#a1d5bd" stroke-width="5"/></g><rect x="168" y="157" width="24" height="9" rx="4" fill="#cfe9d8" stroke="#7fae8f"/>`;
  // 絵に出す様子：目、苦しさ、顔色、胸の上がり（1回換気量に合わせる）
  const look3=()=>{const v=(n.pr?n.pr.vt:0)/p.weight,eye=n.cs>98?2:n.cs>86?1:0;return{eye,dist:eye===2?0:Math.round(Math.max(n.dis*.95,n.linked()&&n.disc>.45?.9:0)*3)/3,cy:p.spo2<84,rise:v<2.5?0:v<4.5?1:v<6.5?2:3,rr:Math.round(p.rr/4)*4}};
  let sig='';
  function draw(){
    let g=person({who,id:pid,...look3()});
    if(n.vom&&m.how==='off')g+=VOM;
    if(m.how!=='off')g+=mask()+(m.how==='hand'?glove(142,158,1)+glove(218,158,-1):'');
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

/* NPPV の装置 */
const SETS=[['mode','モード','',null],['ipap','IPAP','cmH₂O',[4,30,1]],['epap','EPAP','cmH₂O',[3,15,1]],['rr','回数','回/分',[4,30,1]],['ti','吸気時間','秒',[.6,2,.1]],['rise','立ち上がり','',[1,5,1]],['fio2','FiO₂','%',[21,100,1]]];
const showV=(k,v)=>k==='mode'?MODE[v]:k==='ti'?fmt(v,1):String(v);
function renderDev(p,opt={}){
  const n=p.niv,s=n.set,chg=(k,v,o)=>opt.onChange&&opt.onChange(k,v,o);
  const root=el(`<div class="dev nv"><div class="dev-cap"><b>NPPV 装置</b><span>二相性の陽圧・酸素ブレンダー付き</span></div>
    <div class="nv-scr"><div class="nv-top"><b class="nv-mode"></b><span class="nv-al" role="status"></span><button class="nv-mute" type="button">消音</button></div>
      <div class="nv-prep" hidden><p></p><button class="btn pri" type="button">回路を組んで準備する</button><div class="bar" hidden><i style="width:0"></i></div></div>
      <div class="nv-run"><canvas class="nv-cv" role="img" aria-label="圧・流量・換気量の波形"></canvas>
      <div class="nv-num">${[['vt','1回換気量','mL'],['rr','呼吸数','/分'],['mv','分時換気量','L'],['lk','患者リーク','L/分'],['pk','最高圧','cmH₂O'],['sp','自発','%']].map(([k,l,u])=>`<div data-n="${k}"><small>${l}</small><b>--</b><i>${u}</i></div>`).join('')}</div>
      <div class="nv-adj" hidden><span class="v"></span><button type="button" data-j="-1" aria-label="下げる">−</button><button type="button" data-j="1" aria-label="上げる">＋</button><button class="no" type="button" data-j="x">やめる</button><button class="ok" type="button" data-j="ok">適用</button></div>
      <div class="nv-set">${SETS.map(([k,l,u])=>`<button type="button" data-s="${k}" aria-label="${l}を変える"><small>${l}</small><b></b></button>`).join('')}</div></div></div>
    <div class="nv-keys"><button class="k k-start" type="button">換気を開始</button><button class="k k-stop" type="button">待機</button></div></div>`);
  const cv=$('canvas',root),adj=$('.nv-adj',root);let W=0,H=0,cur=null,val=null;
  const fit=()=>{const r=cv.getBoundingClientRect(),d=window.devicePixelRatio||1;if(!r.width)return;W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;cv.getContext('2d').setTransform(d,0,0,d,0,0)};
  if(window.ResizeObserver)new ResizeObserver(fit).observe(cv);
  const R=25,N=300,B={p:new Float32Array(N),f:new Float32Array(N),v:new Float32Array(N),k:new Array(N).fill(''),i:0};let z=newZ(),acc=0,mk='',mute=0,al={},ab=0,shown=1;
  const keys=()=>SETS.forEach(([k])=>{const b=$(`[data-s=${k}]`,root);$('b',b).textContent=showV(k,s[k]);b.disabled=s.mode==='CPAP'&&['ipap','rr','ti','rise'].includes(k)});
  const editor=()=>{keys();adj.hidden=cur==null;$$('[data-s]',root).forEach(b=>b.setAttribute('aria-pressed',b.dataset.s===cur));if(cur==null)return;const d=SETS.find(x=>x[0]===cur);
    $('.v',adj).innerHTML=`${esc(d[1])} ${esc(showV(cur,s[cur]))} →<b>${esc(showV(cur,val))}</b>${esc(d[2])}`};
  root.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
    if(d.s){if(cur===d.s){cur=null}else{cur=d.s;val=s[cur]}editor();return}
    if(d.j){if(cur==null)return;if(d.j==='x'){cur=null}else if(d.j==='ok'){let v=val,old=s[cur];const k=cur;
        if(k==='ipap')v=Math.max(v,s.epap);if(k==='epap')v=Math.min(v,s.ipap);
        if(v!==old){s[k]=v;if(k==='ipap'&&v-old>4&&n.linked())n.startle=Math.min(.7,n.startle+.15);chg('set',k,{v,old})}cur=null}
      else if(cur==='mode'){const M=Object.keys(MODE);val=M[(M.indexOf(val)+(+d.j)+M.length)%M.length]}
      else{const r=SETS.find(x=>x[0]===cur)[3];val=clamp(Math.round((val+r[2]*(+d.j))*10)/10,r[0],r[1])}
      editor();return}
    if(t.classList.contains('nv-mute')){mute=Date.now()+120000;return}
    if(t.classList.contains('k-start')&&!n.on&&n.ready){n.on=true;if(n.mask.how!=='off')n.startle=Math.max(n.startle,clamp((s.ipap-9)/14,0,.7)*(n.mask.how==='strap'?1:.45)*(1-n.talk*.5));chg('power',true)}
    if(t.classList.contains('k-stop')&&n.on){n.on=false;chg('power',false)}
    if(t.closest('.nv-prep'))chg('prep');
  });
  function draw(){
    if(!W)fit();if(!W)return;const c=cv.getContext('2d');c.fillStyle='#071015';c.fillRect(0,0,W,H);const X=i=>W*i/(N-1);c.font='11px "Zen Kaku Gothic New",sans-serif';
    const lane=[['圧 cmH₂O',B.p,0,Math.max(20,Math.ceil((Math.max(s.ipap,s.epap)+4)/10)*10),'#ffe14d'],['流量 L/分',B.f,-80,80,'#3ef06a'],['換気量 mL',B.v,0,800,'#4fe0ff']],h=H/3;
    lane.forEach(([l,b,lo,hi,col],j)=>{const y0=j*h,Y=v=>y0+h-5-(clamp(v,lo,hi)-lo)/(hi-lo)*(h-20);
      c.strokeStyle='#1d2f3a';c.lineWidth=1;c.beginPath();c.moveTo(0,Y(lo<0?0:lo));c.lineTo(W,Y(lo<0?0:lo));c.stroke();
      c.fillStyle='#7f97a6';c.textAlign='right';c.fillText(String(hi),W-3,y0+12);
      c.fillStyle=col;c.textAlign='left';c.fillText(l,5,y0+12);c.strokeStyle=col;c.lineWidth=1.7;c.beginPath();let pen=0;
      for(let i=0;i<N;i++){if((i-B.i+N)%N<6){pen=0;continue}const x=X(i),y=Y(b[i]);pen?c.lineTo(x,y):c.moveTo(x,y);pen=1}c.stroke();
      if(!j){c.textAlign='center';c.font='bold 12px "Share Tech Mono",monospace';for(let i=0;i<N;i++)if(B.k[i]&&X(i)>64&&X(i)<W-26){c.fillStyle=B.k[i]==='S'?'#9ff0c4':'#ffb0a0';c.fillText(B.k[i],X(i)+4,y0+12)}c.font='11px "Zen Kaku Gothic New",sans-serif'}});
    if(!n.on){c.fillStyle='rgba(7,16,21,.72)';c.fillRect(0,0,W,H);c.fillStyle='#cfe0ea';c.textAlign='center';c.font='bold 17px "Zen Kaku Gothic New",sans-serif';c.fillText('待機中',W/2,H/2+5)}
  }
  function alarms(rdt){
    const q=n.pr||{},L=[],lk=n.linked();
    if(n.on&&!lk)L.push(['off','回路外れ・低圧']);
    if(lk){if(q.leak>55)L.push(['leak','リーク大']);if(q.vt*(q.vts.length?1:0)<p.weight*4.5)L.push(['vt','低換気量']);if(q.rr>32)L.push(['rr','頻呼吸'])}
    const on=new Set(L.map(x=>x[0]));Object.keys(al).forEach(k=>{if(!on.has(k))delete al[k]});L.forEach(([k])=>al[k]=(al[k]||0)+rdt);
    const A=L.filter(([k])=>al[k]>(k==='off'?2:8)),a=$('.nv-al',root),quiet=mute>Date.now();
    a.classList.toggle('on',!!A.length);root.classList.toggle('al-in',!!A.length);a.classList.toggle('al-on',!!A.length);
    const back=lk&&!A.length&&q.timed>.7;a.classList.toggle('note2',!!back);
    a.textContent=A.length?A.map(x=>x[1]).join('・')+(quiet?'（消音中）':''):back?'自発が弱い：バックアップで換気中':n.on?'アラームなし':'';
    if(A.length&&!quiet&&rdt>0){ab-=rdt;if(ab<=0){D.beep(A[0][0]==='off'?1050:880,.16,.04);ab=1.6}}
  }
  function update(rdt){
    rdt=rdt||0;const prep=$('.nv-prep',root);prep.hidden=n.ready;$('.nv-run',root).hidden=!n.ready;
    if(!n.ready){const g=n.prep!=null;$('p',prep).textContent=g?'回路とマスクをつなぎ、電源と酸素を確認しています…':'装置はベッドサイドにあります。回路とマスクはまだつないでいません。';$('button',prep).hidden=g;$('.bar',prep).hidden=!g;if(g)$('.bar i',prep).style.width=(100*(1-n.prep/n.prepT)).toFixed(0)+'%'}
    $('.k-start',root).disabled=!n.ready||n.on;$('.k-stop',root).disabled=!n.on;
    if(n.ready){
      if(rdt>0&&n.on){const c=n.cond(),h=1/R/8;if(z.warm!==c.on){z.warm=c.on;if(c.on)for(let i=0;i<1200;i++){const q0=z.Q;step(z,c,.01);if(q0<=.01&&z.Q>.01)z.b0=z.V}}acc+=Math.min(rdt,.25);while(acc>=1/R){acc-=1/R;let k='';for(let i=0;i<8;i++){const q0=z.Q,ev=step(z,c,h);if(ev==='S'||ev==='T')k=ev;if(q0<=.01&&z.Q>.01)z.b0=z.V}
        const lk=n.linked(),i=B.i;B.p[i]=z.P;B.f[i]=lk?z.Q*60:0;B.v[i]=lk?Math.max(0,z.V-(z.b0||0)):0;B.k[i]=k;B.i=(i+1)%N}}
      draw();shown+=rdt;
      if(shown>.4){alarms(Math.min(1,shown));shown=0;const q=n.pr,lk=n.linked(),set=(k,v,bad)=>{const d=$(`[data-n=${k}]`,root);$('b',d).textContent=v;d.classList.toggle('bad',!!bad)};
        set('vt',lk?Math.round(q.vt/5)*5:'--',lk&&q.vt<p.weight*5.5);set('rr',lk?Math.round(q.rr):'--',lk&&q.rr>30);set('mv',lk?fmt(q.mv,1):'--');set('lk',lk?Math.round(q.leak):n.on?'>99':'--',lk?q.leak>40:n.on);set('pk',lk?Math.round(q.pk):'--');set('sp',lk?(s.mode==='CPAP'?'--':Math.round((1-q.timed)*100)):'--');
        $('.nv-mode',root).textContent=MODE[s.mode];$('.nv-mute',root).textContent=mute>Date.now()?'消音中':'消音';
        keys()}
    }else alarms(0);
  }
  update(0);return{node:root,update};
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
  <div class="key"><b>HFNC との違い</b>HFNC は換気をほとんど助けません。CO₂ がたまって pH が下がっているなら、NPPV を考えます。</div>`,
 quiz:[{q:'PaCO₂ を下げたい。まず動かすのは？',o:['IPAP を上げる','EPAP を上げる','FiO₂ を上げる','CPAP にする'],a:0,ex:'IPAP と EPAP の差（PS）が増えると、1回換気量が増えて CO₂ が下がります。EPAP だけ上げると差が縮みます。'}]},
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
{id:'n-set',part:'設定',try:'n1',title:'始める設定と、上げ方',point:'S/T、<b>EPAP 4・IPAP 8〜10・回数 15</b> あたりから。<br>慣れたら IPAP を上げ、<b>1回換気量 6〜10 mL/kg</b> と呼吸数・PaCO₂ を見る。',html:`
  <table class="stack"><thead><tr><th></th><th>日本呼吸器学会（COPD 増悪）</th><th>BTS/ICS 2016</th></tr></thead><tbody>
  <tr><td><b>IPAP</b></td><td>8〜10 から</td><td>15 くらいから</td></tr><tr><td><b>EPAP</b></td><td>4</td><td>3 以上</td></tr>
  <tr><td><b>上げ方</b></td><td>楽さ・PaCO₂・1回換気量・呼吸数を見て上げる</td><td>10〜30分で 20〜30 へ</td></tr>
  <tr><td><b>SpO₂</b></td><td>90% を保つ</td><td>88〜92%</td></tr></tbody></table>
  <p>バックアップ回数は 15 回/分前後から（日本呼吸器学会、急性期の一般的な設定）。開始の圧は資料で違います。共通しているのは、<b>始めた圧のままにしない</b>ことです。</p>
  <h3>困ったら、どこを動かすか</h3><table class="stack"><thead><tr><th>困っていること</th><th>動かすもの</th></tr></thead><tbody>
  <tr><td>CO₂ が下がらない</td><td>漏れを直す → <b>IPAP を上げる</b></td></tr><tr><td>SpO₂ が低い</td><td>FiO₂ を上げる、EPAP を上げる（<b>IPAP も同じだけ</b>上げないと PS が減る）</td></tr>
  <tr><td>吸おうとしても入ってこない</td><td>漏れを直す → EPAP を 4 → 6 → 8 と上げてみる</td></tr><tr><td>SpO₂ が 95% を超える</td><td>FiO₂ を下げる</td></tr></tbody></table>`,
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
  if(n.sec>.3)a.push('ゴロゴロと痰の音');else a.push(n.lung.fl?'呼気延長と wheeze':'両側に coarse crackles');if(n.gas>.6)a.push('お腹が張っている');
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
    if(k==='set')ctx.log(`${NM[v]} ${showV(v,e.old)} → ${showV(v,e.v)}${UN[v]}`);if(k==='power')ctx.log(v?'NPPV を開始した':'NPPV を待機にした');
    if(k==='prep'&&!n.ready&&n.prep==null){
      if(n.bvm.on&&n.bvm.two&&!(ctx.s.called&&ctx.t-ctx.s.called>30)){ctx.log(ctx.s.called?'2人とも BVM で手がふさがっている。応援がもうすぐ着く':'2人とも BVM で手がふさがっている。組み立てる人がいない','info');D.toast('手が足りません');return}
      n.prep=n.prepT=ctx.s.called?75:130;ctx.log('NPPV の回路を組み始めた')}
    x.on&&x.on(k,v,e)};
  const a=renderPt(p,{onChange:on}),d=renderDev(p,{onChange:on});
  const g=Ox.abgCard(p,(r,t)=>{const l=ctx.s.abgs=ctx.s.abgs||[];l.push({t:ctx.t,ph:r.ph,co2:r.paco2,onT:n.onT});ctx.log('血ガス：'+t,'info');x.abg&&x.abg(l)});
  return{nodes:[a.node,d.node,g],tick:dt=>x.tick&&x.tick(dt),update:r=>{a.update(r);d.update(r)}};
}
const okStart=s=>s.mode!=='CPAP'&&s.ipap>=8&&s.ipap<=15&&s.epap>=3&&s.epap<=6&&s.rr>=10&&s.rr<=22;
const vtOk=(n,v=330)=>n.linked()&&n.pr.vt>=v&&n.pr.leak<=45;
/* どのシナリオでも見る失敗 */
function common(ctx,dt){
  const p=ctx.patient,n=p.niv;
  if(hold(ctx,dt,'tight',n.linked()&&n.mask.how==='strap'&&n.mask.tens>=5,120))ctx.deduct('tight',8,'ベルトを締めすぎた（鼻の付け根の傷のもと）');
  if(hold(ctx,dt,'cpap',n.linked()&&n.set.mode==='CPAP',60))ctx.deduct('cpap',12,'CPAP では換気を助けられず、CO₂ が下がらない');
  if(hold(ctx,dt,'hio2',n.linked()&&p.spo2>95.5,600))ctx.deduct('hio2',8,'SpO₂ 95% 超えが10分以上続いた（酸素の上げすぎ）');
  if(hold(ctx,dt,'lost',n.on&&n.mask.how==='off'&&!n.bvm.on&&!n.vom,120))ctx.deduct('lost',10,'マスクが外れたまま2分以上たった');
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
 steps:[['size','① ゲージで測ってサイズを合わせる'],['hand','② 換気を開始して、マスクを手で当てる'],['strap','③ ベルトで固定し、リークを 40 以下に'],['ipap','④ IPAP を 14 に上げる'],['fio2','⑤ FiO₂ を動かして SpO₂ 88〜92%'],['look','⑥ 視診・聴診する'],['abg','⑦ 血液ガスを測る']],
 tips:['① 「患者とマスク」の「ゲージで測る」を押し、記録に出たサイズを選ぶ。','② 装置の「換気を開始」→ マスクの「手で当てる」。胸の上がりと波形を見る。','③ 「ベルトで固定」。リークが多いときは「当て直す」→ それでもだめなら1段だけ「締める」。','④ 装置の「IPAP」を押す → ＋で 14 → 「適用」。1回換気量が増えるのを見る。','⑤ 装置の「FiO₂」を下げる。SpO₂ が落ち着くまで少し待つ（右上の速さで早送りできる）。','⑥ 「処置・評価」の「視診・聴診する」。','⑦ 「検査」の「血液ガスを測る」。'],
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
 tips:['まず「処置・評価」から声をかける。何をされるか分からないままマスクを当てると、外されてしまう。','ゲージで測ってサイズを選ぶ。設定は S/T、IPAP 8〜10、EPAP 4〜5、回数 15 くらいから。','換気を開始して「手で当てる」。20秒以上つき合ってから「ベルトで固定」。','低い圧のままでは CO₂ は下がらない。2 cmH₂O くらいずつ IPAP を上げ、1回換気量 6〜10 mL/kg を目標に。','SpO₂ が 92% を超えたら FiO₂ を下げる。速さを ×10 や ×30 にして30分待ち、血液ガスを測る。'],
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
D.nppv={E,SCN,LECTURE};
})();
