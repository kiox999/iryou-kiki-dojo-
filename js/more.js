/* 医療機器道場 — 追加シナリオ（ポンプ s8〜s11・酸素 o7〜o11・ドレーン d7〜d11）
   いずれも「ヒヤリハットになりやすい場面」を中心に。各モジュールの部品をそのまま使う。 */
(()=>{
'use strict';
const D=window.Dojo;const {el,$,fmt,toast,mmss}=D;
const P=D.pump,O=D.oxygen,R=D.drain;
const PA=k=>P.PACT[k],OA=k=>O.OACT[k],DA=k=>R.DACT[k];

/* =============== 輸液・シリンジポンプ =============== */
P.SCN.push(
{id:'s8',title:'点滴が全開で落ちている',tag:'輸液ポンプ',lv:'応用',summary:'ドアが開いたままのフリーフロー。まずクレンメ、それから量を見積もって報告する。',
 speed:1,timeout:600,patient:{label:'86歳 女性',weight:46,dx:'慢性心不全（水分制限中）',baseMap:80,baseHr:88,spo2:95},
 lead:`<p>86歳女性、慢性心不全で入院中。水分制限のため、維持輸液は 20 mL/h とゆっくりです。</p><p>ナースコールで呼ばれて部屋に入ると、看護師が慌てています。</p>`,
 order:`<div class="rx">ソルデム3A 500 mL　20 mL/h（予定量 480 mL：残量）</div><p>心不全のため水分制限中</p>`,
 steps:[['stopff','フリーフローを止める（まずクレンメを閉じる）'],['door','ドアを閉める'],['set','流量 20・予定量 480 に合わせる'],['start','クレンメを開けて開始する'],['report','入った量を見積もって上級医に報告する']],
 ev:[{t:1,msg:'看護師「先生！ ポンプのドアが開いてて、点滴が全開で落ちてます！」'}],
 acts:[PA('trace'),PA('site'),{l:'上級医に報告する',f:ctx=>{const ip=ctx.s.ip;
   if(ip.freeflow){ctx.log('上級医「まず止めて！ 報告はそのあとでいいから」','call');return}
   const v=Math.round(ctx.s.ff||0);ctx.log(`上級医「約 ${v} mL 入ったのね。${v>60?'呼吸と SpO₂ を見て、30 分後にもう一度教えて。必要なら利尿薬を考える':'それなら大丈夫そう。呼吸の様子だけ見ておいて'}」`,'call');
   if(ctx.marks.has('stopff'))ctx.mark('report')}}],
 hint:`<p>何よりも先に<b>クレンメを閉じる</b>。ドアを閉めても止まりますが、まず手元のクレンメで確実に止めます。</p><p>止めたら、ボトルの目盛りの減り方から入った量を見積もり、上級医へ。そのあとで正しく設定して再開します。</p>`,
 build(ctx){
   const ip=new P.InfusionPump({patient:ctx.patient,bag:{name:'ソルデム3A 500 mL',vol:480,size:500},loaded:true,doorOpen:true,clampOpen:true,rate:20,vtbi:480});ctx.s.ip=ip;ctx.s.ff=0;
   ip.on((t,p)=>{
     if(t==='freeflow')ctx.s.ff+=p;
     if(t==='start'){if(ip.rate!==20||ip.vtbi!==480)ctx.deduct('set',15,`指示と違う設定で再開した（${ip.rate} mL/h・${ip.vtbi} mL）`);else ctx.mark('set')}
   });
   const v=P.renderInfusion(ip,{label:'ソルデム3A 500 mL'});
   return{nodes:[v.node],tick:dt=>ip.tick(dt),update:r=>v.update(r)};
 },
 check(ctx,dt){const ip=ctx.s.ip;
   if(!ctx.marks.has('stopff')&&!ip.freeflow){ctx.mark('stopff');ctx.log(`フリーフローが止まった（${mmss(ctx.t)}、約 ${Math.round(ctx.s.ff)} mL）`,'info');
     if(ip.clampOpen)ctx.log('ドアを閉めて止まりましたが、まずクレンメを閉じるのが基本です','info');
     if(ctx.t>30)ctx.deduct('slow',10,'止めるまでに30秒以上かかった')}
   if(ctx.s.ff>150){ctx.finish(false,'止めるのが遅れ、心不全の患者に 150 mL 以上が一気に入りました。');return}
   if(ip.loaded&&!ip.doorOpen)ctx.mark('door');
   if(ip.running&&ip.flowNow>0&&ip.rate===20&&ip.vtbi===480){ctx.mark('start');if(ctx.marks.has('report')){ctx.s.r=(ctx.s.r||0)+dt;if(ctx.s.r>=30)ctx.finish(true,`フリーフローを止め、約 ${Math.round(ctx.s.ff)} mL と報告し、正しく再開できました。`)}}
 },
 debrief:`<ul><li>フリーフローは「<b>ドア開＋クレンメ開</b>」で起こります。毎時 1 L 近い速さで落ちます。</li>
  <li>見つけたら<b>まずクレンメを閉じる</b>。原因探しや報告は止めてから。</li>
  <li>入った量はボトルの目盛りで見積もり、<b>心不全・小児・高齢者</b>では必ず報告します。</li>
  <li>ドアを開けるときは、先にクレンメを閉じる。これを習慣にすれば起きません。</li></ul>`},

{id:'s9',title:'ポンプを高く掛け替えたら',tag:'シリンジポンプ',lv:'応用',summary:'押子外れ＋高い位置でサイフォニング。止めて、高さを戻して、再開する。',
 speed:2,timeout:1200,patient:P.SHOCK,
 lead:`<p>68歳男性、敗血症性ショック。ノルアドレナリン 6.0 mL/h（0.1 γ）で MAP 68 前後です。</p><p>このあと CT に行くため、看護師がポンプを点滴棒の上のほうに掛け替えています。</p>`,
 order:`<p>体重 <b>60 kg</b></p><div class="rx">ノルアドレナリン 3 mg/50 mL<br>6.0 mL/h（0.1 γ）で継続</div><p>目標 MAP 65〜90</p>`,
 steps:[['stopsi','サイフォニングを止める'],['height','ポンプを患者（心臓）の高さに戻す'],['restart','押子を固定して 6.0 mL/h で再開する'],['goal','MAP 65〜90 を2分保つ']],
 ev:[{c:c=>c.s.ev,msg:'看護師「あれ、シリンジポンプが鳴ってます。掛け替えたときに何か外れたかも……」'}],acts:[PA('trace'),PA('site'),PA('call')],
 hint:`<p>押子がスライダーから外れ、ポンプが患者より高い位置にあると、薬液が<b>重力で勝手に流れ込みます</b>（サイフォニング）。</p><p>止めるには、三方活栓を閉じるか、押子を固定します。そのあと高さを戻して再開。</p>`,
 build(ctx){
   const sp=new P.SyringePump({patient:ctx.patient,syringe:P.NAD({vol:30,primed:true}),seated:true,rate:6,running:true,connected:true,stopcock:true});ctx.s.sp=sp;ctx.patient.setSteady(.1);ctx.s.si=0;
   sp.on((t,p)=>{if(t==='siphon')ctx.s.si+=p;if(t==='start'&&ctx.s.ev){if(Math.abs(sp.rate-6)<.05)ctx.mark('restart');else ctx.deduct('rate',10,`再開の流量が違う（${fmt(sp.rate)} mL/h）`)}});
   const v=P.renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL'});
   return{nodes:[v.node],tick:dt=>{if(!ctx.s.ev&&ctx.t>=30){ctx.s.ev=ctx.t;sp.setHeight(60);sp.seated=false;sp.setAlarm('seat','シリンジ・押子 外れ',true);ctx.log('ポンプが点滴棒の上（患者より約60 cm 高い）に掛け替えられた','info')}sp.tick(dt)},update:r=>v.update(r)};
 },
 check(ctx,dt){const sp=ctx.s.sp,p=ctx.patient;if(!ctx.s.ev)return;
   if(!ctx.marks.has('stopsi')&&sp.siphonRate===0&&ctx.t>ctx.s.ev+1){ctx.mark('stopsi');ctx.log(`サイフォニングが止まった（約 ${fmt(ctx.s.si,1)} mL ＝ ${Math.round(ctx.s.si*60)} µg が余分に入った）`,'info')}
   if(sp.siphonRate>0&&ctx.t-ctx.s.ev>90)ctx.deduct('long',15,'サイフォニングが90秒以上続いた');
   if(sp.height===0)ctx.mark('height');
   if(p.map>110)ctx.deduct('hyper',10,'MAP が 110 を超えた（ノルアドレナリンの過量）');
   if(sp.running&&sp.seated&&sp.height===0&&p.map>=65&&p.map<=90){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=120){ctx.mark('goal');ctx.finish(true,'サイフォニングを止め、安全に再開できました。')}}else ctx.s.g=0;
 },
 debrief:`<ul><li><b>押子外れ＋ポンプが高い</b>と、ポンプが止まっていても薬は流れ続けます。カテコラミンでは急な血圧上昇の原因になります。</li>
  <li>止めるのは<b>三方活栓を閉じる</b>か<b>押子を固定する</b>。そのうえで、ポンプは患者の心臓の高さに。</li>
  <li>掛け替え・搬送のあとは、押子の固定と高さを必ず確認します。</li></ul>`},

{id:'s10',title:'ノルアドレナリンを減らしていく',tag:'シリンジポンプ',lv:'応用',summary:'回復してきたら、少しずつ減らして止める。急な中止をしない。',
 speed:10,timeout:3600,patient:{label:'64歳 男性',weight:60,dx:'敗血症性ショック（回復期）',baseMap:52,baseHr:100,spo2:96},
 lead:`<p>64歳男性、敗血症性ショックの3日目。抗菌薬が効いてきて、ノルアドレナリン 9.0 mL/h（0.15 γ）で MAP は少しずつ上がってきています。</p><p class="note">時間は10倍速です。患者はこれからさらに回復していきます。</p>`,
 order:`<p>体重 <b>60 kg</b>　ノルアドレナリン 3 mg/50 mL</p><div class="rx">MAP 65〜85 を目標に、1〜3 mL/h（0.02〜0.05 γ）ずつ減量<br>1 mL/h まで下げられたら中止</div>`,
 steps:[['first','MAP が目標を超えたら減量を始める'],['step','1回 3 mL/h 以内ずつ下げる'],['low','1 mL/h 以下まで下げる'],['stop','止めて MAP 65 以上を3分保つ']],
 ev:[{c:c=>c.patient.map>86&&!c.s.dn,msg:'看護師「MAP 86 です。ノルアド、このままでいいですか」'}],acts:[PA('trace'),PA('call')],
 hint:`<p>MAP が上限を超えたら、1回に 1〜3 mL/h ずつ下げます。変えたら数分待って、血圧が落ち着くのを確かめます。</p><p>9 mL/h からいきなり止めると、血圧が急に下がります。</p>`,
 build(ctx){
   const p=ctx.patient,sp=new P.SyringePump({patient:p,syringe:P.NAD({vol:40,primed:true}),seated:true,rate:9,running:true,connected:true,stopcock:true});ctx.s.sp=sp;p.setSteady(.15);
   sp.on((t,v)=>{
     if(t==='rate'&&v.v<v.old){ctx.s.dn=1;ctx.mark('first');if(v.old-v.v>3.05)ctx.deduct('big',10,`一度に ${fmt(v.old)} → ${fmt(v.v)} mL/h へ下げた`);else ctx.mark('step');if(ctx.s.lastDn!=null&&ctx.t-ctx.s.lastDn<120)ctx.deduct('fast',5,'前の減量から2分たたずに次を下げた（効果を見ていない）');ctx.s.lastDn=ctx.t}
     if(t==='stop'){if(sp.rate>1.05)ctx.deduct('abrupt',20,`${fmt(sp.rate)} mL/h から急に中止した`);else{ctx.mark('low');ctx.s.off=ctx.t}}
   });
   const v=P.renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',showGamma:true});
   return{nodes:[v.node],tick:dt=>{p.baseMap=Math.min(76,52+ctx.t*.012);sp.tick(dt)},update:r=>v.update(r)};
 },
 check(ctx,dt){const sp=ctx.s.sp,p=ctx.patient,h=R.hold;
   if(sp.rate<=1.05&&sp.running)ctx.mark('low');
   if(h(ctx,dt,'hi',p.map>90,300))ctx.deduct('over',10,'MAP 90 以上が5分以上続いたのに減らさなかった');
   if(h(ctx,dt,'lo',p.map<60,60))ctx.deduct('drop',15,'減らしすぎて MAP 60 未満が1分以上続いた');
   if(!sp.running&&ctx.s.off!=null&&p.map>=65){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=180){ctx.mark('stop');ctx.finish(true,'ノルアドレナリンを安全に中止できました。')}}else ctx.s.g=0;
 },
 debrief:`<ul><li>回復期の過量にも気づくこと。<b>MAP が目標上限を超えたら減量</b>を考えます。</li>
  <li>1回 0.02〜0.05 γ ずつ、<b>数分あけて</b>効果を確かめながら。</li>
  <li>高い流量からの急な中止は、血圧の急低下を招きます。低い流量まで下げてから止めます。</li>
  <li>止めたあとも、しばらくはシリンジを外さずに置いておくと、再開が早くできます。</li></ul>`},

{id:'s11',title:'閉塞アラームが何度も鳴る',tag:'輸液ポンプ',lv:'応用',summary:'刺入部の腫れ＝血管外漏出。同じルートで再開しない。',
 speed:2,timeout:1500,patient:{label:'79歳 男性',weight:55,dx:'誤嚥性肺炎',baseMap:82,baseHr:90,spo2:95},
 lead:`<p>79歳男性、誤嚥性肺炎で入院中。左前腕の末梢ルートから維持輸液を 60 mL/h で投与しています。</p><p>しばらくすると、輸液ポンプが鳴りはじめます。</p>`,
 order:`<div class="rx">ソリタT3 500 mL　60 mL/h</div>`,
 steps:[['ack','アラームを止める'],['site','刺入部を観察して漏れに気づく'],['clamp','漏れているルートのクレンメを閉じる'],['newline','別の部位にルートを取り直す'],['restart','新しいルートで 60 mL/h を再開する']],
 ev:[{c:c=>c.s.ip&&c.s.ip.alarm&&c.s.ip.alarm.code==='occ'&&!c.s.n1,f:c=>{c.s.n1=1},msg:'看護師「また閉塞アラームです。さっき再開したばかりなのに」'}],
 acts:[PA('trace'),{l:'刺入部を観察する',f:ctx=>{ctx.log('刺入部：'+(ctx.s.inf?ctx.s.site:ctx.s.newl?ctx.s.site:'左前腕。発赤・腫脹なし。固定良好。'),'info');if(ctx.s.inf){ctx.s.found=1;ctx.mark('site')}}},{l:'別の部位にルートを取り直す',f:ctx=>{const s=ctx.s;if(!s.inf&&!s.found){ctx.log('いまのルートに問題は見つかっていません','info');return}if(s.newl){toast('取り直し済みです');return}
   if(s.ip.clampOpen)ctx.deduct('clampopen',5,'クレンメを開けたままルートを抜去した');
   s.inf=false;s.newl=true;s.ip.stored=0;s.site='（右前腕に新しく留置）発赤・腫脹なし。逆血あり。';ctx.mark('newline');ctx.log('右前腕に新しい末梢ルートを確保し、輸液セットをつなぎ替えた','ok')}},PA('call')],
 hint:`<p>閉塞の原因はポンプより下にあります。ルートをたどり、<b>刺入部</b>を見てください。</p><p>腫れて冷たく、押すと痛い → 血管外漏出。同じルートで再開せず、抜いて別の部位に取り直します。</p>`,
 build(ctx){
   const ip=new P.InfusionPump({patient:ctx.patient,bag:{name:'ソリタT3 500 mL',vol:380,size:500},loaded:true,doorOpen:false,clampOpen:true,rate:60,vtbi:500,infused:120,running:true});
   const s=ctx.s;s.ip=ip;s.inf=false;s.leak=0;
   ip.on((t,p)=>{if(t==='silence'&&p.code==='occ')ctx.mark('ack');
     if(t==='start'&&s.inf){s.restartSame=(s.restartSame||0)+1;ctx.deduct('same',15,'漏れているルートのまま再開した');}
     if(t==='start'&&s.newl&&ip.rate===60)ctx.mark('restart')});
   const v=P.renderInfusion(ip,{label:'ソリタT3 500 mL'});
   return{nodes:[v.node],tick:dt=>{
     if(!s.inf&&!s.newl&&ctx.t>=40){s.inf=true;s.site='左前腕の刺入部まわりが腫れて白っぽく、冷たい。押すと痛がる → 血管外漏出の疑い';}
     ip.tick(dt);
     if(s.inf&&ip.running&&ip.clampOpen&&ip.stopcock){const dv=ip.rate*dt/3600;ip.stored+=dv;s.leak+=dv}
   },update:r=>v.update(r)};
 },
 check(ctx,dt){const s=ctx.s,ip=s.ip;
   if(s.found&&!ip.clampOpen)ctx.mark('clamp');
   if(s.leak>30){ctx.finish(false,'漏れているルートに流し続け、皮下に 30 mL 以上が漏れました。');return}
   if(ctx.marks.has('restart')&&ip.running&&ip.flowNow>0){s.r=(s.r||0)+dt;if(s.r>=60)ctx.finish(true,'漏出に気づき、ルートを取り直して再開できました。')}
 },
 debrief:`<ul><li>閉塞アラームが<b>くり返す</b>ときは、刺入部の漏れ（血管外漏出）を疑います。</li>
  <li>腫脹・冷感・疼痛・滴下不良がそろえば、<b>同じルートでは再開しない</b>。抜いて別の部位へ。</li>
  <li>抗がん剤・カテコラミン・高浸透圧輸液・造影剤などは、漏れると組織障害が強い。施設の手順で対応し、上級医に報告します。</li></ul>`}
);

