/* 医療機器道場 — 段位認定（初段〜五段）
   各段は複数の機器・複数の出来事を1人の患者で扱う認定試験。60点以上で合格し、次の段が受けられる。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,toast,clamp}=D;
const O=D.oxygen,P=D.pump,Dr=D.drain;
const hold=(ctx,dt,k,c,sec)=>{ctx.s['h_'+k]=c?(ctx.s['h_'+k]||0)+dt:0;return ctx.s['h_'+k]>=sec};
const setSpeed=(ctx,v)=>{ctx.sim.speed=v;$$('.play .spd button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===v))};
/* 持ち時間（実時間・秒）。最初に呼ばれた時から数え、過ぎたら一度だけ true。上級医や看護師が代わりに対応して先へ進める（その課題は未達成のまま） */
const due=(ctx,k,sec)=>{const s=ctx.s;if(s['bx_'+k])return false;if(s['bs_'+k]==null)s['bs_'+k]=ctx.rt;const rem=sec-(ctx.rt-s['bs_'+k]);ctx.noteDue&&ctx.noteDue(rem);if(rem<=0){s['bx_'+k]=1;return true}return false};
const byStaff=(ctx,msg,fn)=>{ctx.s.staff=1;try{fn&&fn()}finally{ctx.s.staff=0}ctx.call(msg);ctx.log('持ち時間を過ぎたため、代わりに対応してもらった','bad')};
const syrStaff=(sp,rate,fresh)=>{sp.running=false;sp.alarm=null;sp.ff=false;if(fresh||!sp.syringe){sp.syringe=null;sp.setSyringe(P.NAD({primed:true}))}
  sp.syringe.primed=true;sp.seated=true;sp.slack=0;sp.stored=0;sp.connected=true;sp.stopcock=true;sp.rate=rate;sp.start()};
const setOrder=(ctx,html)=>{const o=$('.play .order .o-body');if(o)o.innerHTML=html;try{ctx.mk.notify('order')}catch(e){}};
const EXAM_NOTE='<p class="note">認定試験です。ヒントは出ません。<b>60点以上で合格</b>です。</p>';

/* ---------------- 初段 ---------------- */
const DAN1={id:'dan1',dedStep:{swap:'iv',ivset:'iv'},exam:true,hideSteps:true,title:'初段 認定試験',speed:5,limit:600,
 patient:{label:'80歳 女性',weight:45,dx:'肺炎・脱水',baseMap:76,baseHr:104,resp:{shunt:.12,grad:40,pif:30,rrBase:24,sv:.65}},
 monitor:{trend:'spo2',band:[92,96]},
 lead:`<dl class="ptc"><dt>患者</dt><dd>80歳 女性　体重 45 kg</dd><dt>既往</dt><dd>高血圧</dd><dt>バイタル</dt><dd>室内気で SpO₂ 89%、呼吸数 24 回/分、血圧 108/62 mmHg、脈拍 104 回/分</dd></dl><p>3日前から咳と発熱があり、食事がとれなくなって家族に連れられて来院しました。肺炎と脱水の診断で一般病棟に入院します。あなたは病棟の担当医です。</p>${EXAM_NOTE}`,
 order:`<div class="rx">① 酸素：SpO₂ 92〜96% を目標に</div><div class="rx">② ソルアセトF 500 mL　80 mL/h</div><p>CO₂ 貯留のリスク：なし</p>`,
 steps:[['o2','酸素を適切なデバイスで早く始める',1],['band','SpO₂ を 92〜96% に合わせる',1],['load','輸液セットを正しく装着して送液する',1],['iv','流量 80・予定量 500 で開始する',2],['occ','閉塞アラームの原因を見つけて再開する',2],['keep','酸素と点滴を安定して続ける',1]],
 debrief:`<ul><li>軽い低酸素は鼻カニュラ 1〜3 L/min。いきなりリザーバーマスクにしない。</li><li>輸液ポンプは「流量」と「予定量」の入れ違いに注意。</li><li>採血などで側管を使ったあとは、<b>三方活栓の向き</b>を必ず戻す。閉塞アラームはポンプより下をたどる。</li></ul>`,
 build(ctx){
  const p=ctx.patient,st=O.newState(),ip=new P.InfusionPump({patient:p,bag:{name:'ソルアセトF 500 mL',vol:500,size:500}});ctx.s.st=st;ctx.s.ip=ip;
  const on=(k,v)=>{ctx.s.o2T=1;if(k==='device'){ctx.log(`デバイス：${O.DEV[v]}`,'info');if(v==='rm'||v==='hf')ctx.deduct('over',10,`${O.DEV[v]}は過剰`)}if(k==='wall')ctx.log(`酸素 ${v} L/min`)};
  ip.on((t)=>{
    if(ctx.s.staff)return;
    if(t==='start'){ctx.s.ivOn=1;ctx.log(`輸液開始 ${ip.rate} mL/h・予定量 ${ip.vtbi} mL`,'info');
      if(ip.rate===80&&ip.vtbi===500)ctx.mark('iv');else if(ip.rate===500&&ip.vtbi===80)ctx.deduct('swap',30,'流量と予定量の入れ違い（500 mL/h で開始）');else ctx.deduct('ivset',10,`指示と違う設定（${ip.rate} mL/h・${ip.vtbi} mL）`);
      if(!ip.clampOpen)ctx.deduct('clamp',5,'クレンメを閉じたまま開始した');
      if(ctx.s.occT&&ip.stopcock)ctx.mark('occ')}
    if(t==='freeflow')ctx.deduct('ff',15,'ドアを開けたままクレンメを開け、フリーフローを起こした');
    if(t==='occlusion')ctx.log('輸液ポンプ：閉塞アラーム','bad');
  });
  const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']}),iv=P.renderInfusion(ip,{label:'ソルアセトF 500 mL'});
  return{nodes:[f.node,w.node,iv.node],tick:dt=>{O.tickState(st,p,dt,st.wall);ip.tick(dt)},update:r=>{w.update(r);f.update(r);iv.update(r)}};
 },
 check(ctx,dt){
  const s=ctx.s,p=ctx.patient,st=s.st,ip=s.ip;
  if(st.device!=='none'&&p.spo2>=92&&ctx.t<300&&!s.nO2)ctx.mark('o2');
  if(st.device==='none'&&due(ctx,'o2',90))byStaff(ctx,'看護師「SpO₂ が低いままなので、鼻カニュラ 2 L で酸素を始めておきますね」',()=>{st.device='nc';st.wall=2;s.nO2=1;s.o2T=0});
  if(!ip.running&&!s.ivOn&&due(ctx,'iv',180))byStaff(ctx,'看護師「点滴は指示どおり、80 mL/h・予定量 500 mL で始めておきました」',()=>{ip.alarm=null;ip.loaded=true;ip.doorOpen=false;ip.clampOpen=true;ip.stopcock=true;ip.rate=80;ip.vtbi=500;ip.start();s.nIV=1});
  if(hold(ctx,dt,'sm',st.device==='sm'&&st.wall<5,20))ctx.deduct('smlow',10,'簡易酸素マスクを 5 L/min 未満で使った');
  if(hold(ctx,dt,'nc',st.device==='nc'&&st.wall>5,20))ctx.deduct('nchi',5,'鼻カニュラを 6 L/min 以上にした');
  if(hold(ctx,dt,'band',p.spo2>=92&&p.spo2<=96.4&&st.device!=='none'&&(!s.nO2||s.o2T),120))ctx.mark('band');
  if(ip.running&&ip.flowNow>0&&!ip.doorOpen&&!s.nIV)ctx.mark('load');
  if(!s.evQ&&ip.running&&((ctx.marks.has('iv')&&ctx.marks.has('band'))||ctx.rt>=240))s.evQ=ctx.t+45;
  if(s.evQ&&!s.occT&&ctx.t>=s.evQ){s.occT=ctx.t;ip.stopcock=false;ctx.log('看護師が点滴の側管から採血しました','info')}
  if(s.occT&&!ctx.marks.has('occ')&&!s.nOcc&&due(ctx,'occ',90))byStaff(ctx,'看護師「閉塞アラームでした。採血のあと三方活栓が閉じたままだったので、開けて再開しました」',()=>{
    ip.running=false;ip.alarm=null;ip.stored=0;ip.stopcock=true;ip.clampOpen=true;ip.loaded=true;ip.doorOpen=false;if(!(ip.rate>0)||!(ip.vtbi>0)){ip.rate=80;ip.vtbi=500}if(ip.infused>=ip.vtbi)ip.infused=0;ip.start();s.nOcc=1});
  if(ctx.marks.has('occ')||s.nOcc){const ok=ip.running&&ip.flowNow>0&&p.spo2>=91.5&&p.spo2<=96.5;
    if(hold(ctx,dt,'keep',ok,120)){if(!s.nOcc)ctx.mark('keep');ctx.finish(true,'酸素と点滴を続けたまま、観察時間が終わりました。');return}
    if(due(ctx,'end',150)){ctx.finish(true,'観察時間が終わりました。');return}}
 }
};

