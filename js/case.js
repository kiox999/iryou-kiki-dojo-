/* 医療機器道場 — 通しシナリオ（段位認定の七段・九段・十段）
   makeCase(opt) で、ひとりの患者を複数の機器で通して担当する試験を作る。
   段階：1 酸素化の悪化（挿管前。九段はここで NPPV も試す） → 2 人工呼吸器 → 3 気胸・胸腔ドレーン → 4 ショック・シリンジポンプ → 5 心停止・除細動器
   ・挿管前の酸素化：core の患者モデル　・挿管後：人工呼吸器（apps/vent.html）の肺モデル（昇圧薬・敗血症・気胸の影響を送り込む）
   ・気胸の量：胸腔ドレーンの胸腔モデル　・心停止：除細動器（apps/defib.html）のメガコード */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,toast,clamp}=D;
const Ox=D.oxygen,Dr=D.drain,Pm=D.pump,NV=D.nppv;

const VENT_PT={name:'重症肺炎（ARDS）',sex:'M',age:68,h:168,w:62,C:28,R:12,sh:.55,rec:.5,co2:1.2,hco3:22,vdx:30,spont:0,pmus:5,bp:112,hr:110};
const VENT_V={mode:'VCV',fio2:1,peep:5,vt:600,pinsp:15,rr:14,ti:1,ps:10,phigh:40};
const ICU_VF={id:'dojo_icu_vf',iv:true,t:'ICU：人工呼吸中の VF',age:'adult',wt:62,sub:'ICUで人工呼吸中の68歳男性（重症肺炎・敗血症性ショック）',
 story:'重症肺炎で挿管・人工呼吸中、ノルアドレナリン投与中の68歳男性。突然モニターが VF になった。反応なし、頸動脈を触れない。パッドは装着済み。',
 pt:{rhythm:'vff',pulse:false,cpr:false,capno:true,etco2:8,spo2on:true,airway:true},
 points:['ICU でも手順は同じ：すぐに圧迫、早期除細動','挿管中は人工呼吸器から用手換気（BVM）に切り替え、換気は10回/分、圧迫は中断しない','アドレナリン 1 mg は2回目のショック後から3〜5分ごと','3回目のショック後はアミオダロン 300 mg','ROSC 後は SpO₂ 92〜98%、MAP 65 以上を目標に'],
 n:{
  s0:{say:'モニターを確認してください。',hint:'VFです。充電→ショック（二相性 120〜200 J）。充電中も圧迫を続けます。',ok:{shock:['s1','defib']},fine:['cpr','bvm'],bad:{epi:'まず早期除細動です。',pulse:'VFで脈拍確認に時間を使わず、すぐショックを。'}},
  s1:{pt:{cpr:false},say:'ショック実施。次は？',hint:'ショック後は直ちに胸骨圧迫を再開します。',ok:{cpr:['s2']},bad:{check:'ショック後はリズム確認をせず、直ちに圧迫を。',pulse:'ショック後は直ちに圧迫を再開します。',shock:'連続ショックではなく、まずCPR 2分。'}},
  s2:{pt:{cpr:true,capno:true,etco2:15,rr:10},say:'CPR中（2分）。EtCO₂ 15 mmHg。',hint:'人工呼吸器を外して用手換気（BVM）10回/分。圧迫は中断しない。',need:['bvm'],needMsg:'人工呼吸器から用手換気への切り替え',advance:'s3',fine:['iv','cpr','bvm'],bad:{epi:'アドレナリンは2回目のショック後が目安です。',shock:'CPR中です。2分後のリズムチェックで判断します。'}},
  s3:{pt:{cpr:false},say:'2分経過。リズムチェック。',hint:'VFが続いています。2回目のショックを。',ok:{shock:['s4','defib']},fine:['cpr'],bad:{pulse:'VFで脈拍確認は不要です。'}},
  s4:{pt:{cpr:false},say:'2回目のショック実施。',hint:'すぐ圧迫再開。',ok:{cpr:['s5']},bad:{check:'ショック後は直ちに圧迫を。',pulse:'ショック後は直ちに圧迫を。'}},
  s5:{pt:{cpr:true,etco2:17},say:'CPR中。',hint:'2回目のショック後なのでアドレナリン 1 mg。中心静脈ラインから投与できます。',need:['epi'],needMsg:'2回目のショック後のアドレナリン',advance:'s6',fine:['iv','bvm','cpr'],bad:{amio:'アミオダロンは3回目のショック後です。'}},
  s6:{pt:{cpr:false,rhythm:'nsr',hr:108,pulse:true,etco2:36},say:'2分経過。リズムチェック：組織化された調律。EtCO₂ 36 mmHg に上昇。',hint:'脈拍確認を。',ok:{pulse:['s7']},bad:{shock:'組織化された調律です。ショック適応ではありません。',cpr:'まず脈拍確認（10秒以内）を。'}},
  s7:{pt:{spo2on:true,spo2:91,sys:84,dia:50,rr:14},bp:1,say:'頸動脈を触知。ROSCです。',hint:'ROSC後ケアへ。人工呼吸器に再接続し、ノルアドレナリンを調整します。',ok:{post:['end']},fine:['bvm','iv','pulse'],bad:{epi:'ROSC後にボーラスのアドレナリンは使いません。',cpr:'脈拍があります。',shock:'ROSCしています。'}}
 }};
/* ICU：難治性 VF（3回のショック・アミオダロン・圧迫の質）— 十段で使う */
const ICU_VF3={id:'dojo_icu_vf3',iv:true,t:'ICU：難治性 VF',age:'adult',wt:70,sub:'術後 ICU で人工呼吸中の71歳男性',
 story:'腹部手術後、敗血症性ショックで人工呼吸中・ノルアドレナリン投与中の71歳男性。突然モニターが VF になった。反応なし、頸動脈を触れない。パッドは装着済み。',
 pt:{rhythm:'vfc',pulse:false,cpr:false,capno:true,etco2:8,spo2on:true,airway:true},
 points:['ショック後はリズム・脈を確認せず、すぐ圧迫を再開','挿管中は用手換気 10回/分、圧迫は中断しない','アドレナリン 1 mg は2回目のショック後から3〜5分ごと','3回目のショック後はアミオダロン 300 mg','EtCO₂ が下がってきたら圧迫の質を見直し、交代する'],
 n:{
  s0:{say:'モニターを確認してください。',hint:'VFです。充電→ショック。',ok:{shock:['s1','defib']},fine:['cpr','bvm'],bad:{epi:'まず早期除細動です。',pulse:'VFで脈拍確認に時間を使わず、すぐショックを。'}},
  s1:{pt:{cpr:false},say:'ショック実施。次は？',hint:'直ちに胸骨圧迫を再開。',ok:{cpr:['s2']},bad:{check:'ショック後は直ちに圧迫を。',pulse:'ショック後は直ちに圧迫を。',shock:'まずCPR 2分。'}},
  s2:{pt:{cpr:true,capno:true,etco2:14,rr:10},say:'CPR中（2分）。EtCO₂ 14 mmHg。',hint:'人工呼吸器から用手換気（BVM）10回/分に切り替える。',need:['bvm'],needMsg:'人工呼吸器から用手換気への切り替え',advance:'s3',fine:['iv','cpr','bvm'],bad:{epi:'アドレナリンは2回目のショック後が目安です。',shock:'CPR中です。'}},
  s3:{pt:{cpr:false},say:'2分経過。リズムチェック。',hint:'VFが続いています。2回目のショックを。',ok:{shock:['s4','defib']},fine:['cpr'],bad:{pulse:'VFで脈拍確認は不要です。'}},
  s4:{pt:{cpr:false},say:'2回目のショック実施。',hint:'すぐ圧迫再開。',ok:{cpr:['s5']},bad:{check:'ショック後は直ちに圧迫を。',pulse:'ショック後は直ちに圧迫を。'}},
  s5:{pt:{cpr:true,etco2:16},say:'CPR中。',hint:'アドレナリン 1 mg。',need:['epi'],needMsg:'2回目のショック後のアドレナリン',advance:'s6',fine:['iv','bvm','cpr'],bad:{amio:'アミオダロンは3回目のショック後です。'}},
  s6:{pt:{cpr:false},say:'2分経過。リズムチェック。',hint:'VFが続いています。3回目のショックを。',ok:{shock:['s7','defib']},fine:['cpr'],bad:{pulse:'VFで脈拍確認は不要です。'}},
  s7:{pt:{cpr:false},say:'3回目のショック実施。',hint:'すぐ圧迫再開。',ok:{cpr:['s8']},bad:{check:'ショック後は直ちに圧迫を。',pulse:'ショック後は直ちに圧迫を。'}},
  s8:{pt:{cpr:true,etco2:11,poor:true},say:'CPR中。圧迫している看護師の額に汗。EtCO₂ 11 mmHg に低下。',hint:'圧迫の質を見直して交代。難治性 VF にアミオダロン 300 mg。',need:[['amio','lido'],'qcpr'],needMsg:'抗不整脈薬の投与と、圧迫の質の見直し',advance:'s9',fine:['iv','bvm','cpr','epi'],bad:{}},
  s9:{pt:{cpr:false,rhythm:'nsr',hr:112,pulse:true,etco2:37},say:'2分経過。リズムチェック：組織化された調律。EtCO₂ 37 mmHg に上昇。',hint:'脈拍確認を。',ok:{pulse:['s10']},bad:{shock:'組織化された調律です。',cpr:'まず脈拍確認（10秒以内）を。'}},
  s10:{pt:{spo2on:true,spo2:90,sys:80,dia:46,rr:14},bp:1,say:'頸動脈を触知。ROSCです。',hint:'ROSC後ケアへ。',ok:{post:['end']},fine:['bvm','iv','pulse'],bad:{epi:'ROSC後にボーラスのアドレナリンは使いません。',cpr:'脈拍があります。',shock:'ROSCしています。'}}
 }};