/* =============== 酸素投与デバイス =============== */
const owire=(ctx,st,extra)=>(k,v)=>{
  if(k==='device')ctx.log(`デバイス：${O.DEV[v]}`,'info');if(k==='wall')ctx.log(`流量 ${v} L/min`);if(k==='vset')ctx.log(`ベンチュリ ${v}%（指定 ${O.vReq(v)} L/min）`);
  extra&&extra(k,v)};
O.SCN.push(
{id:'o7',title:'簡易マスク 3 L のまま',tag:'デバイス',lv:'基本',summary:'簡易酸素マスクを 5 L 未満で使うと再呼吸になる。鼻カニュラに替えるか流量を上げる。',
 speed:5,timeout:1800,patient:{label:'81歳 女性',weight:45,dx:'心不全・肺炎',baseMap:86,baseHr:98,resp:{shunt:.12,grad:30,pif:28,rrBase:24,sv:.65}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>81歳女性、心不全と肺炎で入院中。夜勤帯の巡回で、<b>簡易酸素マスク 3 L/min</b> がついているのに気づきました。</p><p>SpO₂ は 94% 前後です。本人は「なんだか息苦しい」と言っています。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">酸素投与　SpO₂ 92〜96% を目標</div><p>CO₂ 貯留リスク：なし</p>`,
 steps:[['look','診察してマスク内の再呼吸に気づく'],['fix','鼻カニュラにするか、マスクを 5 L 以上にする'],['band','SpO₂ 92〜96% を3分保つ']],
 ev:[{t:2,msg:'患者「なんだか、マスクの中が息苦しくて……」'}],acts:[OA('look'),OA('jcs'),OA('call')],
 hint:`<p>簡易酸素マスクは、5 L/min 未満だと<b>吐いた息がマスクにたまり</b>、それをまた吸ってしまいます（再呼吸）。</p><p>3 L で足りる程度なら、鼻カニュラのほうが向いています。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'sm',wall:3});ctx.s.st=st;p.co2=43;
   const on=owire(ctx,st,(k,v)=>{if(k==='device'&&(v==='rm'||v==='hf'))ctx.deduct('over',10,`${O.DEV[v]}は過剰`)});
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>O.tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient,h=O.hold;
   if(ctx.s.looked)ctx.mark('look');
   const bad=st.device==='sm'&&st.wall<5;
   if(!bad&&st.device!=='none')ctx.mark('fix');
   if(h(ctx,dt,'sm',bad,300))ctx.deduct('stay',15,'簡易マスク 5 L 未満のまま5分以上たった');
   if(st.device==='none'&&p.spo2<90)ctx.deduct('off',10,'酸素を外して SpO₂ が下がった');
   if(ctx.marks.has('fix')&&p.spo2>=92&&p.spo2<=96.4){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('band');ctx.finish(true,`${O.DEV[st.device]} ${st.wall} L/min で、再呼吸なく目標範囲を保てました。`)}}else ctx.s.k=0;
 },
 debrief:`<ul><li>簡易酸素マスクは <b>5 L/min 以上</b>。それ未満では再呼吸で CO₂ がたまり、かえって苦しくなります。</li>
  <li>SpO₂ が保てていても、<b>デバイスと流量の組み合わせ</b>が正しいかを確認します。</li>
  <li>低い流量で足りるなら鼻カニュラ。マスクを使うなら 5 L 以上。</li></ul>`},

{id:'o8',title:'リザーバーバッグがしぼんでいる',tag:'デバイス',lv:'基本',summary:'リザーバー付きマスクは 10 L 以上。バッグの膨らみを見る。',
 speed:5,timeout:1500,patient:{label:'58歳 男性',weight:70,dx:'誤嚥性肺炎（重症）',baseMap:90,baseHr:112,resp:{shunt:.12,grad:150,pif:40,rrBase:30,sv:.6}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>58歳男性、重症の誤嚥性肺炎。救急外来から上がってきたばかりで、<b>リザーバー付きマスク 4 L/min</b> がついています。</p><p>SpO₂ 87% 前後、呼吸数 30 回/分です。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">酸素投与　SpO₂ 92% 以上</div>`,
 steps:[['look','診察してバッグのしぼみに気づく'],['flow','流量を 10 L/min 以上にする'],['band','SpO₂ 92% 以上を3分保つ'],['call','上級医に報告する']],
 ev:[{t:2,msg:'看護師「救急外来からリザーバー 4 L で上がってきました。SpO₂ 87% です」'}],acts:[OA('look'),OA('jcs'),{l:'上級医に報告する',f:ctx=>{const p=ctx.patient;ctx.log(`上級医「SpO₂ ${Math.round(p.spo2)} ね。リザーバーは 10 L 以上で。それで 92% いかなければ HFNC を考えるから、また教えて」`,'call');ctx.mark('call')}}],
 hint:`<p>リザーバーバッグは、<b>吸気のたびにしぼまない</b>だけの流量が必要です。目安は 10 L/min 以上。</p><p>少ない流量では再呼吸になり、高い濃度の酸素は届きません。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'rm',wall:4});ctx.s.st=st;
   const on=owire(ctx,st);
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>O.tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient,h=O.hold;
   if(ctx.s.looked)ctx.mark('look');
   if(st.device==='rm'&&st.wall>=10)ctx.mark('flow');
   if(h(ctx,dt,'mid',st.device==='rm'&&st.wall>=6&&st.wall<10,120))ctx.deduct('mid',10,'バッグが膨らまない流量（10 L 未満）のまま2分以上');
   if(st.device==='nc'||st.device==='sm')ctx.deduct('down',10,'重症の低酸素で、より弱いデバイスに替えた');
   if(h(ctx,dt,'lo',p.spo2<85,90))ctx.deduct('lo',15,'SpO₂ 85% 未満が続いた');
   if(ctx.marks.has('flow')&&p.spo2>=92){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180)ctx.mark('band')}else ctx.s.k=0;
   if(ctx.marks.has('band')&&ctx.marks.has('call'))ctx.finish(true,'リザーバーを正しい流量にして、SpO₂ を保てました。');
 },
 debrief:`<ul><li>リザーバー付きマスクは <b>10〜15 L/min</b>。吸気でバッグがしぼむなら流量が足りません。</li>
  <li>流量が少ないと再呼吸になり、FiO₂ は 40% 程度にしかなりません。</li>
  <li>10 L 以上でも SpO₂ が保てなければ、HFNC や NPPV を上級医と相談します。</li></ul>`},

{id:'o9',title:'ベンチュリの流量が足りない',tag:'CO₂',lv:'応用',summary:'指定流量を守ったうえで、濃度ダイヤルで SpO₂ 88〜92% に合わせる。',
 speed:10,timeout:2700,patient:{label:'76歳 男性',weight:52,dx:'COPD 急性増悪',baseMap:90,baseHr:102,resp:{shunt:.08,grad:25,pif:34,rrBase:24,copd:4.5,co2Base:55,hco3:32,sv:.6}},monitor:{trend:'spo2',band:[88,92]},
 lead:`<p>76歳男性、COPD の急性増悪。<b>ベンチュリマスク 28%</b> がついていますが、流量計は <b>2 L/min</b> になっています。</p><p class="note">時間は10倍速です。</p>`,
 order:`<div class="rx">目標 SpO₂ 88〜92%</div><p>CO₂ 貯留リスク：<b>あり</b></p>`,
 steps:[['flow','ダイヤルの指定流量に合わせる（24%＝2 L、28%＝4 L など）'],['band','SpO₂ 88〜92% を3分保つ'],['abg','血液ガスで CO₂ を確認する']],
 ev:[{t:2,msg:'看護師「ベンチュリ 28% って書いてあるんですけど、流量はいくつでしたっけ……」'}],acts:[OA('look'),OA('jcs'),OA('call')],
 hint:`<p>ベンチュリマスクは、<b>ダイヤルごとに決まった酸素流量</b>を流して初めて、表示どおりの濃度になります。</p><p>流量を合わせて SpO₂ が高すぎるなら、流量ではなく<b>ダイヤル（濃度）を下げて</b>、その指定流量に合わせます。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'vm',vSet:28,wall:2});ctx.s.st=st;p.co2=62;
   const on=owire(ctx,st,(k,v)=>{if(k==='device'&&(v==='rm'||v==='sm'))ctx.deduct('hi',15,`CO₂ 貯留のある患者に${O.DEV[v]}を使った`);if(k==='device'&&v==='none')ctx.deduct('stop',20,'酸素を止めた')});
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   const a=O.abgCard(p,(g,txt)=>{ctx.log('血ガス：'+txt,'info');if(ctx.marks.has('flow'))ctx.mark('abg')});
   return{nodes:[f.node,w.node,a],tick:dt=>O.tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient,h=O.hold;
   const okf=st.device==='vm'?st.wall>=O.vReq(st.vSet):st.device==='nc'&&st.wall<=2;
   if(okf&&st.device!=='none')ctx.mark('flow');
   if(h(ctx,dt,'vf',st.device==='vm'&&st.wall<O.vReq(st.vSet),600))ctx.deduct('vflow',10,'指定流量より少ないまま10分以上');
   if(h(ctx,dt,'hiS',p.spo2>95,600))ctx.deduct('hisp',10,'SpO₂ 95% 超が10分以上（CO₂ 貯留のリスク）');
   if(p.co2>=85)ctx.deduct('nar',10,'PaCO₂ が上がり意識が悪くなった');
   if(ctx.marks.has('flow')&&p.spo2>=87.5&&p.spo2<=92.5){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180)ctx.mark('band')}else ctx.s.k=0;
   if(ctx.marks.has('band')&&ctx.marks.has('abg'))ctx.finish(true,`ベンチュリ ${st.vSet}%・${st.wall} L/min で目標範囲を保てました。`);
 },
 debrief:`<ul><li>ベンチュリマスクは<b>指定流量より少ない</b>と、吸気流量に負けて濃度が安定しません。</li>
  <li>流量で濃度を下げるのではなく、<b>ダイヤルを替えて、その指定流量に</b>合わせます（24%＝2 L、28%＝4 L が一般的。製品の表示が優先）。</li>
  <li>変更後は血液ガスで PaCO₂ を確認します。</li></ul>`},