/* ---------------- 二段 ---------------- */
const DAN2={id:'dan2',dedStep:{noprimeA:'prime',noprimeC:'swap',x10:'start',gamma:'start',swapng:'swap',bolus:'rel'},exam:true,hideSteps:true,title:'二段 認定試験',speed:10,limit:900,
 patient:{label:'68歳 男性',weight:60,dx:'敗血症性ショック',baseMap:55,baseHr:118,spo2:95},
 lead:`<dl class="ptc"><dt>患者</dt><dd>68歳 男性　体重 60 kg</dd><dt>既往</dt><dd>糖尿病</dd><dt>バイタル</dt><dd>血圧 78/44 mmHg（MAP 55）、脈拍 118 回/分、SpO₂ 95%（鼻カニュラ 2 L）</dd></dl><p>2日前から発熱と排尿時痛があり、今朝から意識がぼんやりして救急搬送されました。尿路感染による敗血症性ショックで、初期輸液のあとも血圧が上がりません。中心静脈カテーテルが入っています。ICU に入室し、あなたが担当します。</p>${EXAM_NOTE}`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">ノルアドレナリン 3 mg＋生食 → 50 mL（60 µg/mL）<br>0.05 γ で開始、MAP 65 未満なら 0.05 γ ずつ増量（上限 0.3 γ）</div>`,
 steps:[['set','シリンジを装着し押子を固定する',1],['prime','接続前にプライミングする',1],['start','0.05 γ（3.0 mL/h）で開始する',2],['map','0.05 γ ずつ増量し MAP 65 以上にする',2],['rel','閉塞：圧を逃がしてから三方活栓を開ける',2],['occ','閉塞のあと同じ流量で再開する',1],['swap','シリンジ交換：プライミング済みで中断2分以内',2],['keep','交換後も MAP 65 以上を保つ',1]],
 debrief:`<ul><li>γ計算：0.05 γ × 60 kg × 60 ÷ 60 µg/mL ＝ 3 mL/h。</li><li>閉塞は「止める → 圧を逃がす → 開ける → 再開」。</li><li>シリンジ交換は接続前のプライミングと手早さ。中断はそのまま血圧低下になります。</li></ul>`,
 build(ctx){
  const p=ctx.patient,s=ctx.s,sp=new P.SyringePump({patient:p,connected:false});s.sp=sp;s.ph='A';let n=0;
  sp.on((t,v)=>{
    if(s.staff)return;
    if(t==='primed'){if(s.ph==='A')ctx.mark('prime');if(s.ph==='C')s.newPrimed=true}
    if(t==='connect'&&v&&sp.syringe&&!sp.syringe.primed)ctx.deduct('noprime'+s.ph,10,'プライミングせずに接続した');
    if(t==='ffbolus')ctx.deduct('ffb',20,'接続したまま早送りした（ボーラス）');
    if(t==='start'){ctx.log(`開始 ${fmt(sp.rate)} mL/h（${fmt(sp.gamma,3)} γ）`,'info');
      if(s.ph==='A'&&!s.started){s.started=true;if(sp.rate>=25)ctx.deduct('x10',30,'10倍量で開始した');else if(Math.abs(sp.rate-3)<.05)ctx.mark('start');else ctx.deduct('gamma',15,`開始流量 ${fmt(sp.rate)} mL/h（0.05 γ ＝ 3.0 mL/h）`)}
      if(s.ph==='B'&&sp.stopcock&&Math.abs(sp.rate-s.rateB)<.05)ctx.mark('occ');
      if(s.ph==='C'&&sp.syringe!==s.old&&!s.newStart){s.newStart=ctx.t;const g=ctx.t-(s.stopT??ctx.t);if(g<=120&&s.newPrimed&&Math.abs(sp.rate-s.rateC)<.05)ctx.mark('swap');else ctx.deduct('swapng',10,`交換の中断 ${D.mmss(g)}${s.newPrimed?'':'・プライミングなし'}`)}}
    if(t==='rate'&&s.ph==='A'&&s.started&&v.v>v.old+3.05)ctx.deduct('jump',10,'一度に 0.05 γ を超えて増量した');
    if(t==='release'&&v>0&&!sp.stopcock&&s.ph==='B')ctx.mark('rel');
    if(t==='relbolus'&&v>.15)ctx.deduct('bolus',20,`圧を逃がさずに開けた（${fmt(v,2)} mL がボーラス）`);
    if(t==='alarm')ctx.log('シリンジポンプ：'+v.msg,'bad');
  });
  const v=P.renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',supply:()=>n<2?(n++,P.NAD()):null});
  const tray=el(`<div class="tray"><h3>準備台</h3><p>ノルアドレナリン 3 mg/50 mL（60 µg/mL）延長チューブ付き。交換用もここから取ります。</p></div>`);
  return{nodes:[v.node,tray],tick:dt=>sp.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){
  const s=ctx.s,sp=s.sp,p=ctx.patient;
  if(sp.syringe&&sp.seated&&!s.nA&&!s.nA2)ctx.mark('set');
  if(p.map>95)ctx.deduct('hyper',10,'MAP 95 を超えた');
  if(s.ph!=='A'&&p.map<55)ctx.deduct('low'+s.ph,10,'MAP 55 未満になった');
  const toB=()=>{s.ph='B';s.rateB=sp.rate;sp.elapse(7200);setSpeed(ctx,1);sp.stopcock=false;sp.stored=.7;
    setOrder(ctx,`<p>（2時間後）MAP 68 前後で安定していました。看護師が CV から採血したあと、ポンプのアラームが鳴りそうです。</p><div class="rx">ノルアドレナリン ${fmt(sp.rate)} mL/h で継続</div>`);ctx.log('（2時間後）CV から採血が行われた','info')};
  const toC=()=>{s.ph='C';s.rateC=sp.rate;s.old=sp.syringe;sp.drainTo(2.9);sp.nearWarned=false;setSpeed(ctx,1);
    setOrder(ctx,`<p>（7時間後）シリンジの残量が少なくなりました。交換用は準備台にあります。2台目のポンプはありません。</p><div class="rx">ノルアドレナリン ${fmt(sp.rate)} mL/h で継続</div>`);ctx.log('（7時間後）残量が少なくなった','info')};
  if(s.ph==='A'){
    if(!sp.running&&!s.started&&due(ctx,'a1',120))byStaff(ctx,'上級医「まだ始まっていないね。0.05 γ、3.0 mL/h で始めておくよ」',()=>{syrStaff(sp,3);s.started=true;s.nA=1});
    if(hold(ctx,dt,'mapA',sp.running&&sp.connected&&p.map>=65,120)){if(!s.nA2)ctx.mark('map');toB()}
    else if(!s.nA2&&due(ctx,'a2',300))byStaff(ctx,'上級医「MAP が上がらないね。0.1 γ、6.0 mL/h にしよう」',()=>{if(!(sp.running&&sp.connected&&sp.stopcock))syrStaff(sp,6);else sp.rate=6;s.nA2=1});
    else if(due(ctx,'a3',420)){if(!(sp.running&&sp.connected))byStaff(ctx,'上級医「ポンプを動かしておくよ」',()=>syrStaff(sp,sp.rate||6));toB()}}
  else if(s.ph==='B'){
    if(!ctx.marks.has('occ')&&!s.nB&&due(ctx,'b1',90))byStaff(ctx,'看護師「閉塞アラームでした。止めて圧を逃がしてから三方活栓を開け、同じ流量で再開しました」',()=>{sp.running=false;sp.alarm=null;sp.stored=0;sp.stopcock=true;sp.connected=true;sp.rate=s.rateB;sp.start();s.nB=1});
    if((ctx.marks.has('occ')||s.nB)&&hold(ctx,dt,'mapB',sp.running&&sp.stopcock&&p.map>=65,60))toC();
    else if(due(ctx,'b2',180))toC()}
  else if(s.ph==='C'){if(s.stopT==null&&!(sp.running&&sp.syringe===s.old))s.stopT=ctx.t;
    if(s.newStart==null&&due(ctx,'c1',120))byStaff(ctx,'看護師「新しいシリンジに交換して、同じ流量で再開しました」',()=>{syrStaff(sp,s.rateC,true);s.newStart=ctx.t;s.nC=1});
    if(s.newStart!=null&&hold(ctx,dt,'keepC',sp.running&&sp.connected&&sp.syringe!==s.old&&p.map>=63,120)){if(!s.nC)ctx.mark('keep');ctx.finish(true,s.nC?'観察時間が終わりました。':'ノルアドレナリンを安全に管理できました。');return}
    if(s.newStart!=null&&due(ctx,'c2',150)){ctx.finish(true,'観察時間が終わりました。');return}}
 }
};

/* ---------------- 三段 ---------------- */
const NV=D.nppv;
const DAN3={id:'dan3',dedStep:{calcng:'calc',ncpap:'nset',nhi:'nband'},exam:true,hideSteps:true,title:'三段 認定試験',speed:10,speeds:[1,2,5,10,30],limit:1320,
 patient:{label:'72歳 男性',weight:55,dx:'COPD 急性増悪',baseMap:88,baseHr:108,resp:{shunt:.1,grad:30,pif:30,rrBase:26,copd:4.5,co2Base:58,hco3:34,sv:.6}},
 monitor:{trend:'spo2',band:[88,92]},
 lead:`<dl class="ptc"><dt>患者</dt><dd>72歳 男性　体重 55 kg</dd><dt>既往</dt><dd>COPD（外来通院中、在宅酸素なし）、喫煙 50 pack-years</dd><dt>バイタル</dt><dd>SpO₂ 99%（リザーバー付きマスク 10 L/min）、呼吸数 26 回/分、血圧 132/78 mmHg、脈拍 108 回/分</dd></dl><p>数日前に風邪をひいてから息切れが悪化し、救急隊がリザーバー付きマスク 10 L/min で搬送してきました。来院後、しだいにうとうとしています。あなたが救急外来で担当します。</p>${EXAM_NOTE}`,
 order:`<div class="rx">目標 SpO₂ 88〜92%</div><p>CO₂ 貯留リスク：<b>あり</b></p>`,
 steps:[['abg1','血液ガスで CO₂ 貯留を確かめる',1],['dev','調節できるデバイスに替える',2],['band','SpO₂ 88〜92% で PaCO₂ を下げる',2],['abg2','変更後に血液ガスを再検する',1],['calc','ボンベの使える時間を計算する',1],['pick','足りるボンベ・同じ流量で搬送する',2],['close','帰室後に壁へ戻し元栓を閉める',1],
  ['nset','NPPV：S/T で低めの圧から始める',2],['nfit','NPPV：手で当てて慣らし、固定して漏れを 40 以下に',1],['nup','NPPV：IPAP を上げ、1回換気量 330 mL 以上に',2],['nband','NPPV：SpO₂ 88〜92% に合わせる',1],['nabg','NPPV：30分〜1時間で血液ガスを再検する',2]],
 debrief:`<ul><li>SpO₂ が高いのに意識が悪いときは CO₂ を疑い、血液ガスで確かめる。</li><li>酸素は止めずに、ベンチュリ 24〜28% や鼻カニュラ低流量へ。</li><li>ボンベ：内容積 × 圧力 × 10 × 0.8 ÷ 流量。ボンベA（3.4 L・3 MPa）はベンチュリ 24%（2 L/min）で約40分しかもちません。</li><li>酸素を合わせても pH 7.35 以下で CO₂ が高ければ NPPV。CPAP では換気を助けられないので <b>S/T</b> で始める。</li><li>マスクは手で当てて慣らしてから固定。始めた圧のままにせず <b>IPAP を上げ</b>、30分〜1時間で血液ガスを再検する。</li></ul>`,
 build(ctx){
  const p=ctx.patient,s=ctx.s;p.co2=74;
  const st=O.newState({device:'rm',wall:10});s.st=st;p.fio2=.9;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
  const cyl=[{name:'A',p:3.0,open:false,flow:0},{name:'B',p:14.7,open:false,flow:0}];s.cyl=cyl;s.ph='A';
  const on=(k,v)=>{
    if(s.staff)return;
    if(k==='device'){ctx.log(`デバイス：${O.DEV[v]}`,'info');if(v==='none')ctx.deduct('stop',20,'酸素を完全に止めた');if(v==='vm'||v==='nc'){ctx.mark('dev');s.chg=ctx.t}}
    if(k==='wall')ctx.log(`流量 ${v} L/min`);if(k==='vset')ctx.log(`ベンチュリ ${v}%`);
    if(k==='open')ctx.log(`ボンベ${v.name}の元栓を開けた（${fmt(v.p,1)} MPa）`,'info');if(k==='close')ctx.log(`ボンベ${v.name}の元栓を閉めた`);
    if(k==='cflow')ctx.log(`ボンベ${v.name} ${v.flow} L/min`);if(k==='source')ctx.log(v==='wall'?'壁の流量計につないだ':`ボンベ${v}につないだ`,'info');
  };
  const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm'],sourceText:()=>st.source==='wall'?'壁の流量計':`ボンベ${st.source}`});
  const a=O.abgCard(p,(g,txt)=>{ctx.log('血ガス：'+txt,'info');if(!s.chg)ctx.mark('abg1');else if(ctx.t-s.chg>=120)ctx.mark('abg2')});
  const cart=O.renderCart(cyl,st,{onChange:on});
  const tr=el(`<div class="tray"><h3>CT への搬送</h3><p class="tr-st">まだ CT の連絡はありません。</p>
    <div class="row tr-calc" hidden><span>ボンベAで、今の流量なら何分使えますか（安全係数 0.8）</span><input class="ans" type="number" inputmode="decimal" style="font-size:16px;min-height:44px;width:100px;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"> 分 <button class="btn b-ans" type="button">答える</button></div>
    <button class="btn pri b-go" type="button" hidden>CT へ出発する</button></div>`);
  $('.b-ans',tr).addEventListener('click',()=>{const v=parseFloat($('.ans',tr).value);if(!(v>0)){toast('数字を入れてください');return}
    const fl=s.flowB||st.wall,real=3.4*3*10*.8/fl;
    if(Math.abs(v-real)<=3){ctx.mark('calc');ctx.log(`正解：約${Math.round(real)}分`,'ok')}else if(Math.abs(v-real/.8)<=3){ctx.mark('calc');ctx.deduct('sf',5,'安全係数 0.8 を入れていない')}else{ctx.deduct('calcng',10,`計算ちがい（正しくは約${Math.round(real)}分）`)}
    $('.b-ans',tr).disabled=true});
  $('.b-go',tr).addEventListener('click',()=>{if(s.ph!=='B')return;if(st.source==='wall'){toast('壁の流量計につながったままです');return}
    const c=cyl.find(x=>x.name===st.source);if(!c.open||c.flow<=0){toast('ボンベから酸素が出ていません');return}
    if(Math.abs(c.flow-s.flowB)>.01)ctx.deduct('flowB',10,`ボンベの流量が病室と違う（${c.flow} L/min）`);
    s.go(c)});
  s.tr=tr;s.go=c=>{s.ph='go';s.goT=ctx.t;setSpeed(ctx,180);$('.b-go',tr).disabled=true;ctx.log(`ボンベ${c.name}で CT へ出発`,'info');ctx.transit('CT に搬送しています……')};
  s.toN=()=>{
    s.ph='N';setSpeed(ctx,1);
    setOrder(ctx,`<p>（帰室から3時間後）鼻カニュラ 1 L/min で SpO₂ 88% 前後。肩で息をして、会話は単語だけになりました。血液ガスは pH 7.27、PaCO₂ 78 です。</p><div class="rx">NPPV（S/T）を開始　SpO₂ 88〜92%<br>1回換気量は 6 mL/kg 以上を目標に。血液ガスを再検</div><p>装置は、前の患者の設定のまま届いています。</p>`);
    ctx.log('（帰室から3時間後）呼吸がまた苦しくなった','info');ctx.call('上級医「CO₂ がまた上がってきたね。NPPV を始めよう」');
    const b=NV.build(ctx,{lung:'copd',co2:78,o2:.285,set:{mode:'CPAP',ipap:8,epap:5,rr:12,fio2:60},mask:{size:'L',tens:2}},{
      pull:()=>ctx.deduct('npull',5,'苦しくて、患者が NPPV のマスクを外した'),
      abg:l=>{const o=l[l.length-1].onT;if(o>=1500&&o<=5400)ctx.mark('nabg');else if(o>0&&o<1500)ctx.log('始めてからまだ30分たっていない','info')}});
    s.nv=b;ctx.setDevs(b.nodes);
    ctx.act('視診・聴診する',NV.ACT.look.f);ctx.act('声をかけて説明する',NV.ACT.talk.f)};
  return{nodes:[f.node,w.node,a,cart.node,tr],tick:dt=>{
     if(s.nv){s.nv.tick(dt);return}
     let sup=0;cyl.forEach(c=>{if(c.open&&c.flow>0&&c.p>0){c.p=Math.max(0,c.p-c.flow*dt/60/34);if(st.source===c.name)sup=c.flow}});
     if(st.source==='wall')sup=s.ph==='go'?0:st.wall;O.tickState(st,p,dt,sup)},
   update:r=>{if(s.nv){s.nv.update(r);return}w.update(r);f.update(r);cart.update(r);if(s.ph==='go'){const m=`CT に搬送しています…… ${Math.floor((ctx.t-s.goT)/60)}分 / 45分`;$('.tr-st',tr).textContent=m;ctx.transit(m)}}};
 },
 check(ctx,dt){
  const s=ctx.s,p=ctx.patient,st=s.st,cyl=s.cyl;
  if(s.ph==='N'){const n=s.n,lk=n.linked();
    if(p.co2>=105){ctx.finish(false,'CO₂ ナルコーシスで昏睡になりました。');return}
    if(lk&&n.set.mode!=='CPAP'&&!s.nvSt){s.nvSt=1;if(NV.okStart(n.set))ctx.mark('nset')}
    if(hold(ctx,dt,'ncp',lk&&n.set.mode==='CPAP',60))ctx.deduct('ncpap',10,'CPAP では換気を助けられず、CO₂ が下がらない');
    if(lk&&n.mask.how==='hand')s.handT=(s.handT||0)+dt;
    if(hold(ctx,dt,'nft',lk&&n.mask.how==='strap'&&n.pr.leak<=40&&(s.handT||0)>=20&&!s.nNv,20))ctx.mark('nfit');
    if(hold(ctx,dt,'nvt',NV.vtOk(n)&&n.set.mode!=='CPAP'&&n.set.ipap-n.set.epap>=7&&!s.nUp,90))ctx.mark('nup');
    if(hold(ctx,dt,'nbd',lk&&p.spo2>=87.5&&p.spo2<=92.9,120))ctx.mark('nband');
    if(hold(ctx,dt,'nhi',lk&&p.spo2>95.5,600))ctx.deduct('nhi',5,'SpO₂ 95% 超えが10分以上続いた（酸素の上げすぎ）');
    if(!s.nvSt&&due(ctx,'nA',180))byStaff(ctx,'上級医「S/T、IPAP 10・EPAP 5 で始めて、マスクも固定しておいたよ」',()=>{Object.assign(n.set,{mode:'ST',ipap:10,epap:5,rr:15});Object.assign(n.mask,{size:n.need,tens:3,shift:0,how:'strap'});n.on=true;s.nvSt=1;s.nNv=1});
    if(s.nvSt&&!ctx.marks.has('nup')&&!s.nUp&&due(ctx,'nB',180))byStaff(ctx,'上級医「1回換気量が足りないね。漏れを直して、IPAP を 16 に上げよう」',()=>{Object.assign(n.set,{mode:'ST',ipap:16,epap:5,rr:15});Object.assign(n.mask,{size:n.need,tens:3,shift:0,how:'strap'});n.on=true;s.nUp=1});
    if(ctx.marks.has('nabg')&&(ctx.marks.has('nup')||s.nUp)&&(ctx.marks.has('nband')||due(ctx,'nD',60))){ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。NPPV を続けて朝を迎えました。`);return}
    if(due(ctx,'nC',480))ctx.finish(true,'観察時間が終わりました。');
    return}
  if(p.co2>=82)ctx.deduct('nar',10,'PaCO₂ がさらに上がり意識障害が進んだ');
  if(p.co2>=105){ctx.finish(false,'CO₂ ナルコーシスで昏睡になりました。');return}
  if(hold(ctx,dt,'lo',p.spo2<84,90))ctx.deduct('hypo',15,'SpO₂ 84% 未満が続いた');
  if(hold(ctx,dt,'vm',st.device==='vm'&&st.flow<O.vReq(st.vSet),30))ctx.deduct('vflow',5,'ベンチュリの指定流量より少ない');
  if(s.ph==='A'&&!s.chg&&due(ctx,'a1',240))byStaff(ctx,'上級医「CO₂ がたまっているね。ベンチュリ 28% に替えておくよ」',()=>{st.device='vm';st.vSet=28;st.wall=O.vReq(28);s.chg=ctx.t;s.nA=1});
  const bandOk=s.ph==='A'&&s.chg&&hold(ctx,dt,'band',p.spo2>=87.5&&p.spo2<=92.5&&p.co2<66,120);
  if(bandOk||(s.ph==='A'&&s.chg&&due(ctx,'a2',360))){if(bandOk&&!s.nA)ctx.mark('band');s.ph='B';s.flowB=st.wall;
    setOrder(ctx,`<div class="rx">胸部 CT：往復と待ち時間で<b>約45分</b><br>今のデバイス・流量のまま、酸素ボンベで搬送</div>`);
    $('.tr-st',s.tr).textContent='CT の連絡が来ました。ボンベを確認して、つなぎ替えて出発します。';$('.tr-calc',s.tr).hidden=false;$('.b-go',s.tr).hidden=false;setSpeed(ctx,1);ctx.log('CT の連絡','info')}
  if(s.ph==='go'){const c=cyl.find(x=>x.name===st.source);
    if(c&&c.p<=0){ctx.finish(false,`搬送中にボンベ${c.name}が空になりました（出発から ${Math.round((ctx.t-s.goT)/60)} 分）。`);return}
    if(ctx.t-s.goT>=2700){s.ph='back';setSpeed(ctx,1);ctx.transit(null);if(!s.nGo)ctx.mark('pick');ctx.log('帰室しました。片付けを','info');$('.tr-st',s.tr).textContent='帰室しました。'}}
  if(s.ph==='B'&&due(ctx,'b1',150))byStaff(ctx,'看護師「ボンベBにつないで、病室と同じ流量で出発します」',()=>{const c=cyl[1];if(s.flowB>0){st.source='B';c.open=true;c.flow=s.flowB}else{st.device='vm';st.vSet=28;st.wall=O.vReq(28);s.flowB=st.wall;st.source='B';c.open=true;c.flow=s.flowB}s.nGo=1;s.go(c)});
  if(s.ph==='back'&&st.source==='wall'&&cyl.every(c=>!c.open)){ctx.mark('close');s.toN();return}
  if(s.ph==='back'&&due(ctx,'bk',60)){byStaff(ctx,'看護師「壁の流量計に戻して、ボンベの元栓を閉めておきました」',()=>{st.source='wall';cyl.forEach(c=>{c.open=false;c.flow=0})});s.toN();return}
 }
};

/* ---------------- 四段 ---------------- */
const DAN4={id:'dan4',dedStep:{noseal:'open',evalngA:'eval',clampgo:'noclamp'},exam:true,hideSteps:true,title:'四段 認定試験',speed:2,limit:840,
 patient:Dr.PT({label:'62歳 男性',weight:64,dx:'左気胸（肺嚢胞）',baseMap:84,baseHr:100}),
 monitor:{trend:'spo2'},
 lead:`<dl class="ptc"><dt>患者</dt><dd>62歳 男性　体重 64 kg</dd><dt>既往</dt><dd>肺嚢胞（健診で指摘）、喫煙</dd><dt>バイタル</dt><dd>SpO₂ 92%（酸素マスク）、呼吸数 22 回/分、血圧 126/80 mmHg、脈拍 100 回/分</dd></dl><p>今朝、咳をしたあとから突然の左胸痛と息切れが出て来院しました。左気胸の診断で、上級医が左胸腔ドレーンを挿入し、<b>クランプしたまま</b>新しいバッグにつないだところです。ここから病棟での管理をあなたが引き継ぎます。</p>${EXAM_NOTE}`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div><p>酸素マスクで FiO₂ 約35%</p>`,
 steps:[['seal','水封室に滅菌水を入れる',1],['suc','制御室に 15 cm まで水を入れる',1],['open','準備してからクランプを開ける',1],['eval','水封室を正しく評価する',1],['xray','X線で再膨張を確かめる',1],['kink','呼吸性移動の消失に気づき、屈曲を直す',2],['noclamp','搬送：クランプせず水封で運ぶ',2],['low','搬送：バッグを胸より低く保つ',1],['resume','帰室後に吸引を再開する',1]],
 debrief:`<ul><li>水封 → 制御室の水 → 壁の吸引 → 最後にクランプ開放。</li><li>持続的な気泡がある患者は、体位変換のあとのチューブの屈曲で一気に悪化します。</li><li>エアリークがある患者の搬送は、クランプせず水封で、バッグは胸より低く。</li></ul>`,
 build(ctx){
  const p=ctx.patient,s=ctx.s;
  const dr=Dr.newDrain({seal:0,sucWater:0,wall:{on:false,kpa:0},sucConn:false,clamp:true});
  const pl=Dr.newPleura({V:1500,leak:200,map0:84,hr0:100,rr0:22,fio2:.35});s.dr=dr;s.pl=pl;s.ph='A';
  const on=(k,v)=>{
    if(s.staff)return;
    if(k==='seal'&&v>=1.5){ctx.mark('seal');ctx.log('水封室に滅菌水 2 cm')}
    if(k==='sucWater'){ctx.log(`制御室の水 ${v} cm`);if(v===15)ctx.mark('suc')}
    if(k==='clamp'){ctx.log(v?'クランプした':'クランプを開けた',v?'bad':'info');
      if(!v&&s.ph==='A'){if(dr.seal<1.5)ctx.deduct('noseal',20,'水封室に水がないままクランプを開けた');else ctx.mark('open')}
      if(v&&s.ph!=='A'){if(s.ph==='go')s.clamped=true;else ctx.deduct('clamp'+s.ph,15,'エアリークのある患者でクランプした')}}
    if(k==='trace')ctx.log('チューブをたどった：'+(v.length?v.join('、'):'異常なし'),'info');
    if(k==='fix'){ctx.log('屈曲を直した','ok');if(s.ph==='B')ctx.mark('kink')}
    if(k==='bag'){if(v==='high')ctx.deduct('high',10,'バッグを胸より高くした')}
    if(k==='wallon'||k==='kpa'||k==='sucConn')ctx.log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa${dr.sucConn?'':'（未接続）'}`);
    if(k==='milk')ctx.deduct('milk',5,'原因を確かめずにミルキングした');
  };
  ctx.onXray=(col,fl,ten,txt)=>{ctx.log('X線：'+txt,'info');if(col<.08&&ctx.marks.has('open'))ctx.mark('xray')};
  const tr=el(`<div class="tray"><h3>移動</h3><p class="mv-st">病室にいます。</p><button class="btn pri b-go" type="button" hidden>CT へ出発する</button></div>`);
  $('.b-go',tr).addEventListener('click',()=>{if(s.ph!=='C')return;if(dr.sucConn){toast('壁の吸引がつながったままでは移動できません');return}
    s.go()});
  s.tr=tr;s.go=()=>{s.ph='go';s.goT=ctx.t;setSpeed(ctx,60);if(dr.clamp)s.clamped=true;$('.b-go',tr).disabled=true;ctx.log('CT へ出発','info');ctx.transit('CT に移動して検査しています……')};
  const b=Dr.baseBuild(ctx,dr,pl,{onChange:on,milk:true,extra:[tr],onEval:()=>Dr.doEval(ctx).then(r=>{if(!r)return;
    if(dr.clamp){toast('クランプが閉じていると評価できません');return}
    if(!(r.okF&&r.okL))ctx.deduct('evalng'+s.ph,5,'水封室の評価を誤った');else if(s.ph==='A')ctx.mark('eval')})});
  const up=b.update;b.update=r=>{up(r);if(s.ph==='go'){const m=`CT に移動して検査しています…… ${Math.floor((ctx.t-s.goT)/60)}分 / 15分`;$('.mv-st',tr).textContent=m;ctx.transit(m)}};
  return b;
 },
 check(ctx,dt){
  const s=ctx.s,{dr,pl}=s;
  if(hold(ctx,dt,'dry',dr.wall.on&&dr.sucConn&&dr.sucWater<=0,5))ctx.deduct('dry',15,'制御室に水がないまま吸引した');
  if(hold(ctx,dt,'vig',dr.bub>1,30))ctx.deduct('vig',5,'制御室の気泡が激しすぎる');
  if(hold(ctx,dt,'ten',pl.tension>.6,60)){ctx.finish(false,'緊張性気胸になり、循環が保てなくなりました。');return}
  if(s.ph==='A'&&!s.kq&&((ctx.marks.has('eval')&&ctx.marks.has('xray'))||due(ctx,'a2',360)))s.kq=ctx.t+(s.bx_a2?0:60);
  if(s.ph==='A'&&s.kq&&ctx.t>=s.kq){s.ph='B';dr.kink=true;ctx.log('体位変換とシーツ交換をしました','info');setOrder(ctx,`<p>体位変換とシーツ交換のあと、患者が少し苦しそうです。</p><div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`)}
  if(s.ph==='B'&&dr.kink&&due(ctx,'b1',90))byStaff(ctx,'看護師「チューブが体の下で折れ曲がっていました。直しておきます」',()=>{dr.kink=false;s.nB=1});
  if(s.ph==='B'&&(ctx.marks.has('kink')||s.nB)&&!dr.kink&&(hold(ctx,dt,'bk',pl.V<400,60)||due(ctx,'b2',90))){s.ph='C';setOrder(ctx,`<div class="rx">胸部 CT：往復と検査で約15分</div><p>持続的なエアリークがあります。</p>`);$('.b-go',s.tr).hidden=false;$('.mv-st',s.tr).textContent='CT の連絡が来ました。準備して出発します。';ctx.log('CT の連絡','info')}
  if(s.ph==='go'){if(dr.bag!=='low')s.notLow=true;
    if(ctx.t-s.goT>=900){s.ph='back';setSpeed(ctx,1);ctx.transit(null);if(s.clamped)ctx.deduct('clampgo',20,'移動中にクランプしていた');else if(!s.nGo)ctx.mark('noclamp');if(!s.notLow&&!s.nGo)ctx.mark('low');ctx.log('帰室しました','info');$('.mv-st',s.tr).textContent='帰室しました。吸引を再開してください。'}}
  if(s.ph==='C'&&due(ctx,'c1',120))byStaff(ctx,'看護師「吸引を外して、クランプせず水封のまま出発します」',()=>{dr.sucConn=false;dr.clamp=false;dr.bag='low';s.nGo=1;s.go()});
  if(s.ph==='back'&&!dr.clamp&&dr.sucConn&&dr.wall.on&&dr.sucWater>=14&&dr.bub>0&&dr.bub<=1){ctx.mark('resume');ctx.finish(true,'ドレーンを安全に管理できました。');return}
  if(s.ph==='back'&&due(ctx,'bk',60)){byStaff(ctx,'看護師「吸引をつなぎ直して再開しました」',()=>{dr.clamp=false;dr.sucConn=true;dr.wall.on=true;if(!dr.wall.kpa)dr.wall.kpa=-2;if(dr.sucWater<15)dr.sucWater=15});ctx.finish(true,'帰室しました。');return}
 }
};


/* ---------------- 五段：人工呼吸器（人工呼吸器道場をそのまま使う） ---------------- */
const ventFrame=(ctx,start)=>{
  const box=el(`<div class="cs-frame"><iframe title="人工呼吸器" src="apps/vent.html?inset#bridge" allow="autoplay; fullscreen" class="cs-if"></iframe></div>`),fr=$('iframe',box);
  const to=m=>{try{fr.contentWindow.postMessage(Object.assign({dojo:'to-vent'},m),'*')}catch(e){}};
  const on=e=>{if(e.source!==fr.contentWindow)return;const m=e.data||{};if(m.dojo!=='vent'||ctx.done)return;
    if(m.type==='ready')to(start);if(m.type==='state'){ctx.s.vs=m;const map=(m.sys+2*m.dia)/3,p=ctx.patient;p.ov={hr:Math.round(m.hr),bp:`${Math.round(m.sys)}/${Math.round(m.dia)}`,map:`(${Math.round(map)})`,spo2:Math.round(m.spo2),rr:Math.round(m.rr),abp:true,intub:true,etco2:m.etco2};p.ovS=m.spo2;p.ovM=map}
    if(m.type==='act'&&ctx.s.onAct)ctx.s.onAct(m.k);if(m.type==='lowT')ctx.deduct('vlow',10,'低酸素・低血圧が続いた')};
  window.addEventListener('message',on);window.addEventListener('dojo:leave',function h(){window.removeEventListener('message',on);window.removeEventListener('dojo:leave',h)});
  return{node:box,to};
};
const DAN5={id:'dan5',exam:true,hideSteps:true,noMonitor:true,title:'五段 認定試験',speed:1,speeds:[1],limit:1200,
 lead:`<dl class="ptc"><dt>患者</dt><dd>58歳 女性　身長 155 cm　体重 56 kg</dd><dt>既往</dt><dd>関節リウマチ（内服中）</dd><dt>状態</dt><dd>挿管・鎮静中。人工呼吸器は救急外来で設定したまま（VT 500 mL・PEEP 5・FiO₂ 100%）</dd></dl><p>5日前から発熱と咳があり、今日になって呼吸が苦しくなって救急搬送されました。重症肺炎で酸素化が保てず、救急外来で挿管されて ICU に入室しました。あなたは ICU の担当医として引き継ぎます。</p>${EXAM_NOTE}`,
 order:`<div class="rx">肺保護換気：VT 6〜8 mL/kg（理想体重）、PEEP 10 以上<br>プラトー圧 30 以下、SpO₂ 88〜95%、FiO₂ 60% 以下を目指す<br>血液ガスで pH 7.25 以上を確かめる</div><p>今夜の ICU 担当医として、この患者に起きることに対応する</p>`,
 steps:[['vt','VT を理想体重あたり 6〜8 mL/kg に',2],['peep','PEEP を 10 以上に',1],['ppl','吸気ポーズでプラトー圧 30 以下を確かめる',2],['ox','SpO₂ 88% 以上・FiO₂ 60% 以下',1],['ph','血液ガスで pH 7.25 以上を確かめる',1],
  ['plugeval','気道内圧上昇の原因を診察で探す',1],['suction','気管吸引で痰を除く',1],
  ['mseval','左右差に気づく',1],['msfix','チューブの深さを直す',2],
  ['sed','ファイティングの原因に対応する',1],
  ['ptxrec','緊張性気胸に気づく',2],['decomp','すぐに脱気する',2],['drreq','胸腔ドレーンを依頼する',1],
  ['disc','低換気アラームの原因を見つけて直す',1],['keep','最後まで安定した換気を保つ',1]],
 debrief:`<ul><li>VT は<b>理想体重</b>で決める（女性 155 cm → 約48 kg → 290〜380 mL）。VT を下げたら回数を上げ、血液ガスで pH を確かめる。</li>
  <li>気道内圧が上がったら <b>DOPE</b>：チューブの位置（片肺挿管・抜け）、閉塞（痰）、気胸、器械。まず聴診と用手換気で、患者側か器械側かを分ける。</li>
  <li>体位変換のあとはチューブの深さを確認する。片肺挿管は左の呼吸音消失と SpO₂ 低下で気づく。</li>
  <li>ファイティング（不穏・頻呼吸）は設定より先に、鎮痛・鎮静の不足を考える。</li>
  <li>陽圧換気中の緊張性気胸は数分で心停止になる。<b>X線を待たず</b>に脱気し、ドレーンを依頼する。</li></ul>`,
 build(ctx){
  const s=ctx.s;s.ph='A';s.ev=null;
  const f=ventFrame(ctx,{cmd:'start',pt:{name:'重症肺炎（ARDS）',sex:'F',age:58,h:155,w:56,C:28,R:12,sh:.45,rec:.5,co2:1.2,hco3:22,vdx:25,spont:0,pmus:5,bp:116,hr:104},v:{mode:'VCV',fio2:1,peep:5,vt:500,pinsp:15,rr:14,ti:1,ps:10,phigh:40},side:'右',note:'挿管後に ICU 入室。救急外来の設定のまま。'});
  s.to=f.to;
  const done=k=>{s.ev=null;s.gapT=ctx.t;0};s.done=done;
  s.onAct=k=>{
    if(k==='abg'&&s.vs&&s.vs.ph>=7.25&&ctx.marks.has('vt'))ctx.mark('ph');
    const e=s.ev;if(!e)return;
    if(e==='plug'){if(['listen','bag'].includes(k))ctx.mark('plugeval');if(k==='suction'){ctx.mark('suction');done()}}
    if(e==='ms'){if(['listen','xray','bag'].includes(k))ctx.mark('mseval');if(k==='tube'){ctx.mark('msfix');done()}}
    if(e==='agit'){if(k==='sed'){ctx.mark('sed');done()}}
    if(e==='ptx'){if(['listen','bag','echo'].includes(k))ctx.mark('ptxrec');if(k==='decomp'){ctx.mark('ptxrec');ctx.mark('decomp');s.decT=ctx.t}}
    if(e==='disc'){if(k==='circuit'){ctx.mark('disc');done()}}
  };
  ctx.act('胸腔ドレーンを依頼する',()=>{if(s.ev==='ptx'||ctx.marks.has('decomp')){ctx.mark('drreq');ctx.log('上級医に胸腔ドレーンを依頼した','info');if(ctx.marks.has('decomp')&&s.ev==='ptx')done()}else ctx.log('上級医「いまドレーンが必要な理由は？」','call')});
  return{nodes:[f.node],tick(){},update(){}};
 },
 check(ctx,dt){
  const s=ctx.s,v=s.vs;if(!v)return;
  const vtk=v.v.vt/v.ibw;
  if(!s.nA){
  if(v.v.mode!=='PSV'&&vtk>=5.8&&vtk<=8.2)ctx.mark('vt');
  if(v.v.peep>=10)ctx.mark('peep');
  if(v.ppl!=null&&v.t-v.pplT<120&&v.ppl<=30&&ctx.marks.has('vt'))ctx.mark('ppl');
  if(v.spo2>=88&&v.v.fio2<=.6)ctx.mark('ox');}
  if(hold(ctx,dt,'lo',v.spo2<80,120)){ctx.finish(false,'低酸素が2分以上続きました。');return}
  if(hold(ctx,dt,'bp',v.sys<60,60)){ctx.finish(false,'循環が保てず、心停止になりました。');return}
  // 出来事は予告なく、前の対応が終わって少したってから起きる
  const Q=[['plug','看護師「気道内圧の上限アラームです。SpO₂ も下がってきました」',()=>s.to({cmd:'ev',k:'plug',v:1})],
    ['ms','看護師「ポータブルX線のために体位を変えました。……SpO₂ が下がっています」',()=>s.to({cmd:'ev',k:'ms',v:1})],
    ['agit','看護師「鎮静が浅くなってきたみたいです。体を動かしていて、アラームが鳴りっぱなしです」',()=>s.to({cmd:'pt',pt:{spont:24,pmus:10,agit:1.7}})],
    ['ptx','看護師「急に気道内圧が上がって、血圧が下がっています！」',()=>s.to({cmd:'ev',k:'ptxOn',v:1})],
    ['disc','看護師「体を拭いていたら、低換気のアラームが鳴りやみません」',()=>s.to({cmd:'ev',k:'disc',v:1})]];
  if(s.ph==='A'&&['vt','peep','ppl','ox'].every(k=>ctx.marks.has(k))&&hold(ctx,dt,'a',true,40)){s.ph='E';s.qi=0;s.gapT=ctx.t-999}
  if(s.ph==='A'&&ctx.rt>180&&!s.n1){s.n1=1;ctx.call('上級医「まだ VT が大きいね。理想体重で計算して、PEEP も上げて」')}
  if(s.ph==='A'&&due(ctx,'a1',300)){byStaff(ctx,'上級医「設定を変えておくよ。VT 350 mL、PEEP 10、FiO₂ 60%、回数 22 回」',()=>s.to({cmd:'testset',v:{mode:'VCV',vt:350,peep:10,fio2:.6,rr:22}}));s.nA=1;s.ph='E';s.qi=0;s.gapT=ctx.t-15}
  if(s.ph==='E'){
    if(!s.ev&&s.qi<Q.length&&ctx.t-s.gapT>30){const [k,msg,fire]=Q[s.qi++];s.ev=k;s.evT=ctx.t;fire();ctx.call(msg)}
    if(s.ev&&ctx.t-s.evT>180&&!s['late_'+s.ev]){s['late_'+s.ev]=1;ctx.deduct('late_'+s.ev,10,'対応に3分以上かかった')}
    const FIX={plug:['看護師「代わりに気管吸引しました。粘稠な痰がたくさん引けました」',{cmd:'ev',k:'plug',v:0}],
      ms:['上級医「チューブが深くなって片肺挿管だった。22 cm に引き抜いて固定し直したよ」',{cmd:'ev',k:'ms',v:0}],
      agit:['上級医「鎮痛と鎮静が足りていないね。フェンタニルを追加して鎮静を深くしたよ」',{cmd:'pt',pt:{agit:1,spont:0}}],
      disc:['看護師「Yピースが外れていました。つなぎ直しました」',{cmd:'ev',k:'disc',v:0}]};
    if(s.ev&&FIX[s.ev]&&due(ctx,'fix_'+s.ev,120)){const [m,c]=FIX[s.ev];byStaff(ctx,m,()=>s.to(c));s.done()}
    if(s.ev==='ptx'&&ctx.marks.has('decomp')&&due(ctx,'ptxdr',90)){byStaff(ctx,'上級医「胸腔ドレーンを入れたよ」');s.done()}
    if(s.ev==='ptx'&&!ctx.marks.has('decomp')&&ctx.t-s.evT>240){ctx.finish(false,'緊張性気胸が解除されず、心停止（PEA）になりました。');return}
    if(!s.ev&&s.qi>=Q.length){s.ph='D';s.dT=ctx.t}
  }
  if(s.ph==='D'&&hold(ctx,dt,'keep',v.spo2>=88&&v.conn,60)){ctx.mark('keep');ctx.finish(true,'肺保護換気を保ち、次々に起きたトラブルに対応できました。');return}
  if(s.ph==='D'&&due(ctx,'d',90)){ctx.finish(true,'朝になりました。');return}
 }};

/* ---------------- 六段：蘇生（蘇生モニター道場のメガコードを一晩で4症例） ---------------- */
const DAN6_CASES=[['avf2','62歳男性（待合で倒れた）'],['apea','78歳女性（病棟で反応がない）'],['avtp','55歳男性（動悸と冷汗）'],['abrk','70歳男性（透析の予定日を過ぎている）']];
const DAN6_CALL=['','看護師「病棟から院内急変の連絡です！　78歳女性、反応がないそうです」','看護師「救急車が着きました。55歳男性、動悸と冷汗、血圧が低いです」','看護師「次の方、70歳男性です。透析の日を2回飛ばしていて、脈がとても遅いです」'];
const DAN6={id:'dan6',exam:true,hideSteps:true,noMonitor:true,title:'六段 認定試験',speed:1,speeds:[1],limit:1500,
 lead:`<dl class="ptc"><dt>場所</dt><dd>救急外来（夜間）</dd><dt>連絡</dt><dd>「待合室で男性が倒れました！」</dd></dl><p>あなたは今夜の救急外来の当直です。62歳男性が、胸の不快感を訴えて受付をすませたあと、待合室で突然倒れました。看護師がパッドを装着し、いま胸骨圧迫を中断してモニターを見ています。</p><p>今夜は、このあとも患者が来ます。</p>${EXAM_NOTE}`,
 order:`<div class="rx">救急外来に来た患者に、ACLS に沿って対応する</div>`,
 steps:[['c0','1人目：蘇生を最後まで行う',1],['c0r','1人目：ROSC を保つ',2],['c0q','1人目：手順の評価 75点以上',2],
  ['c1','2人目：蘇生を最後まで行う',1],['c1r','2人目：原因を見つけて ROSC',2],['c1q','2人目：手順の評価 75点以上',2],
  ['c2','3人目：治療を最後まで行う',1],['c2q','3人目：手順の評価 75点以上',2],
  ['c3','4人目：治療を最後まで行う',1],['c3q','4人目：手順の評価 75点以上',2]],
 debrief:`<ul><li>VF はショック → すぐ圧迫再開。ROSC 後の再細動にも、同じ手順で落ち着いて対応する。</li><li>PEA は<b>原因（H&amp;T）</b>を探しながら CPR とアドレナリン。原因を治さないと ROSC しない。</li><li>脈のある不安定な VT は<b>同期</b>電気ショック。同期ボタンを押してから充電・通電。</li><li>高K血症の徐脈はカルシウム製剤が先。アトロピンやペーシングだけでは足りないことがある。</li></ul>`,
 build(ctx){
  const s=ctx.s;s.i=0;s.res=[];
  const box=el(`<div class="cs-frame"><iframe title="除細動器" src="apps/defib.html?inset#megacode" allow="autoplay; fullscreen" class="cs-if"></iframe></div>`),fr=$('iframe',box);
  const to=m=>{try{fr.contentWindow.postMessage(Object.assign({dojo:'to-defib'},m),'*')}catch(e){}};
  const on=e=>{if(e.source!==fr.contentWindow)return;const m=e.data||{};if(m.dojo!=='defib'||ctx.done)return;
    if(m.type==='ready'&&!s.sent){s.sent=1;to({cmd:'mega',id:DAN6_CASES[0][0]})}
    if(m.type==='megaEnd')s.next(m)};
  s.next=m=>{if(ctx.done||s.i>=DAN6_CASES.length)return;{const i=s.i;s.res.push(m);if(!m.timeout)ctx.mark('c'+i);
      if(i<2&&m.rosc)ctx.mark('c'+i+'r');if(m.score>=75)ctx.mark('c'+i+'q');else if(m.score<50)ctx.deduct('low'+i,10,`${i+1}人目の評価が低い（${m.score} 点）`);
      ctx.log(`${i+1}人目（${DAN6_CASES[i][1]}）：${m.score} 点`+(m.shocks?`・ショック ${m.shocks} 回`:'')+(m.ccf!=null?`・胸骨圧迫の割合 ${m.ccf}%`:''),m.score>=75?'ok':'bad');
      s.i++;
      if(s.i<DAN6_CASES.length){setTimeout(()=>{ctx.call(DAN6_CALL[s.i]);to({cmd:'mega',id:DAN6_CASES[s.i][0]})},3000)}
      else{const ok=s.res[0].rosc&&s.res[1].rosc;ctx.finish(ok,s.res.map((r,j)=>`${j+1}人目 ${r.timeout?'時間切れ':r.score+' 点'}`).join('・')+'。')}}};
  window.addEventListener('message',on);window.addEventListener('dojo:leave',function h(){window.removeEventListener('message',on);window.removeEventListener('dojo:leave',h)});
  return{nodes:[box],tick(){},update(){}};
 },
 check(ctx){const s=ctx.s;if(s.i<DAN6_CASES.length&&due(ctx,'case'+s.i,360)){byStaff(ctx,'上級医「時間がかかりすぎだ。ここからは私が引き継ぐ」');s.next({score:0,rosc:false,timeout:1})}}};

/* ---------------- 八段：外傷の夜 ― 血胸・輸血・手術室への搬送 ---------------- */
const DAN8={id:'dan8',dedStep:{nodc:'dc',fast:'t60',early200:'t200',read:'rec',clampgo:'noclamp'},exam:true,hideSteps:true,title:'八段 認定試験',speed:2,speeds:[1,2,5,10],limit:1200,
 patient:Dr.PT({label:'45歳 男性',weight:70,dx:'左血胸（交通外傷）',baseMap:74,baseHr:112,resp:{shunt:.05,grad:10,pif:30,rrBase:24,sv:.68}}),monitor:{trend:'map'},
 lead:`<dl class="ptc"><dt>患者</dt><dd>45歳 男性　体重 70 kg</dd><dt>既往</dt><dd>なし</dd><dt>バイタル</dt><dd>SpO₂ 90%（簡易酸素マスク 5 L/min）、呼吸数 24 回/分、血圧 98/60 mmHg、脈拍 112 回/分</dd></dl><p>バイクで走行中に乗用車と衝突し、左胸をハンドルで強打しました。救急外来で初期対応を受け、ICU に入室しました。意識は清明で、左胸の痛みを訴えています。あなたが ICU で担当します。</p>${EXAM_NOTE}`,
 order:`<div class="rx">酸素：リザーバー付きマスク 10 L/min 以上</div><div class="rx">胸部X線を撮影し、所見に応じて対応</div><p>出血の量に注意して記録する</p>`,
 steps:[['o2','リザーバー付きマスク 10 L/min 以上に',1],['xray1','X線で左血胸に気づく',1],['req','胸腔ドレーンを依頼する',1],['setup','バッグを準備してクランプを開ける',2],['rec','排液量を正しく記録する',1],['call','根拠を持って外科に報告する',2],
  ['dc','輸血を2人で照合する',2],['t60','輸血を 60 mL/h で始める',1],['t200','15分観察してから 200 mL/h に',1],['pick','手術室まで足りるボンベで搬送する',2],['noclamp','搬送中にクランプしない',1],['low','搬送中もバッグを胸より低く',1]],
 debrief:`<ul><li>外傷性血胸で、挿入時の排液 <b>1,000〜1,500 mL 以上</b>、または 200 mL/h 以上が続けば手術を考える。報告は数字で。</li><li>出血を止めるためにクランプしない（血液がたまり、出血量もわからなくなる）。</li><li>輸血は<b>2人で照合</b>し、最初の15分はゆっくり（1 mL/分）で副作用を観察してから速める。</li><li>搬送はボンベの残量を計算して選ぶ。リザーバー 10 L/min なら 3.4 L・3 MPa のボンベは約8分しかもたない。</li></ul>`,
 build(ctx){
  const p=ctx.patient,s=ctx.s;s.ph='A';
  const st=O.newState({device:'sm',wall:5});s.st=st;
  const dr=Dr.newDrain({clamp:true,fluid:'blood',seal:0,sucWater:0,wall:{on:false,kpa:0},sucConn:false});
  const pl=Dr.newPleura({V:120,F:1250,F0:1250,bleed:210,map0:74,hr0:112,rr0:24,fio2:.4});s.dr=dr;s.pl=pl;
  const ip=new P.InfusionPump({patient:p,bag:{name:'赤血球液（RBC）2単位 280 mL',vol:280,size:280}});s.ip=ip;
  const cyl=[{name:'A',p:3.0,open:false,flow:0},{name:'B',p:14.7,open:false,flow:0}];s.cyl=cyl;
  const onO2=(k,v)=>{if(s.staff)return;if(k==='device')ctx.log(`デバイス：${O.DEV[v]}`,'info');if(k==='wall')ctx.log(`流量 ${v} L/min`);
    if(k==='open')ctx.log(`ボンベ${v.name}の元栓を開けた（${fmt(v.p,1)} MPa）`,'info');if(k==='close')ctx.log(`ボンベ${v.name}の元栓を閉めた`);if(k==='cflow')ctx.log(`ボンベ${v.name} ${v.flow} L/min`);if(k==='source')ctx.log(v==='wall'?'壁の流量計につないだ':`ボンベ${v}につないだ`,'info')};
  const w=O.renderWall(st,{onChange:onO2}),f=O.renderFace(st,p,{onChange:onO2,only:['nc','sm','rm'],sourceText:()=>st.source==='wall'?'壁の流量計':`ボンベ${st.source}`}),cart=O.renderCart(cyl,st,{onChange:onO2});
  const onDr=(k,v)=>{
    if(s.staff)return;
    if(k==='seal'&&v>=1.5)ctx.log('水封室に滅菌水 2 cm');if(k==='sucWater')ctx.log(`制御室の水 ${v} cm`);
    if(k==='clamp'&&!v){ctx.log('クランプを開けた：血性の排液','info');if(dr.seal<1.5)ctx.deduct('noseal',15,'水封室に水がないままクランプを開けた');else if(!s.openT){s.openT=ctx.t}}
    if(k==='clamp'&&v&&s.openT){if(s.ph==='go')s.clamped=true;else ctx.deduct('reclamp',15,'出血を止めようとクランプした')}
    if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした');
    if(k==='wallon'||k==='kpa'||k==='sucConn')ctx.log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa${dr.sucConn?'':'（未接続）'}`)};
  const u=Dr.renderUnit(dr,pl,p,{onChange:onDr}),ws=Dr.renderWallSuc(dr,{onChange:onDr}),c=Dr.renderChest(dr,pl,p,{onChange:onDr});
  ctx.onXray=(col,fl,ten,txt)=>{ctx.log('X線：'+txt,'info');if(!s.drainIn&&fl>.3)ctx.mark('xray1')};
  const xr=Dr.renderXray(pl,ctx,{tube:()=>!!s.drainIn});
  ip.on(t=>{if(s.staff)return;if(t==='start'){ctx.log(`輸血開始 ${ip.rate} mL/h`,'info');if(!s.tStart){s.tStart=ctx.t;if(!ctx.marks.has('dc'))ctx.deduct('nodc',15,'照合せずに輸血を始めた');if(ip.rate<=65)ctx.mark('t60');else ctx.deduct('fast',10,`最初から ${ip.rate} mL/h で始めた（副作用の観察ができない）`)}}
    if(t==='rate'&&s.tStart&&ip.rate>=190&&ip.rate<=210){if(ctx.t-s.tStart>=840)ctx.mark('t200');else ctx.deduct('early200',5,'15分たたないうちに速めた')}
    if(t==='freeflow')ctx.deduct('ff',15,'輸血でフリーフローを起こした')});
  const iv=P.renderInfusion(ip,{label:'赤血球液 2単位'});
  const tr=el(`<div class="tray"><h3>手術室への搬送</h3><p class="mv-st">まだ連絡はありません。</p><button class="btn pri b-go" type="button" hidden>手術室へ出発する</button></div>`);
  $('.b-go',tr).addEventListener('click',()=>{if(s.ph!=='T')return;
    if(dr.sucConn){toast('壁の吸引がつながったままでは移動できません');return}
    if(st.source==='wall'){toast('酸素が壁の流量計につながったままです');return}
    const cy=cyl.find(x=>x.name===st.source);if(!cy.open||cy.flow<10){toast('ボンベからリザーバーマスクに 10 L/min 以上流してください');return}
    if(!ip.running)ctx.deduct('tstop',10,'輸血を止めたまま移動した');
    s.go(cy)});
  s.tr=tr;s.go=cy=>{s.ph='go';s.goT=ctx.t;if(dr.clamp)s.clamped=true;setSpeed(ctx,60);$('.b-go',tr).disabled=true;ctx.log(`ボンベ${cy.name}で手術室へ出発`,'info');ctx.transit('手術室に搬送しています……')};
  ctx.act('胸腔ドレーンを依頼する',()=>{if(s.drReq){toast('依頼済みです');return}s.drReq=ctx.t;ctx.mark('req');ctx.log('上級医に胸腔ドレーンを依頼した（準備に約40秒）','info')});
  ctx.act('排液量を記録する',async()=>{if(!s.openT){toast('まだ排液を始めていません');return}const was=ctx.sim.paused;ctx.sim.paused=true;
    const v=await D.keypad('排液量（目盛りの読み）',0,{unit:'mL',decimals:0,max:2500});ctx.sim.paused=was;if(v==null)return;
    const ok=Math.abs(v-dr.coll)<=80;ctx.log(`記録：開放後${Math.round((ctx.t-s.openT)/60)}分 ${Math.round(v)} mL`+(ok?'':`（実際は約 ${Math.round(dr.coll/10)*10} mL）`),ok?'ok':'bad');if(ok)ctx.mark('rec');else ctx.deduct('read',5,'目盛りの読み違い')});
  ctx.act('外科に報告する',async()=>{const was=ctx.sim.paused;ctx.sim.paused=true;
    const r=await D.modal({title:'外科に報告する理由',html:'<p>報告の根拠を選んでください。</p>',actions:[{label:'挿入時の血性排液が 1,000 mL 以上',value:'init',primary:true},{label:'血圧が少し低い',value:'bp'},{label:'特に基準はないが心配',value:'vague'}]});ctx.sim.paused=was;if(!r)return;
    if(r==='init'&&dr.coll>=1000&&ctx.marks.has('rec')){ctx.mark('call');s.toB()}
    else if(r==='init')ctx.log('記録で排液量を確かめてから、数字で報告しましょう','info');else ctx.log('根拠を数字で伝えましょう','info')});
  s.toB=()=>{ctx.call('外科医「すぐ手術にしよう。手術室の準備に30分。それまで輸血をつないでおいて」');s.ph='B';s.bT=ctx.t;
    setOrder(ctx,'<div class="rx">赤血球液（RBC）2単位 280 mL：輸血用セットで輸液ポンプ<br>2人で照合してから開始。最初の15分は 60 mL/h（1 mL/分）で副作用を観察、問題なければ 200 mL/h</div><p>手術室の準備ができたら搬送（約10分）。</p>')};
  ctx.act('輸血を2人で照合する',()=>{if(s.ph==='A'){toast('まだ輸血の指示はありません');return}if(ip.running){ctx.log('開始後の照合です。照合は開始前に行います','info');return}
    ctx.call(`看護師「${p.label}、血液型 A 型 Rh＋、製剤番号・有効期限、交差適合試験 適合。照合しました」`);ctx.mark('dc')});
  return{nodes:[c.node,u.node,ws.node,xr,f.node,w.node,iv.node,cart.node,tr],
   tick:dt=>{let sup=0;cyl.forEach(q=>{if(q.open&&q.flow>0&&q.p>0){q.p=Math.max(0,q.p-q.flow*dt/60/34);if(st.source===q.name)sup=q.flow}});if(st.source==='wall')sup=s.ph==='go'?0:st.wall;
     O.tickState(st,p,dt,sup);pl.fio2=p.fio2;pl.map0=74+ip.infused/28;Dr.sysTick(dr,pl,p,dt);ip.tick(dt)},
   update:r=>{w.update(r);f.update(r);cart.update(r);u.update(r);ws.update(r);c.update(r);iv.update(r);if(s.ph==='go'){const m=`手術室に搬送しています…… ${Math.floor((ctx.t-s.goT)/60)}分 / 10分`;$('.mv-st',tr).textContent=m;ctx.transit(m)}}};
 },
 check(ctx,dt){
  const s=ctx.s,p=ctx.patient,{st,dr,pl,ip,cyl}=s;
  if(st.device==='rm'&&st.flow>=10&&!s.nO2)ctx.mark('o2');
  if(!s.o2ok&&st.device==='rm'&&st.flow>=10)s.o2ok=1;
  if(!s.o2ok&&due(ctx,'o2',120))byStaff(ctx,'看護師「リザーバー付きマスク 10 L/min に替えました」',()=>{st.device='rm';st.wall=10;s.nO2=1;s.o2ok=1});
  if(!s.drReq&&due(ctx,'req',180))byStaff(ctx,'上級医「左の血胸だ。ドレーンを入れるよ」',()=>{s.drReq=ctx.t;s.nReq=1});
  if(s.drReq&&!s.drainIn&&ctx.t-s.drReq>40){s.drainIn=true;ctx.log('上級医が左第5肋間・中腋窩線から 28 Fr のドレーンを挿入。クランプしたままバッグにつないだ。バッグの準備を。','info')}
  if(s.drainIn&&!dr.clamp&&dr.seal>=1.5&&dr.sucConn&&dr.wall.on&&dr.sucWater>=15&&!s.nSet)ctx.mark('setup');
  if(s.drainIn&&!s.openT&&due(ctx,'setup',120))byStaff(ctx,'上級医「バッグを準備して、クランプを開けたよ。血性の排液だ」',()=>{dr.seal=2;dr.sucWater=15;dr.sucConn=true;dr.wall.on=true;if(!dr.wall.kpa)dr.wall.kpa=-2;dr.clamp=false;s.openT=ctx.t;s.nSet=1});
  if(s.ph==='A'&&s.openT&&dr.coll>=1000&&!ctx.marks.has('call')&&due(ctx,'call',90)){byStaff(ctx,'上級医「1,000 mL を超えているね。外科に電話しておいた」');s.toB()}
  if(s.ph==='B'&&!s.tStart&&due(ctx,'tx',120))byStaff(ctx,'看護師「輸血は2人で照合して、60 mL/h で始めました」',()=>{ip.alarm=null;ip.loaded=true;ip.doorOpen=false;ip.clampOpen=true;ip.stopcock=true;ip.rate=60;ip.vtbi=280;ip.start();s.tStart=ctx.t;s.nTx=1});
  if(s.ph==='B'&&s.tStart&&!s.fast){s.fast=1;setSpeed(ctx,10);ctx.log('手術室の準備ができるまで、時間を10倍速で進めます','info')}
  if(hold(ctx,dt,'lomap',p.map<50,120)){ctx.finish(false,'出血性ショックが進みました。');return}
  if(!s.drainIn&&ctx.rt>150&&!s.n1){s.n1=1;ctx.call('看護師「呼吸が苦しそうです。左の呼吸音が聞こえにくいです」')}
  if(s.ph==='B'&&ctx.t-s.bT>=1800){s.ph='T';$('.b-go',s.tr).hidden=false;$('.mv-st',s.tr).textContent='手術室の準備ができました。ボンベと吸引を確認して出発します。';ctx.call('手術室「準備できました。お願いします」');setSpeed(ctx,1)}
  if(s.ph==='T'&&due(ctx,'T',120))byStaff(ctx,'看護師「吸引を外して、ボンベBからリザーバーマスク 10 L/min で出発します」',()=>{dr.sucConn=false;dr.clamp=false;dr.bag='low';st.device='rm';const cy=cyl[1];st.source='B';cy.open=true;cy.flow=10;if(!ip.running&&ip.bag.vol>0){ip.alarm=null;ip.start()}s.nGo=1;s.go(cy)});
  if(s.ph==='go'){const cy=cyl.find(x=>x.name===st.source);if(dr.bag!=='low')s.notLow=true;
    if(cy&&cy.p<=0){ctx.finish(false,`搬送中にボンベ${cy.name}が空になりました。`);return}
    if(ctx.t-s.goT>=600){if(s.clamped)ctx.deduct('clampgo',15,'搬送中にクランプしていた');else if(!s.nGo)ctx.mark('noclamp');if(!s.notLow&&!s.nGo)ctx.mark('low');if(!s.nGo)ctx.mark('pick');ctx.finish(true,'手術室に到着し、外科チームに引き継ぎました。')}}
 }};

/* ---------------- 段位の一覧・認定証 ---------------- */
const DANS=[
  {sc:DAN1,rank:'初段',sub:'病棟の基本',dev:'酸素・輸液ポンプ',time:'最長10分'},
  {sc:DAN2,rank:'二段',sub:'カテコラミン管理',dev:'シリンジポンプ',time:'最長15分'},
  {sc:DAN3,rank:'三段',sub:'呼吸ケアと搬送',dev:'酸素・ボンベ・血液ガス・NPPV',time:'最長22分'},
  {sc:DAN4,rank:'四段',sub:'胸腔ドレーン',dev:'胸腔ドレーン・X線',time:'最長14分'},
  {sc:DAN5,rank:'五段',sub:'人工呼吸器の一夜',dev:'人工呼吸器',time:'最長20分'},
  {sc:DAN6,rank:'六段',sub:'救急外来の当直',dev:'除細動器（メガコード4症例）',time:'最長25分'},
  {sc:null,id:'dan7',key:'SC7',rank:'七段',sub:'重症肺炎の一夜',dev:'酸素・HFNC・人工呼吸器・胸腔ドレーン・シリンジポンプ・除細動器',time:'最長30分'},
  {sc:DAN8,rank:'八段',sub:'外傷の夜',dev:'酸素・胸腔ドレーン・X線・輸液ポンプ（輸血）・ボンベ',time:'最長20分'},
  {sc:null,id:'dan9',key:'SC9',rank:'九段',sub:'COPD 増悪の一夜',dev:'酸素・血液ガス・NPPV・人工呼吸器・胸腔ドレーン・シリンジポンプ',time:'最長30分'},
  {sc:null,id:'dan10',key:'SC10',rank:'十段',sub:'ICU の長い夜',dev:'人工呼吸器・胸腔ドレーン・シリンジポンプ・除細動器',time:'最長25分'}
];
/* 以前の五段（重症肺炎の一夜）の記録を七段へ移す */
(()=>{const old=store.get('dan:dan5',null);if(old&&!store.get('dan:migr10',false)){store.set('dan:dan7',old);store.set('dan:dan5',null);}store.set('dan:migr10',true)})();
const scOf=d=>d.sc||(D.caseData&&D.caseData[d.key]);
const rec=id=>store.get('dan:'+id,null);
const open=i=>i===0||(rec(DANS[i-1].sc?DANS[i-1].sc.id:DANS[i-1].id)||{}).pass;
const idOf=d=>d.sc?d.sc.id:d.id;
function rankCards(){
  return DANS.map((d,i)=>{const r=rec(idOf(d)),op=open(i),pass=r&&r.pass;
    const st=pass?`<span class="pill ok">合格 ${r.score}点</span>`:r?`<span class="pill warn">最高 ${r.score}点</span>`:op?'<span class="pill">受験できます</span>':'<span class="pill">前の段の合格が必要</span>';
    const inner=pass?`<div class="dn-rank">${d.rank}</div><div><h3>${esc(d.sub)}</h3><p>${esc(d.dev)}</p><div class="foot">${st}</div></div>`
      :`<div class="dn-rank">${d.rank}</div><div><h3 class="dn-hid">？？？</h3><div class="foot">${st}</div></div>`;
    return op?`<a class="dcard dn ${pass?'passed':''}" href="#dan-${idOf(d)}">${inner}</a>`:`<div class="dcard dn off">${inner}</div>`}).join('');
}
D.hubDan=()=>`<section class="goal"><div class="row" style="justify-content:space-between"><h2>段位認定</h2><a class="btn" href="#dan" style="text-decoration:none;display:inline-flex;align-items:center">段位一覧・認定証</a></div>
  <p class="note">60点以上で合格すると、次の段を受けられます。</p><div class="grid dn-grid">${rankCards()}</div></section>`;
/* 角印「医療機器道場之印」：朱文（赤い文字と枠）、右の列から縦に読む。にじみ・かすれはフィルターで */
function sealSvg(cx,cy){
  const S=112,x0=cx-S/2,y0=cy-S/2,F="'Shippori Mincho B1','Noto Serif JP','Noto Serif CJK JP','Yu Mincho','Hiragino Mincho ProN',serif";
  const cols=[['医','療','機'],['器','道','場'],['之','印']];
  const cw=(S-20)/3,ch=(S-20)/3;
  const chars=cols.map((col,ci)=>{const x=x0+S-10-cw*(ci+.5);
    const h=col.length===2?(S-20)/2:ch;
    return col.map((c,ri)=>{const y=y0+10+h*(ri+.5);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${col.length===2?32:27}" ${col.length===2?`transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1 1.36) translate(${(-x).toFixed(1)} ${(-y).toFixed(1)})"`:''} text-anchor="middle" dominant-baseline="central" font-weight="800" font-family="${F}">${c}</text>`}).join('')}).join('');
  return `<defs><filter id="sealInk" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="11" result="fine"/>
      <feDisplacementMap in="SourceGraphic" in2="fine" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="rough"/>
      <feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed="4" result="blot"/>
      <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3.4 0 0 0 2.75" result="press"/>
      <feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="1" seed="23" result="grain"/>
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -5 0 0 0 4.1" result="speck"/>
      <feComposite in="press" in2="speck" operator="arithmetic" k1="1" result="mask"/>
      <feComposite in="rough" in2="mask" operator="in"/></filter></defs>
   <g transform="rotate(-2.5 ${cx} ${cy})" fill="#c23a2c" opacity=".88" filter="url(#sealInk)" style="mix-blend-mode:multiply">
    <rect x="${x0+2.5}" y="${y0+2.5}" width="${S-5}" height="${S-5}" rx="5" fill="none" stroke="#c23a2c" stroke-width="6.5"/>
    ${chars}</g>`;
}
function certSvg(rank,sub,name,score,date){
  return `<svg class="cert" viewBox="0 0 800 560" role="img" aria-label="${esc(rank)}の認定証">
   <rect width="800" height="560" fill="#fbf8f0"/>
   <rect x="18" y="18" width="764" height="524" fill="none" stroke="#1f3a5f" stroke-width="6"/>
   <rect x="32" y="32" width="736" height="496" fill="none" stroke="#b8963e" stroke-width="2"/>
   ${[[44,44],[756,44],[44,516],[756,516]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7" fill="#b8963e"/>`).join('')}
   <text x="400" y="110" text-anchor="middle" font-size="48" font-weight="700" fill="#1f3a5f" letter-spacing="24" font-family="'Zen Kaku Gothic New',serif">認定証</text>
   <text x="400" y="190" text-anchor="middle" font-size="30" fill="#2c2c2c" font-family="'Zen Kaku Gothic New',sans-serif">${esc(name||'　　　　')}　殿</text>
   <path d="M230 202H570" stroke="#b8963e"/>
   <text x="400" y="262" text-anchor="middle" font-size="18" fill="#3a3a3a" font-family="'Zen Kaku Gothic New',sans-serif">あなたは医療機器道場の認定試験「${esc(sub)}」において</text>
   <text x="400" y="292" text-anchor="middle" font-size="18" fill="#3a3a3a" font-family="'Zen Kaku Gothic New',sans-serif">所定の水準に達したことを認め、ここに次の段位を認定します</text>
   <text x="400" y="380" text-anchor="middle" font-size="76" font-weight="700" fill="#1f3a5f" font-family="'Zen Kaku Gothic New',serif">${esc(rank)}</text>
   <text x="120" y="470" font-size="16" fill="#3a3a3a" font-family="'Zen Kaku Gothic New',sans-serif">得点　${score} 点</text>
   <text x="120" y="496" font-size="16" fill="#3a3a3a" font-family="'Zen Kaku Gothic New',sans-serif">認定日　${esc(date)}</text>
   <text x="612" y="472" text-anchor="end" font-size="22" fill="#1f3a5f" font-family="'Zen Kaku Gothic New',sans-serif">医療機器道場</text>
   ${sealSvg(640,462)}
  </svg>`;
}
D.danList=DANS;D.danScOf=scOf;
D.certificate=async(sc,score,date)=>{
  const d=DANS.find(x=>idOf(x)===sc.id)||{rank:'',sub:sc.title};
  let name=store.get('dan:name','');
  const html=()=>`<div class="cert-wrap">${certSvg(d.rank,d.sub,name,score,date)}</div>
    <label class="form" style="display:block;margin-top:10px"><span class="note">認定証のお名前</span><input class="cert-n" type="text" maxlength="20" value="${esc(name)}" style="width:100%;margin-top:4px;font-size:16px;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"></label>
    <p class="note">画面を保存（スクリーンショット）すると手元に残せます。</p>`;
  const p=D.modal({title:`${d.rank} 認定`,html:html(),actions:[{label:'閉じる',primary:true,value:1}]});
  setTimeout(()=>{const inp=document.querySelector('.cert-n');if(!inp)return;inp.addEventListener('input',()=>{name=inp.value;store.set('dan:name',name);const w=document.querySelector('.cert-wrap');if(w)w.innerHTML=certSvg(d.rank,d.sub,name,score,date)})},50);
  await p;
};
D.register({id:'dan',name:'段位認定',progress:()=>'',
  enter(app,sub){
    const i=DANS.findIndex(d=>idOf(d)===sub);
    if(i>=0){
      if(!open(i)){toast('前の段に合格すると受験できます');location.hash='#dan';return null}
      const sc=scOf(DANS[i]);if(!sc){location.hash='#dan';return null}
      let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#dan'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}};
    }
    const n=el(`<section class="band"><div class="mhead"><h1>段位認定</h1></div>
      <p class="note" style="max-width:60em">開始すると、まず患者と背景が示されます。ヒントはありません。課題の達成度から減点を引いて採点し、<b>60点以上で合格</b>です。合格すると次の段に進めます。</p>
      <div class="grid dn-grid">${rankCards()}</div>
      <h2 style="margin-top:28px;font-size:22px">認定証</h2><div class="certs"></div></section>`);
    app.appendChild(n);
    const cs=$('.certs',n);const passed=DANS.filter(d=>(rec(idOf(d))||{}).pass);
    cs.innerHTML=passed.length?passed.map(d=>`<button class="btn" type="button" data-c="${idOf(d)}">${d.rank}の認定証</button>`).join(' '):'<p class="note">まだ合格した段はありません。</p>';
    cs.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;const d=DANS.find(x=>idOf(x)===b.dataset.c),r=rec(idOf(d));D.certificate(scOf(d)||{id:idOf(d)},r.score,r.date)});
    return null;
  }
});
})();