const EXAM_NOTE='<p class="note">認定試験です。ヒントは出ません。60点以上で合格。</p>';

function makeCase(o){
 const STAGE_TABS=o.tabs||['o2','hf','vent','drain','pump','defib','xray'];
 const SC={id:o.id,exam:true,dedStep:{swapng:'swap',ne10:'ne',negamma:'ne',relb:'rel',lateo2:'o2',ncpap:'nset'},hideSteps:true,title:o.title,speed:o.startStage===2?1:5,speeds:[1,2,5,10],limit:o.limit||2700,
  patient:o.patient,monitor:Object.assign({trend:'spo2',band:o.band||[92,96],extra:(o.stage1||o.startStage===2?'':'<span>ROX <b class="m-rox">--</b></span>')+`<span>段階 <b class="m-stage">${o.startStage||1}</b></span>`},o.monitor||{}),
  lead:o.lead+EXAM_NOTE,order:o.orders[o.startStage||1],steps:o.steps,debrief:o.debrief,
 build(ctx){
  const p=ctx.patient,s=ctx.s;
  s.stage=o.startStage||1;s.vs=null;s.ds=null;s.drainIn=false;s.sep=o.sep0||0;
  const st=Ox.newState(o.o2init||{});s.st=st;
  if(o.stage1==='copd'){p.co2=o.co2Start||74;p.fio2=.9;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2]}
  const dr=Dr.newDrain({clamp:true,seal:0,sucWater:0,wall:{on:false,kpa:0},sucConn:false});
  const pl=Dr.newPleura({V:0,leak:0,map0:80,hr0:108,rr0:26,fio2:.21});s.dr=dr;s.pl=pl;
  const sp=new Pm.SyringePump(o.pumpInit?Object.assign({patient:p},o.pumpInit(p)):{patient:p,connected:false});s.sp=sp;
  if(o.pumpInit){s.neStarted=true;s.old=sp.syringe;if(o.steadyNE)p.setSteady(o.steadyNE)}
  const log=(m,c)=>ctx.log(m,c);
  const NE_RATE=+(0.05*o.patient.weight*60/60).toFixed(1);s.NE=NE_RATE;
  // ---- 酸素・HFNC
  const onO2=(k,v)=>{
    if(k==='device'){log(`デバイス：${Ox.DEV[v]}`,'info');if(o.stage1==='copd'&&v==='none')ctx.deduct('o2stop',20,'酸素を完全に止めた');if(o.stage1==='copd'&&(v==='vm'||v==='nc')){ctx.mark('dev');s.chg=ctx.t}}
    if(k==='wall')log(`酸素流量 ${v} L/min`);if(k==='vset')log(`ベンチュリ ${v}%`);
    if(k==='hrun')log(v?'HFNC 開始':'HFNC 停止','info');
    if(k==='hrun'&&v&&!st.hf.water)ctx.deduct('dry',10,'滅菌水をつながずに HFNC を開始した');
    if(k==='hflow'||k==='hfio2')log(`HFNC ${st.hf.flow} L/min・FiO₂ ${st.hf.fio2}%`);
  };
  const wall=Ox.renderWall(st,{onChange:onO2}),face=Ox.renderFace(st,p,{onChange:onO2,only:o.stage1==='copd'?['none','nc','sm','rm','vm']:undefined}),hf=Ox.renderHF(st,{onChange:onO2});
  const abg=Ox.abgCard(p,(g,txt)=>{log('血ガス：'+txt,'info');if(s.stage!==1)return;if(!s.chg)ctx.mark('abg1');else if(ctx.t-s.chg>=120)ctx.mark('abg2')});
  // ---- ドレーン
  const onDr=(k,v)=>{
    if(k==='seal'&&v>=1.5)log('水封室に滅菌水 2 cm');
    if(k==='sucWater')log(`制御室の水 ${v} cm`);
    if(k==='clamp'&&!v){log('ドレーンのクランプを開けた','info');if(dr.seal<1.5)ctx.deduct('noseal',15,'水封室に水がないままクランプを開けた')}
    if(k==='clamp'&&v&&s.stage>=3)ctx.deduct('drclamp',15,'エアリークのある患者でドレーンをクランプした');
    if(k==='wallon'||k==='kpa'||k==='sucConn')log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa${dr.sucConn?'':'（未接続）'}`);
    if(k==='bag'&&v==='high')ctx.deduct('high',10,'ドレーンバッグを胸より高くした');
  };
  const dUnit=Dr.renderUnit(dr,pl,p,{onChange:onDr}),dWall=Dr.renderWallSuc(dr,{onChange:onDr}),dChest=Dr.renderChest(dr,pl,p,{onChange:onDr});
  ctx.onXray=(col,fl,ten,txt)=>{log('X線：'+txt,'info');if(s.stage===3&&col>.1)ctx.mark('recog')};
  const xr=Dr.renderXray(pl,ctx,{tube:()=>s.drainIn});
  // ---- シリンジポンプ
  sp.on((t,v)=>{
    if(s.staff)return;
    if(t==='primed'){log('プライミング完了','ok');if(s.stage===4&&s.old&&sp.syringe!==s.old)s.newPrimed=true}
    if(t==='connect'&&v&&sp.syringe&&!sp.syringe.primed)ctx.deduct('noprime',10,'ノルアドレナリンをプライミングせずに接続した');
    if(t==='ffbolus')ctx.deduct('ffb',15,'接続したまま早送りした（ノルアドレナリンのボーラス）');
    if(t==='relbolus'&&v>.15)ctx.deduct('relb',15,`圧を逃がさずに三方活栓を開けた（${fmt(v,2)} mL がボーラス）`);
    if(t==='release'&&v>0&&!sp.stopcock&&s.occT)ctx.mark('rel');
    if(t==='start'){log(`ノルアドレナリン開始 ${fmt(sp.rate)} mL/h（${fmt(sp.gamma,3)} γ）`,'info');
      if(s.occT&&sp.stopcock&&!ctx.marks.has('occ'))ctx.mark('occ');
      if(s.old&&sp.syringe!==s.old&&!s.swapT){s.swapT=ctx.t;const g=ctx.t-(s.stopT??ctx.t);if(g<=120&&s.newPrimed)ctx.mark('swap');else ctx.deduct('swapng',10,`シリンジ交換の中断 ${D.mmss(g)}${s.newPrimed?'':'・プライミングなし'}`)}
      if(!s.neStarted){s.neStarted=true;if(sp.rate>=25)ctx.deduct('ne10',25,`${fmt(sp.rate)} mL/h で開始した（10倍量）`);else if(Math.abs(sp.rate-NE_RATE)<=.2&&sp.connected)ctx.mark('ne');else ctx.deduct('negamma',10,`開始流量 ${fmt(sp.rate)} mL/h（0.05 γ ＝ ${fmt(NE_RATE)} mL/h）`)}}
    if(t==='rate'&&s.neStarted){log(`ノルアドレナリン ${fmt(v.v)} mL/h（${fmt(sp.gamma,3)} γ）`);if(v.v-v.old>NE_RATE+.2)ctx.deduct('nejump',5,'一度に 0.05 γ を超えて増量した')}
    if(t==='alarm')log('シリンジポンプ：'+v.msg,'bad');
  });
  let nSup=0;const spv=Pm.renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',supply:()=>nSup++<3?Pm.NAD():null});
  // ---- 人工呼吸器・除細動器（iframe）
  const ventBox=el(`<div class="cs-frame"><p class="note cs-wait">挿管後に人工呼吸器をつなぎます。</p></div>`);
  const defBox=el(`<div class="cs-frame"><p class="note cs-wait">除細動器はベッドサイドに待機しています。</p></div>`);
  let ventF=null,defF=null;
  const toVent=m=>{try{ventF&&ventF.contentWindow.postMessage(Object.assign({dojo:'to-vent'},m),'*')}catch(e){}};
  const toDef=m=>{try{defF&&defF.contentWindow.postMessage(Object.assign({dojo:'to-defib'},m),'*')}catch(e){}};
  s.toVent=toVent;
  const onMsg=e=>{
    const m=e.data||{};if(ctx.done)return;
    if(ventF&&e.source===ventF.contentWindow&&m.dojo==='vent'){
      if(m.type==='ready')toVent({cmd:'start',pt:o.ventPt,v:o.ventV,side:'左',note:o.ventNote||'挿管直後。設定は前の患者のまま。'});
      if(m.type==='state')s.vs=m;
      if(m.type==='lowT'){ctx.deduct('vlow',10,'低酸素・低血圧が続いた（人工呼吸器）')}
      if(m.type==='act')ventAct(m.k);
    }
    if(defF&&e.source===defF.contentWindow&&m.dojo==='defib'){
      if(m.type==='ready'&&!s.megaSent){s.megaSent=true;toDef({cmd:'mega',sc:o.arrest})}
      if(m.type==='pt')s.ds=m;
      if(m.type==='megaEnd'){ctx.mark('acls');if(m.rosc)ctx.mark('rosc');
        if(m.score<50)ctx.deduct('megalow',10,`メガコードの評価が低い（${m.score} 点）`);
        ctx.finish(!!m.rosc,`メガコード ${m.score} 点（ショック ${m.shocks} 回${m.ccf!=null?`・胸骨圧迫の割合 ${m.ccf}%`:''}）。`+(m.rosc?'ROSC まで到達しました。':'ROSC に至りませんでした。'))}
    }
  };
  window.addEventListener('message',onMsg);
  window.addEventListener('dojo:leave',function h(){window.removeEventListener('message',onMsg);window.removeEventListener('dojo:leave',h)});
  function ventAct(k){
    if(s.plugOn&&['listen','bag'].includes(k))ctx.mark('plugeval');
    if(s.plugOn&&k==='suction'){ctx.mark('suction');s.plugOn=false}
    if(s.stage!==3)return;
    if(['listen','echo','bag','xray'].includes(k)&&pl.V>250)ctx.mark('recog');
    if(k==='decomp'&&pl.V>250){pl.V*=.3;ctx.mark('recog');log('胸腔穿刺で脱気（一時的。ドレーンが必要）','ok')}
  }
  // ---- 処置・連絡（右の「処置・評価」）
  const rox=()=>{const fi=st.device==='hf'&&st.hf.on?st.hf.fio2/100:(st.eff?st.eff.fio2:.21);return p.spo2/fi/p.rr};
  if(!o.stage1&&o.startStage!==2)ctx.act('ROX 指数を計算する',()=>{if(s.stage!==1||o.stage1==='copd'){toast('いまは使いません');return}const r=rox();log(`ROX ＝ SpO₂ ${Math.round(p.spo2)} ÷ FiO₂ ${(st.device==='hf'&&st.hf.on?st.hf.fio2/100:(st.eff?st.eff.fio2:.21)).toFixed(2)} ÷ RR ${Math.round(p.rr)} ＝ ${fmt(r,2)}`,'info');if(st.device==='hf'&&st.hf.on)ctx.mark('rox')});
  if(o.startStage!==2)ctx.act('意識を確認する',()=>{const j=p.jcs;log('意識：'+(s.stage>=2?'鎮静中':j==='0'?'清明。会話できる':j.startsWith('I')?`JCS ${j}。ぼんやりしているが呼びかけには答える`:`JCS ${j}。呼びかけや痛み刺激でやっと開眼する`),'info');if(o.stage1==='copd'&&s.stage===1&&!j.startsWith('0'))ctx.mark('jcs')});
  if(o.startStage!==2)ctx.act(o.stage1==='copd'?'上級医に相談する':'上級医に挿管を依頼する',async()=>{
    if(s.stage!==1){toast('いまは使いません');return}
    if(o.stage1==='copd'){const w0=ctx.sim.paused;ctx.sim.paused=true;
      const r=await D.modal({title:'上級医に相談する',html:'<p>どう伝えますか。</p>',actions:[{label:'SpO₂ が低めなので、酸素を増やしたい',value:'o2'},{label:'CO₂ がたまって意識も悪い。挿管の準備をして NPPV を試したい',value:'niv'},{label:'NPPV を試しても良くならない。挿管してほしい',value:'tube'},{label:'まだ相談しない',value:0}]});
      ctx.sim.paused=w0;if(!r||s.stage!==1)return;
      const bad=p.ph<7.25&&/^II/.test(String(p.jcs));
      if(r==='o2')log('上級医「88〜92% に入っていれば十分。見るのは CO₂ と意識のほうだよ」','call');
      else if(r==='niv'){if(s.niv)log('上級医「もう始めているよ。効いているか見ていこう」','call');else if(bad){ctx.mark('niv');toNiv()}else log(`上級医「pH ${p.ph.toFixed(2)}・JCS ${p.jcs} だね。まず酸素を合わせて、もう少し様子を見よう」`,'call')}
      else if(!s.niv)log('上級医「まだ NPPV を試していないよ。CO₂ による意識障害なら、戻ることもある」','call');
      else if(!s.nivBad)log('上級医「まだ始めたばかり。設定と漏れを見て、血液ガスで判断しよう」','call');
      else if(!s.nivGas)log('上級医「血液ガスはどうなってる？ 前の値と比べて決めよう」','call');
      else{ctx.mark('intub');intubate()}
      return}
    const was=ctx.sim.paused;ctx.sim.paused=true;
    const opts=[{label:'HFNC で FiO₂ を上げても SpO₂ が保てない／ROX が低い',value:'ok',primary:true},{label:'SpO₂ が少し下がった',value:'early'},{label:'なんとなく不安',value:'vague'}];
    const r=await D.modal({title:'挿管を依頼する根拠',html:'<p>上級医に伝える根拠を選んでください。</p>',actions:opts});
    ctx.sim.paused=was;if(!r)return;
    const hfOn=st.device==='hf'&&st.hf.on,R=rox(),bad=hfOn&&((st.hf.fio2>=80&&p.spo2<92)||(R<4.88&&st.hf.fio2>=60));
    if(r==='ok'&&bad){ctx.mark('intub');intubate()}
    else if(r==='ok'&&!hfOn)log('まず HFNC を試してから判断しましょう','info');
    else if(r==='ok'){ctx.deduct('early',5,`まだ調整の余地がある（ROX ${fmt(R,2)}・FiO₂ ${st.hf.fio2}%）`)}
    else log('根拠を数字で伝えましょう','info');
  });
  ctx.act('胸腔ドレーンを依頼する',()=>{
    if(s.stage!==3){toast(s.stage<3?'いまは必要ありません':'ドレーンは入っています');return}
    if(s.drReq)return;s.drReq=ctx.t;ctx.mark('req');log('上級医に胸腔ドレーンを依頼した（準備に約40秒）','info');
  });
  // ---- タブ
  const ALL={o2:['酸素',[face.node,wall.node,abg],1],niv:['NPPV',[],1],hf:['HFNC',[hf.node],1],vent:['人工呼吸器',[ventBox],2],drain:['胸腔ドレーン',[dChest.node,dUnit.node,dWall.node],3],
    pump:['シリンジポンプ',[spv.node],4],defib:['除細動器',[defBox],5],xray:['胸部X線',[xr],2]};
  const TABS=STAGE_TABS.map(k=>[k,...ALL[k]]);
  const box=el(`<div class="cs-box"><div class="cs-tabs" role="tablist">${TABS.map(([k,l])=>`<button type="button" role="tab" data-t="${k}"><span class="dot"></span>${l}<small></small></button>`).join('')}</div>
    ${TABS.map(([k])=>`<div class="cs-panel devs" data-p="${k}" hidden></div>`).join('')}</div>`);
  TABS.forEach(([k,,ns])=>{const pn=box.querySelector(`[data-p="${k}"]`);ns.forEach(x=>pn.appendChild(x))});
  const avail=k=>{const t=TABS.find(x=>x[0]===k);if(!t)return false;if(k==='niv')return s.stage===1&&!!s.niv;if(k==='o2'||k==='hf')return s.stage===1&&!s.niv;if(k==='drain')return s.drainIn;if(k==='pump')return s.stage>=4||!!o.pumpInit;return s.stage>=t[3]};
  const showTab=k=>{if(!avail(k)){toast(k==='drain'&&s.stage===3?'ドレーンはまだ入っていません（依頼してください）':s.stage>1&&(k==='o2'||k==='hf'||k==='niv')?'挿管後は使いません':s.niv&&k==='o2'?'いまは NPPV で酸素を入れています':'まだ使いません');return}
    $$('.cs-tabs button',box).forEach(b=>b.setAttribute('aria-selected',b.dataset.t===k));$$('.cs-panel',box).forEach(x=>x.hidden=x.dataset.p!==k)};
  $('.cs-tabs',box).addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(b)showTab(b.dataset.t)});
  const wrap=el(`<div class="cs-wrap"></div>`);wrap.appendChild(box);
  // ---- 段階の移行
  function setOrder(i){const t=o.orders[i];if(!t)return;const ob=document.querySelector('.play .order .o-body');if(ob)ob.innerHTML=t;try{ctx.mk.notify('order')}catch(e){}if(matchMedia('(max-width:760px)').matches)toast('指示が更新されました（下の「課題」）');const ms=document.querySelector('.m-stage');if(ms)ms.textContent=i}
  function lockSpeed(){ctx.sim.speed=1;const g=document.querySelector('.play .spd');if(g){g.style.opacity='.4';g.style.pointerEvents='none';g.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='1'))}}
  function connectVent(){ventF=el(`<iframe title="人工呼吸器" src="apps/vent.html?inset#bridge" allow="autoplay; fullscreen" class="cs-if"></iframe>`);ventBox.innerHTML='';ventBox.appendChild(ventF);showTab('vent');s.stT=ctx.t}
  /* 九段：挿管の準備をしながら NPPV を試す。痰が多くてうまくいかない */
  function toNiv(){
    if(s.niv)return;s.niv=1;s.nivRt=ctx.rt;ctx.sim.speed=Math.min(ctx.sim.speed,2);$$('.play .spd button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===ctx.sim.speed));
    const ob=document.querySelector('.play .order .o-body');if(ob)ob.innerHTML=o.nivOrder;try{ctx.mk.notify('order')}catch(e){}
    ctx.call('上級医「CO₂ ナルコーシスだね。挿管の道具と人をそろえたうえで、NPPV を試そう」');
    s.nv=NV.build(ctx,Object.assign({co2:p.co2,o2:.4,fio2:p.fio2,spo2:p.spo2,o2name:'酸素マスク'},o.niv),{
      pull:()=>ctx.deduct('npull',5,'患者が NPPV のマスクを外した'),
      abg:l=>{const g=l[l.length-1].co2;if(s.nivBad&&ctx.t-s.nivBad<120&&g<s.nivCo2-2)log('下がっていた CO₂ が上がり始めている。数分後にもう一度','info');else if(s.nivBad){s.nivGas=1;ctx.mark('nabg');log(g>=s.nivCo2-2?'始める前から良くなっていない':'一度下がった CO₂ が、また上がってきている','info')}else log('始めたばかり。もう少したってから、もう一度測って比べる','info')}});
    s.nivCo2=p.co2;s.n.cs=Math.max(90,p.co2+6);
    ctx.act('視診・聴診する',c=>{if(s.niv)NV.ACT.look.f(c);else toast('いまは使いません')});ctx.act('声をかけて説明する',c=>{if(s.niv)NV.ACT.talk.f(c);else toast('いまは使いません')});
    const pn=box.querySelector('[data-p=niv]');s.nv.nodes.forEach(x=>pn.appendChild(x));showTab('niv')}
  async function intubate(){
    if(s.niv){s.niv=0;s.nivEnd=1;s.nv=null;s.n=null;NV.E.uninstall(p)}
    s.stage=2;ctx.sim.paused=true;
    await D.modal({title:'挿管',html:`<p>${o.intubText||'上級医が RSI（迅速導入）で挿管しました。チューブ 8.0 mm、門歯 22 cm で固定。'}</p><p>人工呼吸器をつなぎます。<b>設定は前の患者のまま</b>です。ここから時間は実時間で進みます。</p>`,dismiss:false,actions:[{label:'人工呼吸器へ',primary:true,value:1}]});
    ctx.sim.paused=false;lockSpeed();setOrder(2);log('挿管・人工呼吸器を接続','info');st.device='none';connectVent();
  }
  function toPtx(){s.stage=3;setOrder(3);pl.leak=o.ptxLeak||450;s.stT=ctx.t;if(o.ptxCall)ctx.call(o.ptxCall)}
  function insertDrain(){s.drainIn=true;log('上級医が左第5肋間・中腋窩線から 28 Fr のドレーンを挿入。クランプしたままバッグにつないだ。バッグの準備を。','info');showTab('drain');toVent({cmd:'note',text:'左胸腔ドレーンが挿入された（クランプ中）',cls:'info'})}
  function toShock(){s.stage=4;setOrder(4);s.stT=ctx.t;log(o.shockLog||'敗血症性ショックが進行。ノルアドレナリンの指示','info');showTab('pump')}
  function toArrest(){if(!o.arrest){ctx.finish(true,o.endText||'患者の状態が安定しました。');return}
    s.stage=5;setOrder(5);s.stT=ctx.t;log('VF！','bad');D.beep(980,.4,.06);
    defF=el(`<iframe title="除細動器" src="apps/defib.html?inset#megacode" allow="autoplay; fullscreen" class="cs-if"></iframe>`);defBox.innerHTML='';defBox.appendChild(defF);showTab('defib');
    toVent({cmd:'note',text:'心停止（VF）。用手換気へ切り替えを',cls:'w'});}
  s.fn={intubate,toNiv,toPtx,insertDrain,toShock,toArrest};
  if(s.stage===2){setTimeout(()=>{connectVent();lockSpeed()},0)}else showTab('o2');
  // ---- 毎ステップ
  let msgAcc=0;
  function tick(dt){
    if(s.nv)s.nv.tick(dt);
    else if(s.stage===1){
      if(o.stage1==='copd'){if(s.chg&&ctx.t-s.chg>180)p.resp.co2Base=Math.min(95,p.resp.co2Base+dt*.08);}
      else{p.resp.shunt=Math.min(.55,.15+ctx.t*.0003);p.resp.rrBase=26+(p.resp.shunt-.15)*40}
      Ox.tickState(st,p,dt,st.wall)}
    if(s.stage>=3){Dr.sysTick(dr,pl,p,dt)}
    sp.tick(dt);
    if(s.stage===4)s.sep=Math.max(o.sepMin??-36,s.sep-dt*.3);
    if(s.stage===2&&o.stage2==='copd')s.sep=Math.max(-14,s.sep-dt*.05); // 鎮静・陽圧換気による血圧低下
  }
  function update(rdt){
    wall.update(rdt);face.update(rdt);hf.update(rdt);dUnit.update(rdt);dWall.update(rdt);dChest.update(rdt);spv.update(rdt);s.nv&&s.nv.update(rdt);
    const rx=document.querySelector('.m-rox');if(rx)rx.textContent=s.stage===1&&st.device==='hf'&&st.hf.on?fmt(rox(),2):'--';
    msgAcc+=rdt||0;
    if(ventF&&msgAcc>.5){msgAcc=0;const c=Math.max(0,p.ce),ne=1.4*60*c/(c+.35);
      toVent({cmd:'ext',ext:{sysAdd:s.sep+ne+6*Math.min(2,(s.vs&&s.vs.fluid)||0),hrAdd:0},ptx:s.stage>=3?clamp(pl.V/2200,0,1):0})}
    const vs=s.vs,ds=s.ds;
    if(s.stage===5&&ds){p.ov=ds.pulse?{hr:Math.round(ds.hr),bp:`${ds.sys}/${ds.dia}`,map:`(${Math.round((ds.sys+2*ds.dia)/3)})`,spo2:ds.spo2,rr:'--',abp:true,intub:true,etco2:ds.etco2}:{hr:'---',bp:'---/---',map:'',spo2:'--',rr:ds.cpr?'CPR':'--',arrest:true,abp:true,intub:true,etco2:ds.etco2};p.ovS=ds.pulse?ds.spo2:70;p.ovM=ds.pulse?(ds.sys+2*ds.dia)/3:30}
    else if(s.stage>=2&&vs){const map=(vs.sys+2*vs.dia)/3;p.ov={hr:Math.round(vs.hr),bp:`${Math.round(vs.sys)}/${Math.round(vs.dia)}`,map:`(${Math.round(map)})`,spo2:Math.round(vs.spo2),rr:Math.round(vs.rr),abp:true,intub:true,etco2:vs.etco2};p.ovS=vs.spo2;p.ovM=map;p.rr=vs.rr||14}
    const alarm={vent:vs&&vs.al&&vs.al.some(a=>/上限|低下|無呼吸/.test(a)),pump:!!sp.alarm,drain:dr.disc||dr.backflow,defib:s.stage===5,niv:s.nv&&!!box.querySelector('[data-p=niv] .al-on')};
    $$('.cs-tabs button',box).forEach(b=>{const k=b.dataset.t;b.classList.toggle('al',!!alarm[k]);b.classList.toggle('off',!avail(k));b.querySelector('small').textContent=avail(k)?'':((k==='o2'||k==='hf')&&(s.stage>1||s.niv))||(k==='niv'&&s.nivEnd)?'使用終了':'未使用'});
  }
  return{nodes:[wrap],tick,update};
 },
 check(ctx,dt){
  const s=ctx.s,p=ctx.patient,st=s.st,vs=s.vs,{dr,pl,sp}=s;
  const hold=(k,c,sec)=>{s['h_'+k]=c?(s['h_'+k]||0)+dt:0;return s['h_'+k]>=sec};
  // 持ち時間（実時間）。過ぎたら上級医・看護師が代わりに対応して次の場面へ（その課題は未達成のまま）
  const due=(k,sec)=>{if(s['bx_'+k])return false;if(s['bs_'+k]==null)s['bs_'+k]=ctx.rt;const rem=sec-(ctx.rt-s['bs_'+k]);ctx.noteDue&&ctx.noteDue(rem);if(rem<=0){s['bx_'+k]=1;return true}return false};
  const staff=(msg,fn)=>{s.staff=1;try{fn&&fn()}finally{s.staff=0}ctx.call(msg);ctx.log('持ち時間を過ぎたため、代わりに対応してもらった','bad')};
  const syr=(rate,fresh)=>{sp.running=false;sp.alarm=null;sp.ff=false;if(fresh||!sp.syringe){sp.syringe=null;sp.setSyringe(Pm.NAD({primed:true}))}sp.syringe.primed=true;sp.seated=true;sp.slack=0;sp.stored=0;sp.connected=true;sp.stopcock=true;sp.rate=rate;sp.start()};
  // 1 挿管前
  if(s.stage===1&&o.stage1!=='copd'){
    if(st.device!=='none'&&p.spo2>=90&&ctx.t<240)ctx.mark('o2');
    if(ctx.t>240&&!ctx.marks.has('o2'))ctx.deduct('lateo2',10,'酸素の開始が遅れた');
    if(hold('sm',st.device==='sm'&&st.wall<5,20))ctx.deduct('smlow',10,'簡易酸素マスクを 5 L/min 未満で使った');
    if(st.device==='hf'&&st.hf.on&&st.hf.water&&st.hf.flow>=40)ctx.mark('esc');
    if(hold('lo',p.spo2<85,180)){ctx.deduct('latecall',15,'SpO₂ 85% 未満が続き、上級医が来て挿管を判断した');s.fn.intubate();return}
    if(due('s1',360)){staff('上級医「改善しないね。挿管しよう」');s.fn.intubate();return}
  }
  if(s.stage===1&&s.niv){const n=s.n,lk=n.linked();
    if(hold('ncp',lk&&n.set.mode==='CPAP',60))ctx.deduct('ncpap',10,'CPAP では換気を助けられず、CO₂ が下がらない');
    if(hold('nvt',lk&&n.set.mode!=='CPAP'&&n.set.rr>=10&&n.pr.vt>=300&&n.pr.leak<=45&&!s.nNiv,60))ctx.mark('nset');
    if(!lk&&!n.bvm.on&&!s.nivOn&&due('niv0',150))staff('上級医「S/T、IPAP 14・EPAP 4・回数 16 で始めたよ」',()=>{Object.assign(n.set,{mode:'ST',ipap:14,epap:4,rr:16});Object.assign(n.mask,{size:n.need,tens:3,shift:0,how:'strap'});n.on=true;s.nNiv=1});
    if(lk)s.nivOn=1;
    if(!s.nivBad&&(n.onT>=900||ctx.rt-s.nivRt>=200)){s.nivBad=ctx.t;n.sec=1;n.lung.vdx+=.12;n.worsen=3;ctx.call('看護師「吸引しても痰が取りきれません。胸の上がりが悪くなって、呼びかけへの反応も鈍いです」')}
    if(s.nivBad)n.cs=Math.max(n.cs,100);
    if(p.co2>=130){ctx.deduct('narc',20,'NPPV で粘っているうちに昏睡が深くなり、上級医が挿管した');s.fn.intubate();return}
    if(s.nivBad&&due('nivend',150)){staff('上級医「NPPV では追いつかない。挿管しよう」');s.fn.intubate();return}
    return}
  if(s.stage===1&&o.stage1==='copd'){
    if(p.co2>=105){ctx.deduct('narc',20,'CO₂ ナルコーシスで昏睡になり、上級医が挿管した');s.fn.intubate();return}
    if(hold('hypo',p.spo2<84,90))ctx.deduct('hypo',15,'SpO₂ 84% 未満が続いた');
    if(hold('vm',st.device==='vm'&&st.flow<Ox.vReq(st.vSet),30))ctx.deduct('vflow',5,'ベンチュリの指定流量より少ない');
    if(s.chg&&hold('band',p.spo2>=87.5&&p.spo2<=92.5,120))ctx.mark('band');
    if(s.chg&&ctx.t-s.chg>240&&!s.n1){s.n1=1;ctx.call('看護師「酸素は 88〜92% に入っているんですが、また眠そうになってきました。呼吸も浅くて速いです」')}
    if(due('s1',420)){staff('上級医「CO₂ が下がらず、意識も悪いね。挿管の準備をして NPPV を試そう」');s.fn.toNiv();return}
  }
  // 2 人工呼吸器
  if(s.stage===2&&vs){
    const vtk=vs.v.vt/vs.ibw;
    if(o.stage2==='copd'){
      if(vs.t-vs.ehT<90&&vs.ehT>0)ctx.mark('ehold');
      if(vs.v.rr<=12)ctx.mark('rrlow');
      if(vs.v.mode!=='PSV'&&vtk<=8.2)ctx.mark('vt');
      if(ctx.marks.has('ehold')&&vs.ipeep<4)ctx.mark('ipeep');
      if(vs.sys>=90&&vs.ipeep<4)ctx.mark('bp');
      if(hold('lowbp',vs.sys<70,180)){ctx.deduct('vlowbp',15,'過膨張による低血圧が3分以上続いた')}
      if(['ehold','rrlow','vt','ipeep','bp'].every(k=>ctx.marks.has(k))){s.okT=(s.okT||0)+dt;if(s.okT>45)s.fn.toPtx()}
      if(due('n2',150)&&!s.nudge){s.nudge=1;ctx.call('上級医「血圧が低いね。呼気ポーズで内因性 PEEP を測って、回数を下げてみて」')}
      if(due('s2',300)){if(!ctx.marks.has('ipeep'))staff('上級医「設定を変えるよ。回数 10 回、吸気時間を短くして呼気を長くとる」',()=>s.toVent({cmd:'testset',v:{rr:10,ti:.8,vt:Math.min(vs.v.vt,450)}}));s.fn.toPtx()}
    }else{
      if(vs.v.mode!=='PSV'&&vtk>=5.8&&vtk<=8.2)ctx.mark('vt');
      if(vs.v.peep>=8)ctx.mark('peep');
      if(vs.ppl!=null&&vs.t-vs.pplT<120&&vs.ppl<=30)ctx.mark('ppl');
      if(vs.spo2>=92&&vs.v.fio2<=.8)ctx.mark('sp');
      const core=['vt','peep','ppl','sp'].every(k=>ctx.marks.has(k));
      if(o.plug&&core&&!s.plugDone&&!s.plugOn){s.plugOn=true;s.plugDone=true;s.toVent({cmd:'ev',k:'plug',v:1});ctx.call('看護師「気道内圧のアラームが鳴っています。SpO₂ も下がってきました」')}
      if(core&&(!o.plug||(s.plugDone&&!s.plugOn))){s.okT=(s.okT||0)+dt;if(s.okT>45)s.fn.toPtx()}
      if(s.plugOn&&due('plug',120))staff('看護師「代わりに気管吸引しました。粘稠な痰がたくさん引けました」',()=>{s.toVent({cmd:'ev',k:'plug',v:0});s.plugOn=false});
      if(due('n2',150)&&!s.nudge){s.nudge=1;ctx.call('上級医「理想体重から VT を計算して、PEEP を上げて。プラトー圧も測って」')}
      if(due('s2',300)){if(!core)staff('上級医「肺保護換気にしておくよ。VT 6 mL/kg、PEEP 10」',()=>s.toVent({cmd:'testset',v:{mode:'VCV',vt:Math.round(vs.ibw*6/10)*10,peep:10,fio2:Math.min(vs.v.fio2,.6),rr:Math.max(vs.v.rr,22)}}));if(s.plugOn){s.toVent({cmd:'ev',k:'plug',v:0});s.plugOn=false}s.fn.toPtx()}
    }
  }
  // 3 気胸
  if(s.stage===3){
    if(ctx.t-s.stT>25&&!s.n3){s.n3=1;ctx.call('看護師「気道内圧の上限アラームが鳴っています。SpO₂ と血圧も下がっています」')}
    if(s.drReq&&!s.drainIn&&ctx.t-s.drReq>40)s.fn.insertDrain();
    if(s.drainIn&&!dr.clamp&&dr.seal>=1.5&&dr.sucConn&&dr.wall.on&&dr.sucWater>=10&&dr.bub>0){if(!s.nSet)ctx.mark('setup');s.setOk=1;if(!pl.heal)pl.heal=90}
    if(s.drainIn&&!s.setOk&&due('set3',120))staff('上級医「バッグを準備して、クランプを開けたよ」',()=>{dr.seal=2;dr.sucWater=15;dr.sucConn=true;dr.wall.on=true;if(!dr.wall.kpa)dr.wall.kpa=-2;dr.clamp=false;s.nSet=1});
    if(hold('ten',pl.V>=2300,120)){ctx.finish(false,'緊張性気胸が解除されず、心停止（PEA）になりました。陽圧換気中の気胸は急速に悪化します。');return}
    if(s.setOk&&pl.V<800&&vs&&vs.spo2>=90){s.rT=(s.rT||0)+dt;if(s.rT>40){if(!s.nSet)ctx.mark('resolved');s.fn.toShock()}}else s.rT=0;
    if(s.stage===3&&s.setOk&&due('s3',150))s.fn.toShock();
  }
  // 5 心停止：時間内に終わらなければ上級医が引き継ぐ
  if(s.stage===5&&due('s5',360)){staff('上級医「ここからは私が引き継ぐ」');ctx.finish(false,'ROSC に至らないまま、上級医が蘇生を引き継ぎました。');return}
  // 4 ショック
  if(s.stage===4&&vs){
    const map=(vs.sys+2*vs.dia)/3;
    if(o.pumpInit){
      if(!s.occT&&ctx.t-s.stT>60){s.occT=ctx.t;sp.stopcock=false;sp.stored=.6;ctx.call('看護師「CV から採血しました。……シリンジポンプのアラームです！」')}
      if(s.occT&&ctx.marks.has('occ')&&!s.nearT&&ctx.t-s.occT>120){s.nearT=ctx.t;sp.drainTo(2.4);sp.nearWarned=false;ctx.call('看護師「ノルアドの残量が少ないです。交換用は届いています」')}
      if(s.nearT&&s.stopT==null&&!(sp.running&&sp.syringe===s.old))s.stopT=ctx.t;
      if(s.occT&&!ctx.marks.has('occ')&&!s.nOcc&&due('occ4',120))staff('看護師「閉塞アラームでした。止めて圧を逃がしてから三方活栓を開け、同じ流量で再開しました」',()=>{const r=sp.rate||s.NE;sp.running=false;sp.alarm=null;sp.stored=0;sp.stopcock=true;sp.connected=true;sp.rate=r;sp.start();s.nOcc=1});
      if(s.nOcc&&!s.nearT&&ctx.t-s.occT>120){s.nearT=ctx.t;sp.drainTo(2.4);sp.nearWarned=false;ctx.call('看護師「ノルアドの残量が少ないです。交換用は届いています」')}
      if(s.nearT&&!s.swapT&&due('swap4',120))staff('看護師「新しいシリンジに交換して、同じ流量で再開しました」',()=>{if(!s.old)s.old=sp.syringe;syr(sp.rate||s.NE,true);s.swapT=ctx.t});
    }else{if(sp.syringe&&sp.seated&&sp.running&&sp.connected&&!ctx.marks.has('ne')&&sp.rate>2.5&&sp.rate<10&&s.neStarted&&!s.nNe)ctx.mark('ne');
      if(!s.neStarted&&due('ne4',150))staff(`上級医「ノルアドレナリンを 0.05 γ、${fmt(s.NE)} mL/h で始めておくよ」`,()=>{syr(s.NE);s.neStarted=true;s.nNe=1});
      if(s.neStarted&&!ctx.marks.has('map')&&!s.nMap&&due('map4',240))staff(`上級医「MAP が上がらないね。0.15 γ、${fmt(s.NE*3)} mL/h にしよう」`,()=>{if(!(sp.running&&sp.connected&&sp.stopcock))syr(s.NE*3);else sp.rate=+(s.NE*3).toFixed(1);s.nMap=1})}
    if(map>95)ctx.deduct('hyper',5,'MAP 95 を超えた（昇圧薬の過量）');
    const ready=!o.pumpInit||((ctx.marks.has('occ')||s.nOcc)&&s.swapT);
    if(map>=65&&sp.running&&ready){s.mT=(s.mT||0)+dt;if(s.mT>=90){if(!s.nMap)ctx.mark('map');if(!s.arrT)s.arrT=ctx.t}}else if(!ctx.marks.has('map'))s.mT=0;
    if(s.arrT&&ctx.t-s.arrT>40){s.fn.toArrest();return}
    if(due('s4',o.pumpInit?420:360)){s.fn.toArrest();return}
    if(hold('lomap',map<50,240)){ctx.deduct('shock',15,'MAP 50 未満が4分以上続いた');s.fn.toArrest()}
  }
 }};
 return SC;
}

/* ---------------- 七段：重症肺炎の一夜 ---------------- */
const SC7=makeCase({id:'dan7',limit:1800,title:'七段 認定試験',
 patient:{label:'68歳 男性',weight:62,dx:'重症肺炎',baseMap:80,baseHr:108,resp:{shunt:.15,grad:40,pif:40,rrBase:26,wob:8,sv:.62}},
 ventPt:VENT_PT,ventV:VENT_V,arrest:ICU_VF,ventNote:'挿管直後。設定は前の患者のまま。',
 lead:`<dl class="ptc"><dt>患者</dt><dd>68歳 男性　身長 168 cm　体重 62 kg</dd><dt>既往</dt><dd>高血圧・2型糖尿病</dd><dt>バイタル</dt><dd>室内気で SpO₂ 84%、呼吸数 28 回/分、血圧 132/74 mmHg、脈拍 108 回/分、体温 38.9℃</dd></dl><p>3日前から発熱と咳があり、今日になって息苦しさが強くなり救急外来を受診しました。市中肺炎の診断で一般病棟に入院します。CO₂ 貯留のリスクはありません。あなたは今夜の当直医で、この患者を朝まで担当します。</p>`,
 orders:{
  1:`<p>68歳男性、重症肺炎で救急外来から入院。室内気で SpO₂ 84%、呼吸数 28 回/分。CO₂ 貯留のリスクはありません。</p><div class="rx">酸素投与：SpO₂ 92〜96% を目標に。<br>改善しなければ HFNC。<br>HFNC でも改善しなければ挿管を相談</div>`,
  2:`<p>上級医が RSI で挿管しました（チューブ 8.0 mm、門歯 22 cm）。人工呼吸器は前の患者の設定のままです。</p><div class="rx">肺保護換気：VT は理想体重あたり 6〜8 mL/kg<br>PEEP を上げ、SpO₂ 92〜96%、FiO₂ は下げられるだけ下げる<br>吸気ポーズでプラトー圧 30 cmH₂O 以下を確認</div><p class="note">身長 168 cm・男性 → 理想体重 約64 kg</p>`,
  3:`<p>看護師「気道内圧の上限アラームが鳴っています。SpO₂ と血圧も下がってきました」</p><div class="rx">原因を探して対応。必要なら胸腔ドレーン（−15〜−20 cmH₂O）</div>`,
  4:`<p>気胸は落ち着きましたが、血圧が下がってきました。敗血症性ショックです。</p><div class="rx">ノルアドレナリン 3 mg＋生食 → 50 mL（60 µg/mL）<br>0.05 γ で開始、MAP 65 以上になるよう 0.05 γ ずつ増量<br>体重 62 kg → 0.05 γ ＝ 3.1 mL/h</div>`,
  5:`<p><b>モニターが VF に。</b>反応なし、頸動脈を触れません。</p><div class="rx">除細動器のメガコードで蘇生を</div>`},
 steps:[['o2','酸素をすぐに始める',1],['esc','HFNC を正しく準備して始める',1],['rox','ROX 指数で評価する',1],['intub','根拠を持って挿管を依頼する',2],
  ['vt','VT を理想体重あたり 6〜8 mL/kg に',2],['peep','PEEP を 8 以上に'],['ppl','プラトー圧を測る（30 以下）',1],['sp','SpO₂ 92% 以上・FiO₂ 80% 以下'],
  ['recog','気胸に気づく',2],['req','胸腔ドレーンを依頼する'],['setup','ドレーンバッグを準備してクランプを開ける',2],['resolved','肺が再膨張し、気道内圧・SpO₂ が戻る'],
  ['ne','ノルアドレナリンを正しく始める',2],['map','MAP 65 以上を保つ',1],['acls','VF に対して蘇生を行う',2],['rosc','ROSC',2]],
 debrief:`<ul><li>酸素療法は<b>目標を決めて段階的に</b>。HFNC で時間を稼ぎつつ、改善しなければ挿管を遅らせない。</li>
  <li>挿管直後は「前の患者の設定のまま」が起こりえます。<b>理想体重から VT を決め</b>、PEEP と FiO₂ を調整し、プラトー圧を確認します。</li>
  <li>陽圧換気中の気胸は、すぐに<b>緊張性</b>になります。気道内圧の急な上昇と血圧低下を見たら、まず疑う。</li>
  <li>昇圧薬は γ 計算・プライミング・少しずつの増量。</li>
  <li>心停止は ICU でも同じアルゴリズム。人工呼吸器から用手換気へ切り替えます。</li></ul>`});

/* ---------------- 九段：COPD 増悪 ― CO₂ ナルコーシスから NPPV・挿管、過膨張と気胸 ---------------- */
const SC9=makeCase({id:'dan9',limit:1800,title:'九段 認定試験',stage1:'copd',stage2:'copd',band:[88,92],co2Start:74,
 tabs:['o2','niv','vent','drain','pump','xray'],o2init:{device:'rm',wall:10},
 niv:{lung:'copd',lungX:{hco3:32,vdx:.45},sec:.4,bvm:true,set:{mode:'CPAP',ipap:8,epap:4,rr:6,fio2:40},mask:{size:'L',tens:2}},
 nivOrder:`<p>挿管の道具と人はベッドサイドにそろいました。NPPV は、前の患者の設定のまま届いています。</p><div class="rx">NPPV（S/T）　SpO₂ 88〜92%<br>自発呼吸が弱いので、回数と1回換気量（6 mL/kg 以上）を確かめる<br>血液ガスを再検し、続けるか挿管かを決める</div>`,
 patient:{label:'74歳 男性',weight:52,dx:'COPD 急性増悪',baseMap:86,baseHr:112,resp:{shunt:.1,grad:30,pif:30,rrBase:28,copd:4.5,co2Base:60,hco3:32,sv:.6}},
 ventPt:{name:'COPD 急性増悪',sex:'M',age:74,h:162,w:52,C:60,R:28,sh:.18,rec:.15,co2:1.2,hco3:32,vdx:60,spont:0,pmus:5,bp:118,hr:110},
 ventV:{mode:'VCV',fio2:.6,peep:5,vt:550,pinsp:15,rr:22,ti:1.2,ps:10,phigh:45},
 ventNote:'挿管直後。用手換気の流れで回数が多いまま設定されている。',intubText:'上級医が挿管しました（チューブ 7.5 mm、門歯 21 cm）。挿管までのバッグ換気は速めでした。',
 sepMin:-26,arrest:null,endText:'COPD の過膨張と気胸、ショックを乗り切り、ICU で状態が安定しました。',
 lead:`<dl class="ptc"><dt>患者</dt><dd>74歳 男性　身長 162 cm　体重 52 kg</dd><dt>既往</dt><dd>COPD（在宅酸素なし）、喫煙 60 pack-years</dd><dt>バイタル</dt><dd>SpO₂ 99%（リザーバー付きマスク 10 L/min）、呼吸数 28 回/分、血圧 138/82 mmHg、脈拍 112 回/分</dd></dl><p>3日前から痰が増え、息切れが悪化しました。救急隊がリザーバー付きマスク 10 L/min で搬送してきました。来院時からうとうとしています。あなたが救急外来から担当し、そのまま入院後も診ます。</p>`,
 orders:{
  1:`<div class="rx">目標 SpO₂ 88〜92%</div><p>CO₂ 貯留リスク：<b>あり</b>。悪化すれば、早めに上級医へ相談</p>`,
  2:`<p>上級医が挿管しました。人工呼吸器は、挿管前の用手換気の流れのまま <b>回数 22 回/分</b>で設定されています。</p><div class="rx">過膨張（auto-PEEP）に注意：呼気ポーズで内因性 PEEP を測る<br>回数を下げ、呼気時間を確保（VT は理想体重あたり 8 mL/kg 以下）<br>収縮期血圧 90 以上を保つ</div><p class="note">身長 162 cm・男性 → 理想体重 約59 kg</p>`,
  3:`<p>看護師「急に気道内圧のアラームです。血圧も下がっています」</p><div class="rx">原因を探して対応。必要なら胸腔ドレーン</div>`,
  4:`<p>気胸は落ち着きましたが、鎮静の影響もあって血圧が低いままです。</p><div class="rx">ノルアドレナリン 3 mg＋生食 → 50 mL（60 µg/mL）<br>0.05 γ で開始、MAP 65 以上になるよう 0.05 γ ずつ増量<br>体重 52 kg → 0.05 γ ＝ 2.6 mL/h</div>`},
 steps:[['abg1','血液ガスで CO₂ 貯留を確かめる',1],['dev','調節できるデバイスに替える',1],['band','SpO₂ 88〜92% に合わせる',1],['jcs','意識の悪化に気づく',1],['niv','挿管の準備をして NPPV を試す',2],['nset','NPPV：S/T と回数を設定し、1回換気量 300 mL 以上に',2],['nabg','NPPV：血液ガスを再検して比べる',1],['intub','良くならないと見切り、挿管を依頼する',2],
  ['ehold','呼気ポーズで内因性 PEEP を測る',2],['rrlow','換気回数を 12 以下に',1],['vt','VT を 8 mL/kg 以下に',1],['ipeep','内因性 PEEP を 4 未満にする',2],['bp','収縮期血圧 90 以上に戻す',1],
  ['recog','気胸に気づく',2],['req','胸腔ドレーンを依頼する'],['setup','ドレーンバッグを準備してクランプを開ける',2],['resolved','肺が再膨張し、気道内圧・SpO₂ が戻る'],
  ['ne','ノルアドレナリンを正しく始める',2],['map','MAP 65 以上を保つ',1]],
 debrief:`<ul><li>SpO₂ が高いのに意識が悪いときは CO₂ 貯留を疑い、<b>酸素は止めずに</b> 88〜92% へ。</li>
  <li>意識障害があると NPPV はふつう使えませんが、<b>CO₂ ナルコーシスは例外</b>です。すぐ挿管できる態勢をとって試します。</li>
  <li>自発が弱いので <b>S/T とバックアップ回数</b>。痰が多く、血液ガスも意識も良くならなければ、NPPV で粘らず挿管します。</li>
  <li>COPD・喘息の挿管直後は<b>過膨張（auto-PEEP）</b>で血圧が下がります。呼気ポーズで測り、回数を下げて呼気時間を確保します。</li>
  <li>過膨張の肺はブラが破れて<b>気胸</b>を起こしやすい。気道内圧の急上昇と血圧低下で疑う。</li>
  <li>挿管後の低血圧には、原因（過膨張・気胸・鎮静）を除いてから昇圧薬を。</li></ul>`});

/* ---------------- 十段：ICU の長い夜 ---------------- */
const SC10=makeCase({id:'dan10',limit:1500,title:'十段 認定試験',startStage:2,plug:true,ptxLeak:600,sepMin:-40,arrest:ICU_VF3,
 tabs:['vent','drain','pump','defib','xray'],
 patient:{label:'71歳 男性',weight:70,dx:'術後・敗血症性ショック',baseMap:72,baseHr:112,resp:{shunt:.1,grad:20,pif:30,rrBase:16,sv:.7}},
 ventPt:{name:'術後 ARDS（腹膜炎）',sex:'M',age:71,h:172,w:70,C:26,R:12,sh:.5,rec:.5,co2:1.2,hco3:20,vdx:30,spont:0,pmus:5,bp:88,hr:112},
 ventV:{mode:'VCV',fio2:.9,peep:5,vt:650,pinsp:15,rr:14,ti:1,ps:10,phigh:40},
 ventNote:'手術室から帰室。麻酔器の設定のまま人工呼吸器につながれた。',
 pumpInit:p=>({syringe:Pm.NAD({vol:18,primed:true}),infused:32,seated:true,rate:8.4,running:true,connected:true,stopcock:true}),steadyNE:.12,
 lead:`<dl class="ptc"><dt>患者</dt><dd>71歳 男性　身長 172 cm　体重 70 kg</dd><dt>既往</dt><dd>高血圧・心房細動（抗凝固薬内服）</dd><dt>状態</dt><dd>挿管・鎮静中。ノルアドレナリン 0.12 γ（8.4 mL/h）で MAP 70 前後</dd></dl><p>下部消化管穿孔・汎発性腹膜炎で緊急手術を受け、人工呼吸のまま ICU に帰室しました。あなたは今夜の ICU 当直で、この患者を朝まで担当します。</p>`,
 orders:{
  2:`<p>帰室直後。人工呼吸器は<b>麻酔器の設定のまま</b>（VT 650 mL・PEEP 5・FiO₂ 90%）。ノルアドレナリン 8.4 mL/h（0.12 γ）で MAP 70 前後。</p><div class="rx">肺保護換気：VT 6〜8 mL/kg（理想体重）、PEEP 8 以上、プラトー圧 30 以下<br>SpO₂ 92〜96%、FiO₂ は下げられるだけ下げる</div><p class="note">身長 172 cm・男性 → 理想体重 約68 kg</p>`,
  3:`<p>上級医が右内頸から中心静脈カテーテルを入れ直したところです（左鎖骨下の古いラインは抜去）。</p><div class="rx">変化があれば原因を探して対応。必要なら胸腔ドレーン</div>`,
  4:`<p>気胸は落ち着きました。ノルアドレナリンで MAP 65 以上を保ちます。</p><div class="rx">ノルアドレナリン 3 mg/50 mL（60 µg/mL）<br>MAP 65 以上を保つよう調整（0.05 γ ＝ 3.5 mL/h ずつ）<br>採血・シリンジ交換は中断を短く</div>`,
  5:`<p><b>モニターが VF に。</b>反応なし、頸動脈を触れません。</p><div class="rx">除細動器のメガコードで蘇生を</div>`},
 steps:[['vt','VT を理想体重あたり 6〜8 mL/kg に',2],['peep','PEEP を 8 以上に'],['ppl','プラトー圧を測る（30 以下）',1],['sp','SpO₂ 92% 以上・FiO₂ 80% 以下'],
  ['plugeval','気道内圧上昇の原因を診察で探す',1],['suction','気管吸引で痰を除く',2],
  ['recog','気胸に気づく',2],['req','胸腔ドレーンを依頼する'],['setup','ドレーンバッグを準備してクランプを開ける',2],['resolved','肺が再膨張し、気道内圧・SpO₂ が戻る'],
  ['rel','閉塞：圧を逃がしてから三方活栓を開ける',2],['occ','閉塞を解除して再開する'],['swap','シリンジ交換：プライミング済みで中断2分以内',2],['map','MAP 65 以上を保つ',1],
  ['acls','難治性 VF に対して蘇生を行う',2],['rosc','ROSC',2]],
 debrief:`<ul><li>手術室からの帰室直後は「麻酔器の設定のまま」になりがち。<b>理想体重で VT を決め直す</b>。</li>
  <li>気道内圧が上がったら DOPE：チューブの位置、閉塞（痰）、気胸、器械。まず聴診と用手換気。</li>
  <li>中心静脈カテーテルの挿入・入れ替えのあとは<b>医原性気胸</b>を疑う。</li>
  <li>カテコラミンの閉塞は「止める → 圧を逃がす → 開ける → 再開」、交換は手早く。中断はそのまま血圧低下になる。</li>
  <li>難治性 VF は 3回目のショック後にアミオダロン。EtCO₂ の低下は圧迫の質の低下。</li></ul>`});

D.caseData={ICU_VF,ICU_VF3,VENT_PT,VENT_V,SC:SC7,SC7,SC9,SC10,makeCase};
D.register({id:'case',name:'通しシナリオ',progress:()=>'',
  enter(app){let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,SC7,{onExit:()=>{location.hash='#dan'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}}}
});
})();