{id:'o10',title:'HFNC の水がない',tag:'HFNC',lv:'基本',summary:'加温加湿の水が切れた HFNC。乾燥で続けられなくなる前に補充する。',
 speed:5,timeout:1800,patient:{label:'70歳 女性',weight:50,dx:'間質性肺炎の増悪',baseMap:84,baseHr:100,resp:{shunt:.25,grad:40,pif:40,rrBase:28,sv:.62}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>70歳女性、間質性肺炎の増悪で HFNC（40 L/min・FiO₂ 50%）を使っています。SpO₂ 93% 前後で安定していました。</p><p>夜になって、本人が「鼻と喉がカラカラで痛い」と訴えています。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">HFNC　40 L/min・FiO₂ 50%　SpO₂ 92〜96%</div>`,
 steps:[['look','乾燥の訴えと給水なしに気づく'],['water','滅菌蒸留水をつなぐ'],['keep','HFNC を続けて SpO₂ 92% 以上を3分保つ']],
 ev:[{t:2,msg:'患者「鼻と喉がカラカラで痛い……これ、外したい」'},{c:c=>c.s.dry>200&&!c.s.st.hf.water,msg:'患者「もう無理、外す！」'}],acts:[OA('look'),OA('jcs'),OA('call')],
 hint:`<p>HFNC は大量のガスを流すので、<b>加温加湿</b>が欠かせません。加湿器の水（滅菌蒸留水）を確認しましょう。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'hf',hf:{on:true,flow:40,fio2:50,temp:37,cur:31,water:false}});ctx.s.st=st;ctx.s.dry=0;
   p.fio2=.5;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=owire(ctx,st,(k,v)=>{if(k==='water'&&v){ctx.mark('water');ctx.log('滅菌蒸留水をつないだ。加湿が戻る','ok')}if(k==='hrun'&&!v)ctx.deduct('off',10,'HFNC を止めた')});
   const h=O.renderHF(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['hf','none']});
   return{nodes:[h.node,f.node],tick:dt=>{if(!st.hf.water)ctx.s.dry+=dt;if(ctx.s.dry>260&&!ctx.s.pulled&&!st.hf.water){ctx.s.pulled=1;st.device='none';ctx.log('患者がカニュラを外してしまった','bad')}O.tickState(st,p,dt,0)},update:r=>{h.update(r);f.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient;
   if(ctx.s.looked)ctx.mark('look');
   if(ctx.s.pulled&&!ctx.s.pd){ctx.s.pd=1;ctx.deduct('pulled',15,'乾燥に耐えられず、患者が HFNC を外した')}
   if(st.hf.water&&st.device==='hf'&&st.hf.on&&p.spo2>=92){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('keep');ctx.finish(true,'加湿を戻して、HFNC を続けられました。')}}else ctx.s.k=0;
   if(p.spo2<82)ctx.deduct('lo',10,'SpO₂ 82% 未満になった');
 },
 debrief:`<ul><li>HFNC の大流量は、<b>加温加湿</b>がないと鼻や喉を傷め、続けられなくなります。</li>
  <li>加湿器には<b>滅菌蒸留水</b>。勤務の始めに水の残りと温度を確認します。</li>
  <li>外れたら、まず元のデバイスを付け直して SpO₂ を戻します。</li></ul>`},

{id:'o11',title:'SpO₂ が下がった、まず患者を見る',tag:'デバイス',lv:'入門',summary:'流量を上げる前に、カニュラが外れていないか見る。',
 speed:5,timeout:1200,patient:{label:'68歳 男性',weight:60,dx:'肺炎',baseMap:84,baseHr:96,resp:{shunt:.14,grad:35,pif:30,rrBase:22,sv:.66}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>68歳男性、肺炎で入院中。鼻カニュラ 2 L/min で SpO₂ 94% 前後でした。</p><p>寝返りを打ったあと、モニターの SpO₂ が下がってきました。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">酸素投与　SpO₂ 92〜96% を目標</div>`,
 steps:[['look','患者を見てカニュラのずれに気づく'],['fix','カニュラを鼻に付け直す'],['keep','SpO₂ 92〜96% を3分保つ']],
 ev:[{c:c=>c.s.disp&&c.patient.spo2<90&&!c.s.n,f:c=>{c.s.n=1},msg:'看護師「SpO₂ 88% に下がってきました。酸素、増やしますか？」'}],
 acts:[{l:'視診・聴診する',f:ctx=>{ctx.s.looked=true;ctx.log('呼吸：'+(ctx.s.disp?'鼻カニュラが鼻から外れて頬にずれている。':'')+O.breathTxt(ctx),'info');if(ctx.s.disp)ctx.s.found=1}},
   {l:'カニュラを付け直す',f:ctx=>{if(!ctx.s.disp){toast('カニュラは正しく付いています');return}ctx.s.disp=false;ctx.log('カニュラを鼻に付け直した','ok');if(!ctx.s.found)ctx.log('見つける前に付け直しました（先に診察して確認しましょう）','info');ctx.mark('fix')}},OA('call')],
 hint:`<p>SpO₂ が下がったら、機器の設定を変える<b>前に</b>、患者とデバイスを見ます。外れ・ずれ・チューブの折れ・プローブの外れ。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'nc',wall:2});ctx.s.st=st;p.fio2=.29;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=owire(ctx,st,(k,v)=>{if(k==='wall'&&ctx.s.disp&&!ctx.s.found)ctx.deduct('blind',10,'患者を見る前に流量を変えた');if(k==='device'&&ctx.s.disp&&!ctx.s.found)ctx.deduct('blind2',10,'患者を見る前にデバイスを替えた')});
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>{if(!ctx.s.dt0&&ctx.t>=25){ctx.s.dt0=1;ctx.s.disp=true;ctx.log('患者が寝返りを打った','info')}O.tickState(st,p,dt,ctx.s.disp?0:st.wall)},update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const p=ctx.patient,st=ctx.s.st;
   if(ctx.s.found)ctx.mark('look');
   if(O.hold(ctx,dt,'lo',p.spo2<85,120))ctx.deduct('lo',10,'SpO₂ 85% 未満が2分以上');
   if(ctx.marks.has('fix')&&p.spo2>=92&&p.spo2<=96.4){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('keep');ctx.finish(true,`原因を見つけ、${O.DEV[st.device]} ${st.wall} L/min のまま回復しました。`)}}else ctx.s.k=0;
 },
 debrief:`<ul><li>SpO₂ が下がったら、<b>まず患者とデバイス</b>。外れ・ずれ・チューブの屈曲・プローブ外れを確認します。</li>
  <li>原因を見ずに流量を上げると、外れが直ったときに過剰な酸素になります。</li>
  <li>寝返りや食事のあとは、カニュラがずれやすい時間です。</li></ul>`}
);

/* =============== 胸腔ドレーン =============== */
const devalOk=(ctx,k)=>()=>R.doEval(ctx).then(r=>{if(!r)return;if(r.okF&&r.okL)ctx.mark(k);else ctx.deduct('evalng',5,'水封室の評価を誤った')});
R.SCN.push(
{id:'d7',title:'ボトルが倒れた',tag:'トラブル',lv:'基本',summary:'水封室の水がこぼれると、空気が胸に戻る。すぐに水封を戻す。',
 speed:2,timeout:1200,patient:R.PT({label:'28歳 男性',dx:'左自然気胸'}),monitor:{trend:'spo2'},
 lead:`<p>28歳男性、左自然気胸でドレーン管理中（−15 cmH₂O 吸引、小さなエアリーク）。</p><p>清掃のあと、看護師がドレーンバッグのほうを見ています。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`,
 steps:[['seal','水封室に 2 cm まで注水する'],['eval','水封室を評価する'],['xray','X線で肺の状態を確かめる']],
 ev:[{c:c=>c.s.fell,msg:'看護師「さっき清掃のときにバッグが倒れちゃって……起こしたんですけど、水が減ってるかも」'}],acts:[DA('look'),DA('site'),DA('call')],
 hint:`<p>水封室の水が 2 cm より少ないと、<b>一方弁として働かず</b>、吸気のたびに空気が胸腔へ戻ります。</p><p>すぐに滅菌水を足して 2 cm に。それまでの間はクランプで止めてもかまいません（すぐ外す）。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:15,wall:{on:true,kpa:-2}}),pl=R.newPleura({V:50,leak:10,map0:82,hr0:90,rr0:18,fio2:.21});
   const onChange=(k,v)=>{if(k==='seal'){ctx.mark('seal');ctx.log(`水封室に注水（倒れてから ${mmss(ctx.t-(ctx.s.fell||ctx.t))}）`,'ok');if(ctx.t-ctx.s.fell>90)ctx.deduct('slow',10,'注水までに90秒以上かかった')}
     if(k==='clamp')ctx.log(v?'クランプした':'クランプを開けた');if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした')};
   ctx.onXray=(c,f,t,txt)=>{ctx.log('X線：'+txt,'info');if(ctx.marks.has('seal'))ctx.mark('xray')};
   const b=R.baseBuild(ctx,dr,pl,{onChange,onEval:devalOk(ctx,'eval')});
   const tk=b.tick;b.tick=dt=>{if(!ctx.s.fell&&ctx.t>=20){ctx.s.fell=ctx.t;dr.seal=.4;ctx.log('ドレーンバッグが倒れ、水封室の水がこぼれた','info')}tk(dt)};return b},
 check(ctx,dt){const {dr,pl}=ctx.s,p=ctx.patient;
   if(pl.tension>.7){ctx.finish(false,'水封が効かないまま、緊張性気胸になりました。');return}
   if(dr.clamp&&dr.seal>=1.5&&R.hold(ctx,dt,'cl',true,90))ctx.deduct('clampleft',10,'注水後もクランプしたままにした');
   if(['seal','eval','xray'].every(k=>ctx.marks.has(k))&&!dr.clamp&&p.spo2>=94)ctx.finish(true,'水封を戻し、肺の再膨張を確かめました。');
 },
 debrief:`<ul><li>水封室は<b>一方弁</b>。2 cm の水がないと、空気が胸腔へ逆戻りします。</li>
  <li>ボトルが倒れたら、水封室と吸引圧制御室の水の量を必ず確認します。</li>
  <li>注水までの短い間はクランプも可。注水したら<b>すぐ外す</b>。</li></ul>`},

{id:'d8',title:'吸引圧制御室の水が減っている',tag:'吸引',lv:'応用',summary:'激しい気泡で水が蒸発。15 cm に戻し、壁の吸引を下げて穏やかな気泡に。',
 speed:2,timeout:1500,patient:R.PT({label:'45歳 男性',dx:'左気胸（ブラ）'}),monitor:{trend:'spo2'},
 lead:`<p>45歳男性、左気胸でドレーン管理中。指示は −15 cmH₂O の持続吸引です。</p><p>部屋に入ると、ドレーンバッグから<b>ボコボコと大きな音</b>がしています。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`,
 steps:[['notice','制御室の水の減りに気づく'],['water','制御室を 15 cm まで満たす'],['wall','壁の吸引を下げて穏やかな気泡にする'],['keep','その状態を2分保つ']],
 ev:[{t:2,msg:'看護師「ずっとボコボコいってて、ほかの患者さんが眠れないって……」'}],acts:[DA('look'),DA('site'),DA('call')],
 hint:`<p>吸引圧を決めているのは<b>制御室の水の高さ</b>です（壁の吸引ではない）。水が減ると、かかる圧も弱くなります。</p><p>気泡が激しいのは壁の吸引が強すぎるサイン。水を蒸発させるので、穏やかに泡立つ程度まで下げます。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:4,wall:{on:true,kpa:-6}}),pl=R.newPleura({V:120,leak:40,map0:86,hr0:90,rr0:18,fio2:.21});
   const onChange=(k,v)=>{if(k==='sucWater'){ctx.mark('notice');if(v>=15&&v<=20)ctx.mark('water');if(v===0)ctx.deduct('empty',15,'制御室を空にした（壁の圧がそのままかかる）');if(v>20)ctx.deduct('deep',5,'指示より深くした（強い陰圧）')}
     if(k==='kpa')ctx.log(`壁の吸引 ${v} kPa`)};
   ctx.onXray=(c,f,t,txt)=>ctx.log('X線：'+txt,'info');
   return R.baseBuild(ctx,dr,pl,{onChange,onEval:()=>R.doEval(ctx)});},
 check(ctx,dt){const {dr}=ctx.s;
   if(ctx.marks.has('water')&&dr.bub>0&&dr.bub<=1)ctx.mark('wall');
   if(ctx.marks.has('water')&&dr.sucWater>=14&&dr.bub>0&&dr.bub<=1){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=120){ctx.mark('keep');ctx.finish(true,'吸引圧を指示どおりに戻し、穏やかな気泡にできました。')}}else ctx.s.k=0;
   if(R.hold(ctx,dt,'v',dr.bub>1,600))ctx.deduct('violent',10,'激しい気泡のまま10分以上');
 },
 debrief:`<ul><li>吸引圧は<b>制御室の水の高さ</b>（例：15 cm ＝ −15 cmH₂O）で決まります。</li>
  <li>壁の吸引は「穏やかに泡立つ」程度で十分。強すぎると水が蒸発し、うるさく、圧も変わってしまいます。</li>
  <li>勤務の始めと終わりに、制御室・水封室の水の量を確認します。</li></ul>`},

{id:'d9',title:'清拭のあと、バッグがベッドの上に',tag:'トラブル',lv:'基本',summary:'バッグが胸より高いと排液が逆流する。すぐに下げる。',
 speed:2,timeout:1200,patient:R.PT({label:'62歳 男性',dx:'左血胸（ドレーン留置後）'}),monitor:{trend:'spo2'},
 lead:`<p>62歳男性、左血胸でドレーンを入れて2日目。排液は血性で、量は落ち着いてきています（これまで 450 mL）。</p><p>清拭のあと、看護助手がドレーンバッグをベッドの上に置いたようです。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`,
 steps:[['lower','バッグを胸より低い位置に戻す'],['record','排液量と性状を記録する'],['eval','水封室を評価する']],
 ev:[{c:c=>c.s.up,msg:'看護助手「清拭終わりました。バッグは落ちないようにベッドの上に置いておきました」'}],
 acts:[DA('look'),DA('site'),{l:'排液量と性状を記録する',f:ctx=>{const dr=ctx.s.dr;ctx.log(`排液 ${Math.round(dr.coll)} mL、血性${ctx.s.back>5?`（逆流で約 ${Math.round(ctx.s.back)} mL 胸腔に戻った）`:''}`,'info');if(dr.bag==='low')ctx.mark('record')}},DA('call')],
 hint:`<p>バッグは常に<b>胸より低く</b>。高いと、たまった排液が胸腔に逆流します。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:15,wall:{on:true,kpa:-2},coll:450,fluid:'blood'}),pl=R.newPleura({V:0,leak:0,F:60,F0:510,bleed:10,map0:84,hr0:90,rr0:18,fio2:.21});ctx.s.back=0;
   const onChange=(k,v)=>{if(k==='bag'){ctx.log('バッグの位置：'+v);if(v==='low'&&ctx.s.up){ctx.mark('lower');if(ctx.t-ctx.s.up>120)ctx.deduct('slow',10,'下げるまでに2分以上かかった')}}};
   ctx.onXray=(c,f,t,txt)=>ctx.log('X線：'+txt,'info');
   const b=R.baseBuild(ctx,dr,pl,{onChange,onEval:devalOk(ctx,'eval')});
   const tk=b.tick;b.tick=dt=>{if(!ctx.s.up&&ctx.t>=15){ctx.s.up=ctx.t;dr.bag='high';ctx.log('ドレーンバッグがベッドの上（胸より高い位置）に置かれた','info')}const c0=dr.coll;tk(dt);if(dr.backflow)ctx.s.back+=Math.max(0,c0-dr.coll)};return b},
 check(ctx,dt){if(ctx.s.back>100){ctx.finish(false,'排液が 100 mL 以上胸腔へ逆流しました。');return}
   if(['lower','record','eval'].every(k=>ctx.marks.has(k)))ctx.finish(true,'すぐにバッグを下げ、排液を確かめました。');},
 debrief:`<ul><li>ドレーンバッグは<b>胸より低く</b>。高いと排液が逆流し、感染や再貯留の原因になります。</li>
  <li>清拭・移動・体位変換のあとは、バッグの位置とチューブを必ず確認します。</li>
  <li>倒れないようにするなら、ベッド柵の下に専用のフックで固定します。</li></ul>`},

{id:'d10',title:'排液が止まった？',tag:'血胸',lv:'応用',summary:'チューブのたるみ（ループ）に排液がたまると、出ているはずの血が出てこない。',
 speed:10,timeout:3600,patient:R.PT({label:'40歳 男性',dx:'左外傷性血胸'}),monitor:{trend:'map'},
 lead:`<p>40歳男性、交通外傷による左血胸。ドレーンを入れて1時間、最初に 600 mL 出たあと「排液が止まった」と申し送られました。</p><p>ただ、頻脈が続いています。</p><p class="note">時間は10倍速です。</p>`,
 order:`<div class="rx">胸腔ドレーン　−20 cmH₂O 持続吸引<br>1時間 200 mL 以上の排液が続けば外科に連絡</div>`,
 steps:[['trace','チューブをたどってたるみを見つける'],['fix','たるみを直す'],['xray','X線で胸腔内の貯留を確かめる'],['report','排液量を外科に報告する']],
 ev:[{t:2,msg:'看護師「さっきから排液がほとんど出てないので、止まったと思います」'}],
 acts:[DA('look'),DA('site'),{l:'外科に報告する',f:ctx=>{const s=ctx.s,v=Math.round(s.dr.coll-s.c0);
   if(!ctx.marks.has('fix')){ctx.log('外科医「止まった？ 本当に？ チューブは見た？」','call');return}
   ctx.log(`外科医「直してから ${v} mL 出たのね。${v>=150?'手術を考えるから、すぐ行く。輸血の準備を':'了解。1時間ごとに量を教えて'}」`,'call');if(v>=80)ctx.mark('report')}}],
 hint:`<p>排液が「止まった」ときは、本当に止まったのか、<b>どこかでたまっている</b>のかを区別します。チューブを患者側からたどりましょう。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:20,wall:{on:true,kpa:-3},coll:600,fluid:'blood',loop:true}),pl=R.newPleura({V:0,leak:0,F:200,F0:800,bleed:240,map0:80,hr0:108,rr0:20,fio2:.21});ctx.s.c0=600;
   const onChange=(k,v)=>{if(k==='trace'&&v.some(x=>/たるみ/.test(x)))ctx.mark('trace');if(k==='loopfix'){ctx.mark('fix');ctx.s.c0=ctx.s.dr.coll;ctx.s.fixT=ctx.t;ctx.log('たるみを直した。たまっていた血液が流れ出す','ok')}if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした')};
   ctx.onXray=(c,f,t,txt)=>{ctx.log('X線：'+txt,'info');ctx.mark('xray')};
   return R.baseBuild(ctx,dr,pl,{onChange,onEval:()=>R.doEval(ctx)})},
 check(ctx,dt){const {pl}=ctx.s,p=ctx.patient;
   if(p.map<55){ctx.finish(false,'出血が続き、ショックになりました（MAP 55 未満）。');return}
   if(R.hold(ctx,dt,'lp',ctx.s.dr.loop,900))ctx.deduct('loop',15,'たるみに気づかないまま15分以上');
   if(['trace','fix','xray','report'].every(k=>ctx.marks.has(k)))ctx.finish(true,'たるみを直し、続く出血を外科に伝えられました。');
 },
 debrief:`<ul><li>排液が急に減ったら、<b>チューブのたるみ・屈曲・凝血</b>を疑います。止まったと決めつけない。</li>
  <li>頻脈・血圧低下が続くのに排液が少ないなら、<b>胸腔内にたまっている</b>かもしれません。X線で確認します。</li>
  <li>血胸では、最初の排液量と1時間ごとの量（目安：1,000〜1,500 mL、または 200 mL/h が数時間）で手術を考えます。</li></ul>`},

{id:'d11',title:'抜去の前に',tag:'抜去',lv:'総合',summary:'エアリークが消えたのを確かめてから水封 → クランプテスト → X線。',
 speed:10,timeout:4800,patient:R.PT({label:'31歳 男性',dx:'左自然気胸（5日目）'}),monitor:{trend:'spo2'},
 lead:`<p>31歳男性、左自然気胸でドレーンを入れて5日目。エアリークはだいぶ少なくなり、咳をしたときだけ小さな気泡が出ます。</p><p>上級医から、抜去に向けた手順を任されました。</p><p class="note">時間は10倍速です。エアリークは時間とともに治っていきます。</p>`,
 order:`<div class="rx">エアリークが消えたら吸引を止めて水封へ<br>水封で問題なければクランプテスト（クランプ後に X線）<br>再膨張を保てていれば抜去可</div>`,
 steps:[['none','エアリークの消失を評価で確かめる'],['ws','吸引を止めて水封にする'],['clamp','リークがなくなってからクランプする'],['xray','クランプ後に X線で確かめる'],['report','上級医に「抜去可能」と報告する']],
 ev:[{t:2,msg:'上級医「リークが消えたら、手順どおりに進めておいて。報告待ってるね」'}],
 acts:[DA('look'),DA('site'),{l:'上級医に報告する',f:ctx=>{if(!ctx.marks.has('xray')){ctx.log('上級医「まだ早いかな。クランプして X線まで見てから教えて」','call');return}
   if(ctx.s.pl.V>200){ctx.log('上級医「X線で気胸が戻ってるね。抜去はやめて、クランプを外して吸引に戻そう」','call');return}
   ctx.log('上級医「X線も大丈夫だね。抜去しよう。準備をお願い」','call');ctx.mark('report')}}],
 hint:`<p>まず水封室の評価で、<b>咳をしても気泡が出ない</b>ことを確かめます。リークが残っているうちにクランプすると、気胸が再発します。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:15,wall:{on:true,kpa:-2}}),pl=R.newPleura({V:30,leak:25,heal:500,map0:84,hr0:84,rr0:16,fio2:.21});
   const onChange=(k,v)=>{
     if(k==='wallon'||k==='sucConn'){if((k==='wallon'&&!v)||(k==='sucConn'&&!v)){if(!ctx.marks.has('none'))ctx.deduct('early',10,'リークの消失を確かめる前に吸引を止めた');ctx.mark('ws');ctx.log('吸引を止めて水封にした','info')}}
     if(k==='clamp'&&v){ctx.s.clT=ctx.t;if(R.leakClass(pl)!=='none'){ctx.deduct('leakclamp',20,'エアリークが残っているのにクランプした');}else if(ctx.marks.has('ws'))ctx.mark('clamp');else ctx.deduct('order',5,'水封にする前にクランプした')}
     if(k==='clamp'&&!v)ctx.s.clT=null;};
   ctx.onXray=(c,f,t,txt)=>{ctx.log('X線：'+txt,'info');if(ctx.s.clT!=null&&ctx.t-ctx.s.clT>=300)ctx.mark('xray');else if(ctx.s.clT!=null)ctx.log('クランプしてからまだ時間がたっていません（しばらく待ってから撮影）','info')};
   return R.baseBuild(ctx,dr,pl,{onChange,onEval:()=>R.doEval(ctx).then(r=>{if(!r)return;if(r.okF&&r.okL&&r.truthL==='none')ctx.mark('none');else if(!(r.okF&&r.okL))ctx.deduct('evalng',5,'水封室の評価を誤った')})})},
 check(ctx,dt){const {pl}=ctx.s;
   if(pl.tension>.5){ctx.finish(false,'リークが残ったままクランプし、緊張性気胸になりました。');return}
   if(ctx.marks.has('report'))ctx.finish(true,'手順どおりに確かめて、抜去へ進めました。');
 },
 debrief:`<ul><li>抜去の流れ：<b>リーク消失 → 水封 → （施設によって）クランプテスト → X線 → 抜去</b>。</li>
  <li>リークの確認は、安静時だけでなく<b>咳をしてもらって</b>行います。</li>
  <li>リークが残っているうちにクランプすると、気胸が再発し、緊張性気胸になることもあります。</li></ul>`}
);
})();

/* =============== 追加（第2弾）：ポンプ s12〜s14・酸素 o12〜o14・ドレーン d12〜d14 =============== */
(()=>{
'use strict';
const D=window.Dojo;const {el,$,fmt,toast,mmss}=D;
const P=D.pump,O=D.oxygen,R=D.drain;
const PA=k=>P.PACT[k],OA=k=>O.OACT[k],DA=k=>R.DACT[k];
const owire=(ctx,extra)=>(k,v)=>{if(k==='device')ctx.log(`デバイス：${O.DEV[v]}`,'info');if(k==='wall')ctx.log(`流量 ${v} L/min`);if(k==='hflow')ctx.log(`HFNC 流量 ${v} L/min`);if(k==='hfio2')ctx.log(`HFNC FiO₂ ${v}%`);extra&&extra(k,v)};

P.SCN.push(
{id:'s12',title:'γ の指示、mL/h で入っていた',tag:'シリンジポンプ',lv:'基本',summary:'指示は 0.05 γ。体重から mL/h を計算し直し、設定の誤りを直す。',
 speed:2,timeout:1200,patient:{label:'48歳 女性',weight:50,dx:'敗血症性ショック',baseMap:56,baseHr:108,spo2:96},
 lead:`<p>48歳女性、敗血症性ショック。ノルアドレナリンを 0.05 γ で開始したところです。</p><p>しばらくして、血圧が思ったより上がっています。</p>`,
 order:`<p>体重 <b>50 kg</b>　ノルアドレナリン 3 mg/50 mL（60 µg/mL）</p><div class="rx">0.05 γ で開始</div><p>目標 MAP 65〜85</p>`,dcRate:2.5,
 steps:[['order','指示書と照合する'],['fix','2.5 mL/h（0.05 γ）に直す'],['dc','直した流量を看護師と確認する'],['goal','MAP 65〜85 を2分保つ']],
 ev:[{t:3,msg:'看護師「0.05 って書いてあったので、5.0 mL/h で始めました。血圧 102 まで上がってます」'}],acts:[PA('order'),{l:'直した流量を看護師と確認する',f:ctx=>{const sp=ctx.s.sp;if(Math.abs(sp.rate-2.5)<.05){ctx.log(`看護師「0.05 γ・体重 50 kg で 2.5 mL/h。表示も ${fmt(sp.gamma,3)} γ です。確認しました」`,'call');ctx.mark('dc')}else ctx.log(`看護師「いま ${fmt(sp.rate,1)} mL/h、${fmt(sp.gamma,3)} γ です。指示は 0.05 γ ですよね？」`,'call')}},PA('trace'),PA('call')],
 hint:`<p>γ（µg/kg/分）→ mL/h：0.05 × 50 kg × 60 分 ÷ 60 µg/mL ＝ <b>2.5 mL/h</b>。単位の取り違えはよく起こります。</p>`,
 build(ctx){const sp=new P.SyringePump({patient:ctx.patient,syringe:P.NAD({vol:40,primed:true}),seated:true,rate:5,running:true,connected:true,stopcock:true});ctx.s.sp=sp;ctx.patient.setSteady(.1);
   sp.on((t,v)=>{if(t==='rate'){if(Math.abs(v.v-2.5)<.05)ctx.mark('fix');else if(v.v<2.4)ctx.deduct('low',10,`下げすぎた（${fmt(v.v)} mL/h）`)}});
   const v=P.renderSyringe(sp,{label:'ノルアドレナリン 3mg/50mL',showGamma:true});return{nodes:[v.node],tick:dt=>sp.tick(dt),update:r=>v.update(r)}},
 check(ctx,dt){const p=ctx.patient,sp=ctx.s.sp;if(ctx.s.ordT==null&&ctx.events.some(e=>/指示書/.test(e.msg)))ctx.s.ordT=ctx.t;if(ctx.s.ordT!=null)ctx.mark('order');
   if(p.map>110)ctx.deduct('hyper',10,'MAP 110 を超えた');
   if(Math.abs(sp.rate-2.5)<.05&&sp.running&&p.map>=65&&p.map<=85){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=120)ctx.mark('goal')}else ctx.s.k=0;
   if(['fix','dc','goal'].every(k=>ctx.marks.has(k)))ctx.finish(true,'単位の取り違えに気づき、正しい流量に直せました。')},
 debrief:`<ul><li><b>γ ＝ µg/kg/分</b>。mL/h ＝ γ × 体重 × 60 ÷ 濃度（µg/mL）。</li><li>「0.05」のように単位のない数字は危険。指示は単位まで書き、ポンプの表示（γ 換算）でも確かめます。</li><li>直したら、もう一度ダブルチェック。</li></ul>`},

{id:'s13',title:'流量と予定量が逆',tag:'輸液ポンプ',lv:'基本',summary:'80 mL/h・500 mL のはずが、500 mL/h・80 mL。指示書と照合してすぐ止める。',
 speed:1,timeout:900,patient:{label:'90歳 女性',weight:40,dx:'脱水・心不全の既往',baseMap:78,baseHr:92,spo2:95},
 lead:`<p>90歳女性、脱水で入院。心不全の既往があります。輸液を始めたばかりです。</p><p>ベッドサイドでポンプの表示を見てみると……</p>`,
 order:`<div class="rx">ソルデム3A 500 mL　80 mL/h（予定量 500 mL）</div>`,
 steps:[['stop','すぐに止める'],['set','流量 80・予定量 500 に直す'],['restart','再開する'],['report','入った量を上級医に報告する']],
 acts:[PA('order'),PA('trace'),{l:'上級医に報告する',f:ctx=>{const v=Math.round(ctx.s.ip.infused);ctx.log(`上級医「${v} mL 入ったのね。${v>40?'心不全があるから、呼吸の様子を見ておいて':'それくらいなら大丈夫'}」`,'call');if(ctx.marks.has('restart'))ctx.mark('report')}}],
 hint:`<p>ポンプの表示を<b>指示書と1項目ずつ</b>照らします。流量と予定量の入れ違いは、開始直後の確認で見つけられます。</p>`,
 build(ctx){const ip=new P.InfusionPump({patient:ctx.patient,bag:{name:'ソルデム3A 500 mL',vol:500,size:500},loaded:true,doorOpen:false,clampOpen:true,rate:500,vtbi:80,running:true});ctx.s.ip=ip;
   ip.on((t)=>{if(t==='stop'&&!ctx.marks.has('stop')){ctx.mark('stop');ctx.log(`止めた（${mmss(ctx.t)}、約 ${Math.round(ip.infused)} mL 入った）`,'info');if(ctx.t>60)ctx.deduct('slow',10,'止めるまでに1分以上かかった')}
     if(t==='start'&&ctx.marks.has('stop')){if(ip.rate===80&&ip.vtbi>=400)ctx.mark('restart');else ctx.deduct('wrong',15,`違う設定で再開した（${ip.rate} mL/h・${ip.vtbi} mL）`)}});
   const v=P.renderInfusion(ip,{label:'ソルデム3A 500 mL'});return{nodes:[v.node],tick:dt=>ip.tick(dt),update:r=>v.update(r)}},
 check(ctx){const ip=ctx.s.ip;if(ip.rate===80&&ip.vtbi>=400)ctx.mark('set');if(ip.infused>150&&!ctx.marks.has('stop')){ctx.finish(false,'気づかないまま 150 mL 以上が速く入りました。');return}
   if(['restart','report'].every(k=>ctx.marks.has(k)))ctx.finish(true,'入れ違いに気づき、正しく直せました。')},
 debrief:`<ul><li>開始したら、<b>流量・予定量・薬剤・患者</b>を指示書と照合します。</li><li>入れ違いに気づいたら、まず止める。原因探しはそのあと。</li><li>高齢・心不全・小児では、少しの過量でも報告します。</li></ul>`},

{id:'s14',title:'どっちのポンプ？',tag:'シリンジポンプ',lv:'応用',summary:'ノルアドレナリンとプロポフォールが並んでいる。ラベルを確かめてから触る。',
 speed:2,timeout:1500,patient:{label:'60歳 男性',weight:60,dx:'重症肺炎（挿管・鎮静中）',baseMap:58,baseHr:100,spo2:95},
 lead:`<p>60歳男性、重症肺炎で挿管・鎮静中。シリンジポンプが2台並んでいます（ノルアドレナリンとプロポフォール）。</p><p>血圧が下がってきました。</p>`,
 order:`<p>体重 60 kg</p><div class="rx">ノルアドレナリン 3 mg/50 mL：MAP 65 未満なら 1 mL/h ずつ増量（上限 9 mL/h）<br>プロポフォール 1%：10 mL/h 継続</div>`,
 steps:[['label','ラベルを確かめる（ルートをたどる）'],['up','ノルアドレナリンを増やす'],['keep','プロポフォールは触らない'],['goal','MAP 65 以上を2分保つ']],
 ev:[{t:3,msg:'看護師「MAP 60 です。ノルアド上げてください。……あ、右のポンプです、たぶん」'}],acts:[PA('trace'),PA('order'),PA('call')],
 hint:`<p>「たぶん右」は信用しない。<b>シリンジのラベルとルート</b>を確かめてから操作します。</p>`,
 build(ctx){const p=ctx.patient;
   const ne=new P.SyringePump({patient:p,syringe:P.NAD({vol:40,primed:true}),seated:true,rate:3,running:true,connected:true,stopcock:true});
   const pr=new P.SyringePump({patient:null,syringe:P.NAD({label:'プロポフォール 1% 50mL',drug:'プロポフォール',conc:0,vol:40,primed:true}),seated:true,rate:10,running:true,connected:true,stopcock:true});
   ctx.s.sp=ne;ctx.s.pr=pr;p.setSteady(.05);
   pr.on((t,v)=>{if(t==='rate'||t==='stop'){if(!ctx.s.prT){ctx.s.prT=1;ctx.deduct('wrongpump',20,'プロポフォールのポンプを操作した（取り違え）')}}});
   ne.on((t,v)=>{if(t==='rate'&&v.v>v.old){ctx.mark('up');if(!ctx.s.traced)ctx.deduct('nolabel',5,'ラベルやルートを確かめずに操作した')}});
   const a=P.renderSyringe(pr,{label:'プロポフォール 1%'}),b=P.renderSyringe(ne,{label:'ノルアドレナリン 3mg/50mL',showGamma:true});
   return{nodes:[a.node,b.node],tick:dt=>{ne.tick(dt);pr.tick(dt);p.baseMap=58-(pr.running?(pr.rate-10)*1.5:-6)},update:r=>{a.update(r);b.update(r)}}},
 check(ctx,dt){const p=ctx.patient;if(ctx.s.traced!=null)ctx.mark('label');
   if(ctx.marks.has('up')&&p.map>=65){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=120){ctx.mark('goal');if(!ctx.s.prT)ctx.mark('keep');ctx.finish(true,'正しいポンプを操作して、血圧を戻せました。')}}else ctx.s.k=0},
 debrief:`<ul><li>ポンプが複数あるときは、<b>シリンジのラベル → ルート → 患者</b>の順に確かめてから触る。</li><li>ポンプ本体にも薬剤名を表示（ラベル・色分け）すると取り違えを防げます。</li><li>鎮静薬を誤って増やすと、血圧はさらに下がります。</li></ul>`}
);

O.SCN.push(
{id:'o12',title:'鼻カニュラ 6 L でも足りない',tag:'デバイス',lv:'基本',summary:'鼻カニュラの上限を知り、マスクに上げる。',
 speed:5,timeout:1800,patient:{label:'74歳 男性',weight:58,dx:'肺炎',baseMap:88,baseHr:104,resp:{shunt:.2,grad:60,pif:36,rrBase:26,sv:.64}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>74歳男性、肺炎。鼻カニュラの流量を少しずつ上げてきて、いま <b>6 L/min</b> です。SpO₂ 89% です。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">SpO₂ 92〜96% を目標</div><p>CO₂ 貯留リスク：なし</p>`,
 steps:[['up','鼻カニュラをやめてマスクにする'],['band','SpO₂ 92〜96% を3分保つ'],['call','上級医に報告する']],
 ev:[{t:2,msg:'看護師「カニュラ 6 L で 89% です。7 L にしますか？」'}],acts:[OA('look'),OA('call')],
 hint:`<p>鼻カニュラは <b>5 L/min くらいまで</b>。それ以上は鼻が乾いて痛いだけで、FiO₂ はあまり上がりません。マスク（簡易 5〜8 L、リザーバー 10 L 以上）に。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'nc',wall:6});ctx.s.st=st;
   const on=owire(ctx,(k,v)=>{if(k==='wall'&&st.device==='nc'&&v>6)ctx.deduct('nc7',10,'鼻カニュラを 6 L より上げた')});
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>O.tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient;if((st.device==='sm'&&st.wall>=5)||(st.device==='rm'&&st.wall>=10))ctx.mark('up');
   if(ctx.events.some(e=>e.type==='call'&&/上級医/.test(e.msg)))ctx.mark('call');
   if(ctx.marks.has('up')&&p.spo2>=92&&p.spo2<=96.4){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180)ctx.mark('band')}else ctx.s.k=0;
   if(['band','call'].every(k=>ctx.marks.has(k)))ctx.finish(true,`${O.DEV[st.device]} ${st.wall} L/min で目標範囲を保てました。`)},
 debrief:`<ul><li>鼻カニュラの FiO₂ の目安は 1 L で約 4% ずつ、<b>5〜6 L で頭打ち</b>。</li><li>足りなければデバイスを上げる：簡易マスク（5〜8 L）→ リザーバー（10〜15 L）→ HFNC。</li><li>酸素の必要量が増えていること自体を、上級医に伝えます。</li></ul>`},

{id:'o13',title:'HFNC から下ろす',tag:'HFNC',lv:'応用',summary:'よくなってきた。FiO₂ から下げ、流量を下げ、鼻カニュラへ。',
 speed:10,timeout:3600,patient:{label:'66歳 女性',weight:50,dx:'肺炎（回復期）',baseMap:86,baseHr:88,resp:{shunt:.14,grad:30,pif:34,rrBase:20,sv:.68}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>66歳女性、肺炎で HFNC（50 L/min・FiO₂ 50%）を使ってきました。だいぶよくなり、SpO₂ 99% です。</p><p class="note">時間は10倍速です。患者はさらに回復していきます。</p>`,
 order:`<div class="rx">SpO₂ 92〜96%。FiO₂ を先に 40% 以下へ、その後 流量を 30 L/min へ。安定すれば鼻カニュラへ</div>`,
 steps:[['fio2','先に FiO₂ を 40% 以下に下げる'],['flow','次に流量を 30 L/min 以下に下げる'],['nc','鼻カニュラに替える'],['band','鼻カニュラで SpO₂ 92〜96% を3分保つ']],
 acts:[OA('look'),OA('call')],
 hint:`<p>HFNC の離脱は、ふつう <b>FiO₂ → 流量</b> の順。流量を先に下げると、呼吸の仕事量が急に増えます。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'hf',hf:{on:true,flow:50,fio2:50,temp:37,cur:37,water:true},wall:0});ctx.s.st=st;
   const on=owire(ctx,(k,v)=>{if(k==='hflow'&&st.hf.fio2>40&&!ctx.s.ord){ctx.s.ord=1;ctx.deduct('order',10,'FiO₂ より先に流量を下げた')}});
   const h=O.renderHF(st,{onChange:on}),w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['hf','nc','sm']});
   return{nodes:[f.node,h.node,w.node],tick:dt=>{p.resp.shunt=Math.max(.06,p.resp.shunt-dt*.00003);O.tickState(st,p,dt,st.wall)},update:r=>{w.update(r);f.update(r);h.update(r)}}},
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient,h=st.hf;
   if(st.device==='hf'&&h.fio2<=40)ctx.mark('fio2');if(st.device==='hf'&&h.flow<=30&&ctx.marks.has('fio2'))ctx.mark('flow');
   if(st.device==='nc'&&st.wall>0){if(!ctx.marks.has('flow')&&!ctx.s.jump){ctx.s.jump=1;ctx.deduct('jump',10,'段階を踏まずに鼻カニュラへ替えた')}ctx.mark('nc')}
   if(O.hold(ctx,dt,'lo',p.spo2<90,120))ctx.deduct('lo',10,'SpO₂ 90% 未満が2分以上');
   if(O.hold(ctx,dt,'hi',p.spo2>98&&st.device==='hf',1200))ctx.deduct('slow',5,'SpO₂ 98% 超のまま20分以上下げなかった');
   if(ctx.marks.has('nc')&&p.spo2>=92&&p.spo2<=96.4){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('band');ctx.finish(true,`鼻カニュラ ${st.wall} L/min まで下ろせました。`)}}else ctx.s.k=0},
 debrief:`<ul><li>HFNC の離脱は <b>FiO₂ を 40% 以下 → 流量を 30 L/min 前後 → 鼻カニュラ</b>が一般的。</li><li>下ろすたびに、SpO₂ だけでなく<b>呼吸数・呼吸の仕事量</b>も見ます。</li><li>高すぎる SpO₂ を続ける理由はありません。</li></ul>`},

{id:'o14',title:'流量計は回っているのに',tag:'トラブル',lv:'応用',summary:'加湿瓶のつなぎ目が外れて酸素がもれている。流量計だけでなく、患者側まで確かめる。',
 speed:5,timeout:1500,patient:{label:'79歳 女性',weight:44,dx:'心不全',baseMap:84,baseHr:96,resp:{shunt:.12,grad:30,pif:30,rrBase:22,sv:.66}},monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>79歳女性、心不全。簡易酸素マスク 5 L/min で SpO₂ 95% 前後でした。</p><p>しばらくすると、SpO₂ が下がってきました。流量計のボールはちゃんと 5 L を指しています。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">SpO₂ 92〜96% を目標</div>`,
 steps:[['look','患者と回路を見て、もれに気づく'],['fix','加湿瓶のつなぎ目をつなぎ直す'],['keep','SpO₂ 92〜96% を3分保つ']],
 ev:[{c:c=>c.s.leak&&c.patient.spo2<90&&!c.s.n,f:c=>{c.s.n=1},msg:'看護師「SpO₂ 88% です。流量、上げますか？」'}],
 acts:[{l:'視診・聴診する',f:ctx=>{ctx.s.looked=true;ctx.log('呼吸：'+(ctx.s.leak?'マスクに酸素が流れてくる感じがない。流量計の下、加湿瓶のあたりからシューと音がする。':'')+O.breathTxt(ctx),'info');if(ctx.s.leak)ctx.s.found=1}},
   {l:'流量計から患者までたどる',f:ctx=>{ctx.log(ctx.s.leak?'加湿瓶のふたのつなぎ目がゆるみ、酸素がもれている':'流量計・加湿瓶・チューブ・マスクとも問題なし','info');if(ctx.s.leak)ctx.s.found=1}},
   {l:'加湿瓶をつなぎ直す',f:ctx=>{if(!ctx.s.leak){toast('つなぎ目はしっかりしています');return}ctx.s.leak=false;ctx.mark('fix');ctx.log('加湿瓶のふたを締め直した。マスクに酸素が流れる','ok')}},OA('call')],
 hint:`<p>流量計の数字は「出口から出ている量」。患者に届いているかは、<b>回路をたどって</b>確かめます。</p>`,
 build(ctx){const p=ctx.patient,st=O.newState({device:'sm',wall:5,humid:true});ctx.s.st=st;
   const on=owire(ctx,(k,v)=>{if((k==='wall'||k==='device')&&ctx.s.leak&&!ctx.s.found)ctx.deduct('blind',10,'原因を確かめずに設定を変えた')});
   const w=O.renderWall(st,{onChange:on}),f=O.renderFace(st,p,{onChange:on,only:['nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>{if(!ctx.s.l0&&ctx.t>=25){ctx.s.l0=1;ctx.s.leak=true}O.tickState(st,p,dt,ctx.s.leak?0:st.wall)},update:r=>{w.update(r);f.update(r)}}},
 check(ctx,dt){const p=ctx.patient;if(ctx.s.found)ctx.mark('look');if(O.hold(ctx,dt,'lo',p.spo2<85,120))ctx.deduct('lo',10,'SpO₂ 85% 未満が2分以上');
   if(ctx.marks.has('fix')&&p.spo2>=92&&p.spo2<=96.4){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('keep');ctx.finish(true,'もれを見つけて直し、設定はそのまま回復しました。')}}else ctx.s.k=0},
 debrief:`<ul><li>流量計が正しくても、<b>加湿瓶・チューブ・マスク</b>のどこかでもれれば届きません。</li><li>流量を上げる前に、患者から流量計まで（または逆に）たどる。</li><li>加湿瓶は交換や水の補充のあとにゆるみやすい。</li></ul>`}
);

R.SCN.push(
{id:'d12',title:'1,000 mL でいったんクランプ',tag:'胸水',lv:'応用',summary:'大量の胸水を一気に抜くと再膨張性肺水腫。指示の量で止める。',
 speed:1,timeout:1200,patient:R.PT({label:'78歳 男性',dx:'右大量胸水（心不全）',resp:{shunt:.2,grad:10,pif:30,rrBase:24,sv:.66}}),monitor:{trend:'spo2'},
 lead:`<p>78歳男性、心不全による右大量胸水。いま胸腔ドレーンを入れたところで、黄色い胸水がどんどん出ています。</p><p class="note">時間は実時間（×1）で進みます。</p>`,
 order:`<div class="rx">排液 1,000 mL でいったんクランプ（再膨張性肺水腫の予防）<br>その後は上級医の指示で開放</div>`,
 steps:[['watch','排液量を見守る'],['clamp','1,000 mL 前後でクランプする'],['call','上級医に報告する']],
 ev:[{c:c=>c.s.dr.coll-c.s.c0>700&&!c.s.n7,f:c=>{c.s.n7=1},msg:'看護師「もう 700 mL 出ました。どんどん出てます」'},{c:c=>c.s.rpe>.2&&!c.s.nr,f:c=>{c.s.nr=1},msg:'患者「ゴホッ、ゴホッ……胸が苦しい」'}],
 acts:[DA('look'),{l:'排液量を確かめる',f:ctx=>{ctx.log(`排液 ${Math.round(ctx.s.dr.coll-ctx.s.c0)} mL（黄色・漿液性）`,'info');ctx.mark('watch')}},
   {l:'上級医に報告する',f:ctx=>{const v=Math.round(ctx.s.dr.coll-ctx.s.c0);ctx.log(ctx.s.dr.clamp?`上級医「${v} mL でクランプしたのね。1〜2時間あけて、症状がなければ開放しよう」`:`上級医「いま ${v} mL？ 1,000 でいったん止めてね」`,'call');if(ctx.s.dr.clamp)ctx.mark('call')}}],
 hint:`<p>長くつぶれていた肺を一気にふくらませると、<b>再膨張性肺水腫</b>（咳・呼吸困難・低酸素）を起こします。指示の量で止めます。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:0,wall:{on:false,kpa:-2},sucConn:false,fluid:'serous'}),pl=R.newPleura({F:1900,F0:1900,baseShunt:.2,map0:84,hr0:96,rr0:22,fio2:.35});ctx.s.c0=0;ctx.s.rpe=0;
   const onChange=(k,v)=>{if(k==='clamp'&&v){const x=dr.coll-ctx.s.c0;ctx.log(`クランプ（排液 ${Math.round(x)} mL）`,'info');if(x<700)ctx.deduct('early',10,'指示より早くクランプした');else if(x<=1150)ctx.mark('clamp');else ctx.deduct('late',10,`クランプが遅れた（${Math.round(x)} mL）`)}if(k==='clamp'&&!v&&ctx.marks.has('clamp'))ctx.deduct('reopen',10,'指示なしでクランプを開けた')};
   ctx.onXray=(c,f,t,txt)=>ctx.log('X線：'+txt,'info');
   const b=R.baseBuild(ctx,dr,pl,{onChange,onEval:()=>R.doEval(ctx)});const tk=b.tick;
   b.tick=dt=>{tk(dt);const x=dr.coll-ctx.s.c0;if(x>1100&&!dr.clamp)ctx.s.rpe=Math.min(1,ctx.s.rpe+dt/120);pl.baseShunt=.2+.35*ctx.s.rpe};return b},
 check(ctx){const p=ctx.patient;if(ctx.s.dr.coll>200)ctx.mark('watch');if(ctx.s.rpe>.8){ctx.finish(false,'抜きすぎて再膨張性肺水腫になりました。');return}
   if(['clamp','call'].every(k=>ctx.marks.has(k)))ctx.finish(true,'指示の量でクランプし、安全に排液できました。')},
 debrief:`<ul><li>大量胸水は<b>1回 1,000〜1,500 mL まで</b>を目安にいったん止めます（施設の指示に従う）。</li><li>咳込み・胸の苦しさ・SpO₂ 低下が出たら、すぐクランプして報告。</li><li>クランプは「止める指示」があるときだけ。理由なく長くクランプしたままにしない。</li></ul>`},

{id:'d13',title:'術後の排液が急に増えた',tag:'血胸',lv:'応用',summary:'1時間ごとの量を記録し、増えたらすぐ外科へ。',
 speed:20,speeds:[10,20,60],timeout:7200,patient:R.PT({label:'64歳 男性',dx:'肺癌術後（左上葉切除）'}),monitor:{trend:'map'},
 lead:`<p>64歳男性、肺癌の術後。左胸腔ドレーンから淡血性の排液が少しずつ出ていました。</p><p class="note">時間は20倍速です。1時間ごとに排液量を記録します。</p>`,
 order:`<div class="rx">1時間ごとに排液量を記録<br>血性で 100 mL/h 以上が続く、または急に増えたら外科に連絡</div>`,
 steps:[['rec1','1時間目の排液量を記録する'],['rec2','次の1時間の排液量を記録する'],['notice','増えていることに気づく'],['report','外科に報告する']],
 acts:[DA('look'),{l:'排液量を記録する',f:ctx=>{const s=ctx.s,dr=s.dr,v=Math.round(dr.coll-(s.lastRec??s.c0));s.recs=(s.recs||[]);s.recs.push({t:ctx.t,v});s.lastRec=dr.coll;
     ctx.log(`排液記録：前回から ${v} mL（${mmss(ctx.t)}）・${s.bleedOn?'血性':'淡血性'}`,'info');if(s.recs.length>=1&&ctx.t>=3000)ctx.mark('rec1');if(s.recs.length>=2&&ctx.t>=3000&&s.bleedOn)ctx.mark('rec2');if(s.bleedOn&&v>=80)ctx.mark('notice')}},
   {l:'外科に報告する',f:ctx=>{const s=ctx.s;if(!s.bleedOn){ctx.log('外科医「了解。引き続き1時間ごとに見ておいて」','call');return}ctx.log('外科医「急に増えてるね。バイタルは？ 採血と輸血の準備、すぐ行く」','call');ctx.mark('report')}}],
 hint:`<p>1時間ごとの量を<b>比べる</b>のが記録の意味です。「いつもより多い」「色が濃い」に気づいたら連絡。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:10,wall:{on:true,kpa:-2},fluid:'blood',coll:180}),pl=R.newPleura({F:20,F0:200,bleed:25,map0:84,hr0:86,rr0:18,fio2:.25});ctx.s.c0=180;
   ctx.onXray=(c,f,t,txt)=>ctx.log('X線：'+txt,'info');
   const b=R.baseBuild(ctx,dr,pl,{onChange:()=>{},onEval:()=>R.doEval(ctx)});const tk=b.tick;
   b.tick=dt=>{if(!ctx.s.bleedOn&&ctx.t>=3900){ctx.s.bleedOn=ctx.t;pl.bleed=260}tk(dt)};return b},
 check(ctx){const p=ctx.patient;if(p.map<58){ctx.finish(false,'出血に気づくのが遅れ、ショックになりました。');return}
   if(ctx.marks.has('report'))ctx.finish(true,'記録から出血の増加に気づき、すぐ外科に伝えられました。')},
 debrief:`<ul><li>排液は<b>量・色・性状を1時間ごと</b>に。数字を前と比べて初めて意味があります。</li><li>術後の目安：血性で 100〜200 mL/h が続く、急に増える、凝血が多い → 外科へ。</li><li>同時に脈拍・血圧・Hb を見ます。</li></ul>`},

{id:'d14',title:'ドレーンが抜けかけている',tag:'トラブル',lv:'総合',summary:'固定がゆるみ、側孔が体外に。押し込まずに、ふさいで報告。',
 speed:2,timeout:1200,patient:R.PT({label:'35歳 男性',dx:'左気胸（ドレーン3日目）'}),monitor:{trend:'spo2'},
 lead:`<p>35歳男性、左気胸でドレーン3日目。エアリークはほとんどなくなっていました。</p><p>シャワー浴のあと、新しくエアリークが出ているようです。</p>`,
 order:`<div class="rx">胸腔ドレーン　−10 cmH₂O 持続吸引</div>`,
 steps:[['eval','新しいエアリークを確かめる'],['site','刺入部を観察して、抜けかけに気づく'],['cover','押し込まずにガーゼでふさぎ、固定する'],['call','上級医に報告する'],['xray','X線で位置と肺を確かめる']],
 ev:[{t:3,msg:'看護師「シャワーのあとから、水封室がボコボコしてるんです」'}],
 acts:[DA('look'),{l:'刺入部を観察する',f:ctx=>{ctx.log('刺入部：縫合糸がゆるみ、チューブが数 cm 抜けている。目盛りが前より短い。皮膚の近くに側孔が見え、空気を吸う音がする。周りの皮膚を押すとプチプチ（皮下気腫）','info');ctx.mark('site')}},
   {l:'チューブを押し込んで戻す',f:ctx=>{ctx.deduct('push',20,'抜けかけたドレーンを押し込んだ（不潔な部分を胸腔に入れる）');ctx.log('不潔になった部分を胸腔に戻してしまった','bad')}},
   {l:'ガーゼでふさいで固定する',f:ctx=>{if(!ctx.marks.has('site')){toast('先に刺入部を見ましょう');return}ctx.s.pl.leak=8;ctx.mark('cover');ctx.log('側孔の周りをワセリンガーゼでふさぎ、テープで固定した','ok')}},
   {l:'上級医に報告する',f:ctx=>{ctx.log(ctx.marks.has('site')?'上級医「抜けかけてるのね。押し込まないで。X線を撮って、入れ替えるか考えよう」':'上級医「エアリークが増えた？ 刺入部とつなぎ目を見て」','call');if(ctx.marks.has('site'))ctx.mark('call')}}],
 hint:`<p>新しいエアリークが出たら、<b>患者側から</b>たどる：刺入部 → チューブ → つなぎ目 → バッグ。抜けかけたドレーンは押し込みません。</p>`,
 build(ctx){const dr=R.newDrain({sucWater:10,wall:{on:true,kpa:-2}}),pl=R.newPleura({V:40,leak:120,map0:84,hr0:90,rr0:18,fio2:.21});
   ctx.onXray=(c,f,t,txt)=>{ctx.log('X線：'+txt+'。ドレーンの先端が浅くなり、側孔が胸壁にかかっている','info');if(ctx.marks.has('cover'))ctx.mark('xray')};
   return R.baseBuild(ctx,dr,pl,{onChange:()=>{},onEval:()=>R.doEval(ctx).then(r=>{if(!r)return;if(r.okL&&r.truthL!=='none')ctx.mark('eval')})})},
 check(ctx){if(['site','cover','call','xray'].every(k=>ctx.marks.has(k)))ctx.finish(true,'抜けかけに気づき、押し込まずに対応できました。')},
 debrief:`<ul><li>新しいエアリーク＋皮下気腫 → <b>刺入部での抜けかけ</b>（側孔の露出）を疑います。</li><li>抜けかけたドレーンは<b>押し込まない</b>。ふさいで固定し、X線、入れ替えを相談。</li><li>固定の糸・テープは毎日確認し、目盛り（皮膚の位置）を記録しておくと気づけます。</li></ul>`}
);
})();
