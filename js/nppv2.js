/* 医療機器道場 — NPPV：病気ごとのシナリオと講義（心不全・CPAP・肥満低換気・神経筋・抜管後・免疫不全・気胸・方針・離脱）
   患者モデルと画面は nppv.js。ここでは、病気ごとの経過（n.load＝息苦しさ、lung.shunt、map0 など）を tick で動かす。 */
(()=>{
'use strict';
const D=window.Dojo,NV=D.nppv;const {clamp,el}=D;const hold=D.oxygen.hold;
const {build,ACT,acts,okStart,vtOk,common,bandOk,slow,SPD,SCN,LECTURE,FREE}=NV;
const toward=(a,b,dt,T)=>a+(b-a)*(1-Math.exp(-dt/T));
const last=l=>l[l.length-1];
const pf=x=>Math.round(x.o2/x.f);
const ask=async(ctx,title,html,actions)=>{const w=ctx.sim.paused;ctx.sim.paused=true;const v=await D.modal({title,html,actions});ctx.sim.paused=w;return ctx.done?null:v};
/* 1回きりの処置 */
const once=(k,l,msg,f)=>({l,f:ctx=>{if(ctx.s[k]){ctx.log('もう行っています','info');return}ctx.s[k]=ctx.t||.1;ctx.log(msg);f&&f(ctx)}});
const SIT=once('sit','上体を起こす','ベッドの頭を上げ、上体を起こした');
/* 記録の共通処理：マスクを当てたとき、手で当てた時間 */
const link=(ctx,dt)=>{const n=ctx.s.n;if(n.linked()&&n.mask.how==='hand')ctx.s.handT=(ctx.s.handT||0)+dt};
const pull=ctx=>()=>ctx.deduct('pull',8,'苦しくて、患者がマスクを外した');
/* 血液ガス：始めて lo〜hi 秒なら達成 */
const gasAt=(ctx,lo,hi,id='abg')=>l=>{const x=last(l),o=x.onT;if(o>=lo&&o<=hi){ctx.mark(id);ctx.s.gas=x}else if(o>0&&o<lo)ctx.log(`始めてからまだ${Math.round(lo/60)}分たっていない。あとでもう一度`,'info')};
const N_=ctx=>ctx.s.n;

const ADD=[
/* ---------- 心不全 ---------- */
{id:'n5',title:'心原性肺水腫：CPAP で始める',tag:'CPAP',lv:'基本',summary:'血圧の高い急性心不全。CPAP をかけながら、薬と酸素も動かす。',cpapOk:true,spMax:98.5,
 speed:2,speeds:SPD,timeout:7200,monitor:{trend:'spo2',band:[92,96]},
 patient:{label:'80歳 女性',weight:50,dx:'心原性肺水腫',baseMap:130,baseHr:124,resp:{}},
 lead:`<p>80歳女性。夜中に急に息が苦しくなり、救急車で来ました。平らには寝ていられません。ピンク色の泡の痰が出ています。</p><p>血圧 182/104 mmHg、脈拍 124/分、呼吸数 34/分。リザーバー付きマスク 10 L/min で SpO₂ 86%。胸部X線で両側の肺うっ血、心電図に ST の変化はありません。</p>`,
 order:`<div class="rx">CPAP を開始　SpO₂ 92〜96%</div><p>血圧を見て硝酸薬。1時間以内に見直し</p>`,
 steps:[['sit','上体を起こす'],['talk','始める前に説明する'],['cpap','CPAP モードで始める',2],['up','圧を 8〜10 cmH₂O に上げる',2],['gtn','血圧を確かめて硝酸薬を始める',2],['o2','FiO₂ を 50% 以下に下げ、SpO₂ 92〜96%',2],['abg','1時間以内に血液ガスを見直す'],['goal','呼吸数 25 以下になる',2]],
 ev:[{t:3,msg:'患者「寝かさないで…！ おぼれそう…」'}],
 tips:['まず上体を起こす。寝かせると、肺のうっ血がひどくなる。','装置のモードを CPAP に変える。FiO₂ は 100% から始め、SpO₂ が上がってきたら下げる。','CPAP は 4〜5 から始め、慣れたら 8〜10 へ。肺胞が開き、心臓に戻る血液が減る。','NPPV と同時に薬も始める。収縮期血圧が高い肺水腫では、硝酸薬がよく効く。','SpO₂ が 96% を超えたら FiO₂ を下げる。30分ほどたったら血液ガスを測る。'],
 acts:[ACT.look,ACT.talk,SIT,{l:'硝酸薬を始める',f:ctx=>{const p=ctx.patient;if(ctx.s.gtn){ctx.log('すでに投与中','info');return}if(p.sbp<110){ctx.log(`収縮期血圧 ${p.sbp}。いまは始めない`,'info');return}ctx.s.gtn=ctx.t||.1;ctx.log(`血圧 ${p.sbp}/${p.dbp} を確かめ、硝酸薬を始めた`)}},once('fur','フロセミドを静注する','フロセミドを静注した'),ACT.jcs,ACT.call],
 build:ctx=>{ctx.s.e=1;const b=build(ctx,{lung:'acpe',lungX:{shunt:.38,reg:39,rrx:17,pm0:14},dis:1,co2:39,o2:.8,fio2:.8,o2name:'リザーバー付きマスク 10 L/min',set:{mode:'ST',ipap:10,epap:4,rr:12,fio2:40},mask:{size:'M',tens:2},need:'S'},{pull:pull(ctx),abg:gasAt(ctx,900,4500),
   tick:dt=>{const n=N_(ctx),s=ctx.s,P=n.linked()?n.set.epap:0,tg=clamp(1-(P>=4?.12:0)-clamp((P-4)/5,0,1)*.3-(s.gtn?.36:0)-(s.fur?.1:0)-(s.sit?.08:0),0,1);
     s.e=toward(s.e,tg,dt,tg<s.e?620:900);n.lung.shunt=.14+.24*s.e;n.load=(s.sit?0:.16)+.5*s.e;n.map0=toward(n.map0,130-(s.gtn?30:0)-Math.max(0,P-4)*.9-12*(1-s.e),dt,300)}});return b},
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;link(ctx,dt);
   if(s.sit)ctx.mark('sit');if(n.linked()&&!s.st){s.st=1;if(s.talked)ctx.mark('talk')}
   if(hold(ctx,dt,'cp',n.linked()&&n.set.mode==='CPAP',15))ctx.mark('cpap');
   if(hold(ctx,dt,'up',n.linked()&&n.set.mode==='CPAP'&&n.set.epap>=8&&n.set.epap<=10&&n.pr.leak<=45,60))ctx.mark('up');
   if(s.gtn)ctx.mark('gtn');if(ctx.t>1500&&!s.gtn)ctx.deduct('nogtn',10,'血圧が高いまま25分以上、硝酸薬を始めなかった');
   if(ctx.t>300&&!n.linked()&&!s.st)ctx.deduct('late',10,'強い低酸素のまま5分以上、CPAP を始めなかった');
   if(hold(ctx,dt,'o2',n.linked()&&n.set.fio2<=50&&p.spo2>=91.5&&p.spo2<=96.9,120))ctx.mark('o2');
   if(hold(ctx,dt,'g',n.linked()&&n.onT>600&&p.rr<=25&&p.spo2>=91.5,60)){ctx.mark('goal');if(ctx.marks.has('abg')&&ctx.marks.has('o2'))ctx.finish(true,`呼吸数 ${Math.round(p.rr)}、血圧 ${p.sbp}/${p.dbp}。「楽になった」と話しています。`)}},
 debrief:`<ul><li>心原性肺水腫には<b>まず CPAP</b>。肺胞を開いて酸素化を助け、心臓に戻る血液と心臓の負担を減らします。準備も簡単です。</li><li>圧だけでは治りません。血圧が高ければ硝酸薬、体液が多ければ利尿薬を並行します。</li><li>良くなると SpO₂ はすぐ上がります。FiO₂ の下げ忘れに注意。</li><li>1時間たっても酸素化が良くならなければ挿管を考えます。CO₂ がたまる、息苦しさが残るときは S/T に替えます。</li></ul>`},

{id:'n6',title:'心不全：CPAP で CO₂ が下がらない',tag:'モード変更',lv:'応用',summary:'SpO₂ は 95%。でも呼吸が浅く、眠そうになってきた。',cpapOk:true,spMax:98.5,hideSteps:true,
 speed:2,speeds:SPD,timeout:7200,monitor:{trend:'spo2',band:[92,96]},
 patient:{label:'77歳 男性',weight:58,dx:'急性心不全',baseMap:104,baseHr:116,resp:{}},
 lead:`<p>77歳男性、急性心不全。40分前から CPAP 8 cmH₂O、FiO₂ 50% で治療中です。硝酸薬と利尿薬は始まっています。</p><p>SpO₂ は 95% ありますが、息は浅く速いままです。家族が「眠そうにしている」と気にしています。</p>`,
 order:`<div class="rx">CPAP 継続　SpO₂ 92〜96%</div>`,
 steps:[['look','患者の呼吸を見る'],['abg','血液ガスで CO₂ を確かめる',2],['st','S/T に替える',2],['ps','EPAP を保ち、IPAP を上げて1回換気量 400 mL 以上に',2],['call','上級医に伝え、挿管も考えておく'],['abg2','替えて30分〜1時間で血液ガスを再検する',2],['goal','pH 7.32 以上に戻る',2]],
 ev:[{t:4,msg:'看護師「SpO₂ は 95% なので、このままで大丈夫ですよね？」'}],
 tips:['SpO₂ だけでは換気はわからない。呼吸の深さと意識を見て、血液ガスを測る。','CO₂ がたまっているのに CPAP を強めても、換気は助けられない。モードを S/T に替える。','S/T に替えただけでは圧の差がない。EPAP 6〜8 はそのままにして、IPAP を 14〜18 へ上げる。','替えてから30分以上たったら、血液ガスを測り直す。'],
 acts:acts(['look','jcs','talk','call','suc','cxr']),cxr:'胸部X線：両側の肺うっ血。前回より少し改善。気胸はない',
 build:ctx=>build(ctx,{lung:'acpe',lungX:{C:36,R:9,pm0:8.6,shunt:.215,vdx:.22,hco3:26.5},dis:.85,co2:63,on:true,o2:.6,o2name:'リザーバー付きマスク 10 L/min',set:{mode:'CPAP',ipap:8,epap:8,rr:12,fio2:50},mask:{size:'M',tens:3,how:'strap'}},{pull:pull(ctx),
   on:(k,v)=>{if(k==='set'&&v==='mode'&&N_(ctx).set.mode!=='CPAP'&&!ctx.s.sw){ctx.s.sw=N_(ctx).onT+.1;if(!(ctx.s.abgs||[]).length)ctx.log('血液ガスはまだ測っていない','info')}},
   abg:l=>{const x=last(l);if(!ctx.s.sw){ctx.mark('abg');ctx.log('SpO₂ は保てているが、CO₂ がたまっている','info')}else if(x.onT-ctx.s.sw>=1500)ctx.mark('abg2');else ctx.log('替えてからまだ間もない。30分たってからもう一度','info')},
   tick:dt=>{const n=N_(ctx);n.lung.shunt=Math.max(.17,n.lung.shunt-dt*.00002);n.load=toward(n.load||.3,n.set.mode==='CPAP'?.42:.1,dt,300)}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;if(s.looked)ctx.mark('look');if(s.called)ctx.mark('call');
   if(hold(ctx,dt,'st',n.linked()&&n.set.mode==='ST',15))ctx.mark('st');
   if(hold(ctx,dt,'vt',n.linked()&&n.set.mode!=='CPAP'&&n.set.epap>=5&&n.pr.vt>=400&&n.pr.leak<=45,90))ctx.mark('ps');
   if(hold(ctx,dt,'lo',n.linked()&&n.set.epap<5,300))ctx.deduct('peep',8,'EPAP を下げすぎた（心不全では肺胞を開いておく圧も要る）');
   if(hold(ctx,dt,'slowsw',n.set.mode==='CPAP',1800))ctx.deduct('slowsw',15,'CO₂ がたまったまま30分以上 CPAP を続けた');
   if(p.co2>=95){ctx.finish(false,'CO₂ がたまって意識がなくなり、緊急で挿管になりました。');return}
   if(hold(ctx,dt,'g',s.sw&&n.onT-s.sw>1200&&p.ph>=7.32,60)){ctx.mark('goal');if(ctx.marks.has('abg2'))ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。目が覚めて、しっかり話せます。`)}},
 debrief:`<ul><li><b>SpO₂ が良くても、換気が足りているとは限りません</b>。呼吸の深さ、意識、血液ガスを見ます。</li><li>CPAP は換気を助けません。CO₂ がたまる、疲れてきたときは <b>S/T</b> へ。</li><li>S/T に替えたら、EPAP は保ったまま IPAP を上げて差をつくります。</li></ul>`},

{id:'n7',title:'心不全：血圧が下がってきた',tag:'撤退',lv:'上級',summary:'NPPV 中に冷や汗と血圧低下。続けてよいか。',spMax:98.5,hideSteps:true,
 speed:1,speeds:[1,2,5],timeout:1500,monitor:{trend:'map',band:[92,96]},
 patient:{label:'72歳 男性',weight:62,dx:'急性心不全・胸痛',baseMap:72,baseHr:118,resp:{}},cxr:'胸部X線：両側の肺うっ血、心拡大。気胸はない',
 lead:`<p>72歳男性。朝から胸が重く、息苦しくなって来院しました。20分前に別の医師が NPPV（S/T、IPAP 16・EPAP 10、FiO₂ 60%）を始めています。</p><p>いま<b>手足が冷たく、冷や汗</b>をかいています。血圧は来院時 118/70 でしたが、下がってきました。</p>`,
 order:`<div class="rx">NPPV 継続　SpO₂ 92〜96%</div>`,
 steps:[['look','手足と呼吸を見る'],['call','応援を呼び、挿管の準備を頼む',2],['low','EPAP を 6 以下に下げる',2],['ecg','12誘導心電図をとる',2],['ne','昇圧薬を始める',2],['dec','NPPV をやめ、挿管に切り替える',2]],
 ev:[{t:3,msg:'看護師「汗がすごいです。血圧、測り直しますね」'},{t:75,msg:'看護師「呼びかけへの返事が遅くなってきました」'}],
 tips:['まず手足の冷たさ、尿、意識、血圧を見る。','陽圧は心臓に戻る血液を減らす。血圧が下がっているときは、EPAP を下げる。','胸の重さとショック。原因を探すために12誘導心電図をとる。','ショックは NPPV の禁忌にあたる。昇圧薬を始め、人と道具をそろえて挿管に切り替える。'],
 acts:[{l:'手足と呼吸を見る',f:ctx=>{ctx.s.looked=1;const p=ctx.patient;ctx.log(`手足は冷たく、まだらに変色している。血圧 ${p.sbp}/${p.dbp}。両側に coarse crackles`,'info')}},ACT.jcs,ACT.call,once('ecg','12誘導心電図をとる','12誘導心電図：V1〜V5 で ST 上昇。循環器内科に連絡した',ctx=>ctx.mark('ecg')),
   once('ne','ノルアドレナリンを始める','ノルアドレナリンの持続投与を始めた'),{l:'輸液を 1,000 mL 急速に入れる',f:ctx=>{ctx.deduct('vol',10,'肺水腫があるのに大量に輸液した');N_(ctx).lung.shunt=Math.min(.6,N_(ctx).lung.shunt+.08);ctx.log('輸液を急速に入れた。泡の痰が増えた','info')}},ACT.cxr,ACT.dec],
 build:ctx=>{ctx.s.drop=0;ctx.s.lv=0;return build(ctx,{lung:'acpe',lungX:{shunt:.36,reg:41},dis:.8,co2:40,on:true,o2:.7,bvm:true,o2name:'リザーバー付きマスク 10 L/min',set:{ipap:16,epap:10,rr:14,fio2:60},mask:{size:'M',tens:3,how:'strap'}},{pull:()=>{},
   tick:dt=>{const n=N_(ctx),s=ctx.s;s.drop+=dt/60*(s.ne?.5:3.2);s.lv=toward(s.lv,s.ne?9:0,dt,90);n.map0=Math.max(34,84-s.drop+s.lv-(n.linked()?Math.max(0,n.peak()*.35+n.set.epap*.65-4)*1.5:0));n.load=.35;n.cs=Math.max(n.cs,n.map0<58?90:n.map0<66?80:42)}})},
 decide(ctx,v){const s=ctx.s;if(v==='go'){ctx.deduct('go',20,'ショックなのに NPPV を続けると決めた');ctx.log('上級医「この血圧で NPPV は続けられない。気道を確保しよう」','call');return}
   if(!s.called){ctx.log('まだ誰も呼んでいない。人と道具がそろっていない','info');return}ctx.mark('dec');s.dec=ctx.t;ctx.log('上級医「挿管しよう。血圧を支えながらいくよ」','call')},
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;if(s.looked)ctx.mark('look');if(s.called)ctx.mark('call');if(s.ne)ctx.mark('ne');
   if(hold(ctx,dt,'low',!n.linked()||n.set.epap<=6,10))ctx.mark('low');
   if(p.sbp<90&&n.linked()&&n.set.epap>=12)ctx.deduct('hiep',10,'血圧が下がっているのに EPAP を上げた');
   if(hold(ctx,dt,'arr',p.map<46,60)){ctx.finish(false,'血圧が保てず、心停止になりました。');return}
   if(s.dec&&ctx.t-s.dec>45)ctx.finish(true,'血圧を支えながら挿管し、カテーテル室へ向かいました。')},
 debrief:`<ul><li><b>ショックは NPPV の禁忌</b>です。心室頻拍・心室細動、意識消失も同じです。</li><li>陽圧は心臓に戻る血液を減らします。血圧が下がったら EPAP を下げ、昇圧薬を用意します。</li><li>胸の症状があるショックは、心筋梗塞を疑って心電図。治療できる原因を同時に探します。</li></ul>`},

/* ---------- 換気の病気 ---------- */
{id:'n8',title:'肥満低換気：高い圧が要る',tag:'設定',lv:'応用',summary:'体重 128 kg。ふつうの設定では胸が上がらず、いびきと無呼吸が出る。',
 speed:2,speeds:SPD,timeout:9000,monitor:{trend:'spo2',band:[88,92]},
 patient:{label:'58歳 男性',weight:66,height:170,dx:'肥満低換気症候群',baseMap:104,baseHr:104,resp:{}},cxr:'胸部X線：肺野は狭く、心拡大とうっ血がある',
 lead:`<p>58歳男性。身長 170 cm、体重 128 kg（理想体重 66 kg）。数日前から眠くてたまらず、足もむくんで受診しました。</p><p>鼻カニュラ 2 L/min で SpO₂ 86%。血液ガスは pH 7.26、PaCO₂ 84、HCO₃⁻ 37。話しかけると起きますが、すぐいびきをかいて<b>息が止まります</b>。</p>`,
 order:`<div class="rx">NPPV 開始　SpO₂ 88〜92%</div><p>設定は反応を見て調整。血液ガスを30分〜1時間で再検</p>`,
 steps:[['sit','上体を起こす'],['size','マスクのサイズを測って合わせる'],['start','S/T・バックアップ回数ありで始める'],['ep','EPAP を上げ、無呼吸といびきをなくす',2],['ip','IPAP を上げ、1回換気量 400 mL 以上に',2],['o2','SpO₂ を 88〜92% に合わせる'],['fur','むくみに利尿薬を相談する'],['abg','30分〜1時間で血液ガスを再検する',2],['goal','PaCO₂ が 10 以上下がる',2]],
 ev:[{t:5,msg:'患者「ぐぅ……（しばらく息が止まる）……っはぁ」'},{c:c=>c.s.n.linked()&&c.s.n.set.epap<8&&c.s.n.onT>150,msg:'看護師「マスクは合っているのに、いびきと無呼吸が続いています」'}],
 tips:['寝かせると、お腹に押されて肺がふくらまない。まず上体を起こす。','いびきと無呼吸は、のどがつぶれているしるし。EPAP を 8〜10 まで上げてのどを開く。','EPAP を上げたぶん、IPAP も上げないと差が縮む。胸とお腹が重いので、IPAP は 22〜28 くらい必要になる。一度に上げず、2〜4 ずつ。','目標の1回換気量は、実際の体重ではなく理想体重で決める。装置の「換気量計算」で確かめられる。'],
 acts:[ACT.look,ACT.jcs,ACT.talk,SIT,once('fur','利尿薬を相談する','上級医と相談し、利尿薬を始めた'),ACT.call,ACT.cxr],
 build:ctx=>build(ctx,{lung:'copd',lungX:{C:21,R:9,fl:0,pm0:21,pf:8.5,slow:2.4,vdA:120,vdx:.18,vco2:.25,shunt:.19,grad:40,hco3:37,obs:9,obk:4.5},co2:84,o2:.28,o2name:'鼻カニュラ 2 L/min',need:'L',set:{ipap:10,epap:4,rr:12,fio2:40},mask:{size:'M',tens:2}},{pull:pull(ctx),abg:gasAt(ctx,1500,6000),
   tick:dt=>{const n=N_(ctx),s=ctx.s,open=n.linked()&&n.set.epap>=8;n.lung.C=toward(n.lung.C,(s.sit?22:19)+(open?2:0),dt,120);n.anx=-.22;n.snd=open?'いびきは消え、息の入りは弱め':'大きないびき。ときどき息が止まる';n.load=0}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;link(ctx,dt);if(s.sit)ctx.mark('sit');if(s.fur)ctx.mark('fur');if(n.mask.size===n.need)ctx.mark('size');
   if(hold(ctx,dt,'st',n.linked()&&n.set.mode!=='CPAP'&&n.set.rr>=10,20))ctx.mark('start');if(hold(ctx,dt,'ep',n.linked()&&n.set.epap>=8&&n.set.epap<=12,30))ctx.mark('ep');
   if(hold(ctx,dt,'vt',vtOk(n,400)&&n.set.epap>=8&&n.set.mode!=='CPAP',120))ctx.mark('ip');if(ctx.marks.has('start')&&bandOk(ctx,dt))ctx.mark('o2');
   if(hold(ctx,dt,'lowp',n.linked()&&n.pr.vt<300,1500))ctx.deduct('lowp',10,'1回換気量が足りない設定のまま25分以上たった');
   if(hold(ctx,dt,'g',n.linked()&&n.onT>1500&&p.co2<=74,60)){ctx.mark('goal');if(ctx.marks.has('abg'))ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。いびきも無呼吸も消えました。`)}},
 debrief:`<ul><li>肥満低換気では、のどを開く <b>EPAP</b> と、重い胸を持ち上げる <b>IPAP</b> の両方が高めに要ります。BTS/ICS のガイドラインには、IPAP 30・EPAP 8 を超える圧が要ることもあると書かれています。</li><li>1回換気量は<b>理想体重</b>で考えます。</li><li>体液がたまっていることが多く、見落とされがちです。利尿薬も考えます。</li><li>うまくいかないことも多いので、目の届く場所で治療します。</li></ul>`},

{id:'n9',title:'筋ジストロフィー：吸い始めを拾えない',tag:'設定',lv:'応用',summary:'息を吸う力が弱く、装置が送ってこない。痰も出せない。',hideSteps:true,
 speed:2,speeds:SPD,timeout:7200,monitor:{trend:'spo2',band:[90,96]},
 patient:{label:'28歳 男性',weight:42,height:160,dx:'筋ジストロフィー・気道感染',baseMap:82,baseHr:118,resp:{}},cxr:'胸部X線：両側の下肺がしぼんでいる。気胸はない',
 lead:`<p>28歳男性、筋ジストロフィー。体重 42 kg。3日前からかぜをひき、痰がからんで眠れていません。</p><p>1時間前から NPPV（S/T、IPAP 10・EPAP 4・<b>回数 8</b>・吸気時間 0.7 秒、FiO₂ 40%）。血液ガスは pH 7.27、PaCO₂ 70。マスクの漏れはありません。飲み込みは保たれています。</p>`,
 order:`<div class="rx">NPPV 継続　SpO₂ 90% 以上</div>`,
 steps:[['look','胸の動きと装置の動きを見比べる',2],['rate','回数を 18〜26 に上げる（S/T か T）',2],['ti','吸気時間を 1.0〜1.4 秒に延ばす'],['vt','IPAP を上げ、1回換気量 300 mL 以上に',2],['cough','咳を助けて痰を出す',2],['abg','直して30分〜1時間で血液ガスを再検する',2],['goal','pH 7.35 以上になる',2]],
 ev:[{t:3,msg:'看護師「SpO₂ が下がり気味です。酸素を上げましょうか？」'},{t:30,msg:'患者（小さな声で）「吸っても…来ない…」'}],
 tips:['「視診・聴診する」。お腹に力が入っても装置が送っていないか、波形の S と T の印も見る。','息を吸う力が弱く、装置が吸い始めに気づけない。回数を 20 前後に上げ、装置から送る（S/T のまま、または T モード）。','胸が硬くふくらみにくいので、吸気時間を 1.0〜1.4 秒に延ばし、IPAP を 14〜18 へ。','低酸素の原因は、換気不足と痰。酸素を増やす前に、咳を助けて痰を出す。'],
 acts:[ACT.look,ACT.jcs,ACT.talk,{l:'咳を助けて痰を出す',f:ctx=>{const n=N_(ctx),s=ctx.s;if(s.cT&&ctx.t-s.cT<120){ctx.log('疲れている。少し休んでから','info');return}s.cT=ctx.t||.1;s.cN=(s.cN||0)+1;n.sec=Math.max(.05,n.sec-.3);ctx.log(s.cN===1?'マスクをいったん外し、機械による咳の介助で痰を出した。粘い痰がたくさん出た':'もう一度、咳を助けた。痰が出た')}},ACT.call,ACT.cxr],
 build:ctx=>build(ctx,{lung:'copd',lungX:{C:33,R:8,fl:0,pm0:7,pf:1.05,vdA:85,vdx:.26,vco2:.155,shunt:.2,grad:32,hco3:31},co2:70,sec:.6,on:true,o2:.3,o2name:'鼻カニュラ 2 L/min',set:{ipap:10,epap:4,rr:8,ti:.7,fio2:40},mask:{size:'M',tens:3,how:'strap'}},{pull:pull(ctx),
   abg:l=>{const x=last(l);if(ctx.s.fix&&x.onT-ctx.s.fix>=1500)ctx.mark('abg');else ctx.log(ctx.s.fix?'直してからまだ30分たっていない':'PaCO₂ は高いまま。設定を見直そう','info')},
   tick:dt=>{const n=N_(ctx);n.sec=Math.min(.75,n.sec+dt*.00004);n.snd='両側の下で息の音が弱い'}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;if(s.looked)ctx.mark('look');
   const r=n.set.mode!=='CPAP'&&n.set.rr>=18&&n.set.rr<=26;if(hold(ctx,dt,'r',n.linked()&&r,20)){ctx.mark('rate');if(!s.fix)s.fix=n.onT}
   if(hold(ctx,dt,'ti',n.linked()&&n.set.ti>=1&&n.set.ti<=1.4,20))ctx.mark('ti');if(hold(ctx,dt,'vt',vtOk(n,300)&&r,90))ctx.mark('vt');if((s.cN||0)>=2||s.cN&&n.sec<.35)ctx.mark('cough');
   if(n.set.fio2>=60)ctx.deduct('o2only',10,'換気を直さずに酸素だけ増やした（CO₂ はさらにたまる）');
   if(hold(ctx,dt,'g',s.fix&&n.onT-s.fix>1200&&p.ph>=7.35,60)){ctx.mark('goal');if(ctx.marks.has('abg'))ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。「やっと眠れそう」と話しています。`)}},
 debrief:`<ul><li>神経筋の病気では、吸う力が弱くて<b>装置が吸い始めを拾えない</b>ことがあります。回数を上げて装置から送ります（S/T の回数を上げる、または T モード）。</li><li>肺そのものは悪くないので、神経筋の病気では圧の差は小さめで足りることが多く、側弯などで胸が硬い人では高めが要ります。</li><li>低酸素の多くは換気不足と痰のせいです。<b>咳を助けて痰を出す</b>ことが治療になります。</li><li>飲み込めない、痰が出せないときは NPPV がうまくいきにくく、早めに相談します。</li></ul>`},

/* ---------- 低酸素・抜管後 ---------- */
{id:'n10',title:'抜管したあと：悪くなる前に使う',tag:'抜管後',lv:'基本',summary:'COPD で8日間の人工呼吸。抜管直後は楽そうだが、NPPV はいつ始める？',
 speed:2,speeds:SPD,timeout:10800,monitor:{trend:'spo2',band:[88,92]},
 patient:{label:'74歳 男性',weight:55,dx:'COPD・抜管直後',baseMap:92,baseHr:98,resp:{}},cxr:'胸部X線：肺は膨らみすぎ。新しい影や気胸はない',
 lead:`<p>74歳男性、COPD。肺炎で8日間、人工呼吸を受けていました。自発呼吸の試験に合格し、<b>たったいま抜管しました</b>。</p><p>鼻カニュラ 2 L/min で SpO₂ 90%、呼吸数 22/分。「楽になった」と話しています。抜管前の血液ガスは pH 7.38、PaCO₂ 54 でした。</p>`,
 order:`<div class="rx">抜管後の管理　SpO₂ 88〜92%</div><p>再挿管のリスク：COPD、CO₂ 貯留、高齢</p>`,
 steps:[['look','のどの音と呼吸を確かめる'],['start','抜管後10分以内に NPPV を始める',2],['talk','必要な理由を説明する'],['cough','咳をしてもらい、痰を出す'],['vt','漏れ 40 以下、1回換気量 330 mL 以上に',2],['o2','SpO₂ を 88〜92% に合わせる'],['abg','30分〜1時間後に血液ガスをみる',2],['keep','2時間、悪くならずに続けられる',2]],
 ev:[{t:3,msg:'患者「ああ、楽だ…。もうマスクみたいなのは要らないよ」'}],
 tips:['楽そうに見えても、COPD で CO₂ がたまりやすい人は、抜管後に悪くなりやすい。悪くなる前に始める。','「声をかけて説明する」。なぜマスクが要るのかを伝える。','抜管後は痰がたまりやすい。咳を促してからマスクを当てる。','IPAP 10〜14、EPAP 4〜5 で1回換気量をみる。速さを ×30 にして、2時間続ける。'],
 acts:[{l:'のどの音と呼吸を確かめる',f:ctx=>{ctx.s.looked=1;ctx.log('stridor はない。声は出る。'+(N_(ctx).sec>.3?'のどの奥で痰がゴロゴロいっている':'息の音は両側で聞こえる'),'info')}},ACT.talk,{l:'咳を促し、痰を出す',f:ctx=>{const n=N_(ctx);if(n.linked()){ctx.log('マスクを外してから','info');return}n.sec=Math.max(.05,n.sec-.3);ctx.s.cough=1;ctx.log('深呼吸のあとに咳をしてもらった。痰が出た')}},ACT.jcs,ACT.meds,ACT.call,ACT.cxr],
 build:ctx=>build(ctx,{lung:'copd',lungX:{hco3:32,vdx:.2,vco2:.185,pm0:22},dis:.35,co2:54,sec:.4,o2:.275,o2name:'鼻カニュラ 2 L/min',set:{ipap:8,epap:4,rr:12,fio2:35},mask:{size:'M',tens:2},need:'S'},{pull:pull(ctx),abg:gasAt(ctx,1500,7200),
   tick:dt=>{const n=N_(ctx),s=ctx.s;if(!n.linked())s.off=(s.off||0)+dt;s.tired=toward(s.tired||0,n.linked()?0:clamp(((s.off||0)-1500)/2400,0,1),dt,300);n.lung.pm0=22-12*s.tired;n.load=-.2+.55*s.tired;n.lung.vdx=.2+.2*s.tired;n.sec=Math.min(.7,n.sec+dt*(n.linked()?.000005:.00005))}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;link(ctx,dt);if(s.looked)ctx.mark('look');if(s.talked)ctx.mark('talk');if(s.cough)ctx.mark('cough');
   if(hold(ctx,dt,'st',n.linked()&&n.set.mode!=='CPAP',15)&&!s.st){s.st=ctx.t;if(ctx.t<=660)ctx.mark('start')}
   if(ctx.t>1800&&!s.st)ctx.deduct('late',15,'抜管後30分たっても NPPV を始めなかった');
   if(!s.w1&&(s.tired||0)>.5){s.w1=1;slow(ctx);ctx.call('看護師「呼吸が速くなって、肩で息をしています」')}
   if((s.tired||0)>.9&&p.co2>76){ctx.finish(false,'呼吸不全になり、再挿管になりました。悪くなってからの NPPV では、再挿管を防ぎにくいとされています。');return}
   if(hold(ctx,dt,'vt',vtOk(n)&&n.set.mode!=='CPAP',120))ctx.mark('vt');if(s.st&&bandOk(ctx,dt))ctx.mark('o2');
   if(n.onT>=7200&&p.rr<=26){ctx.mark('keep');ctx.finish(true,`PaCO₂ ${Math.round(p.co2)}、pH ${p.ph.toFixed(2)}。夜も続ける予定にしました。`)}},
 debrief:`<ul><li>COPD や心不全、高齢など再挿管のリスクが高い人では、抜管<b>直後から予防として</b> NPPV を使います（ERS/ATS 2017：条件付き推奨）。</li><li>リスクの低い人に、全員へ使う必要はありません。</li><li>抜管後に<b>呼吸不全になってしまってから</b>の NPPV は、勧められていません。再挿管が遅れて悪い結果になりえます。COPD では、慣れた施設で試すことがあります。</li></ul>`},

{id:'n11',title:'免疫が落ちた人の肺炎：1時間で見極める',tag:'低酸素',lv:'上級',summary:'抗がん剤治療中の両側の肺炎。良くなるか、ならないか。結果は毎回変わる。',spMax:97.5,hideSteps:true,
 speed:5,speeds:SPD,timeout:7200,monitor:{trend:'spo2',band:[92,96]},
 patient:{label:'61歳 女性',weight:52,dx:'悪性リンパ腫・両側肺炎',baseMap:84,baseHr:114,resp:{}},cxr:'胸部X線：両側にすりガラス影。気胸はない',
 lead:`<p>61歳女性。悪性リンパ腫で抗がん剤治療中。5日前から乾いた咳と発熱があり、今日から息切れが強くなりました。CT で両側にすりガラス影があります。治療薬は始まっています。</p><p>ベンチュリマスク 50% で SpO₂ 88%、呼吸数 34/分。意識は清明で、痰は少なく、血圧は安定しています。必要なら挿管を希望しています。</p>`,
 order:`<div class="rx">ICU で NPPV を試す　SpO₂ 92〜96%</div><p>1時間で見直し、続けるか決める</p>`,
 steps:[['talk','始める前に説明する'],['start','低めの圧から始める'],['ep','EPAP を 8〜10 まで段階的に上げる',2],['o2','SpO₂ 92% 以上を保ち、FiO₂ 65% 以下をめざす'],['call','挿管の準備をしておく',2],['abg','1時間前後で血液ガスと P/F 比をみる',2],['dec','数字をもとに、続けるか挿管かを決める',3]],
 ev:[{t:3,msg:'患者「息が…足りない…」'}],
 tips:['説明してから、IPAP 8〜10・EPAP 4〜5 の低い圧で始める。FiO₂ は高めから。','酸素化が悪いので、EPAP を 2〜3 ずつ、10 くらいまで上げる。IPAP も一緒に上げて差を保つ。','始めると同時に、挿管できる人と道具をそろえておく。','45分〜75分で血液ガス。P/F 比（PaO₂ ÷ FiO₂）、呼吸数、息苦しさを、始める前と比べて決める。'],
 acts:acts(['look','jcs','talk','call','cxr','dec']),
 build:ctx=>{const s=ctx.s;s.good=Math.random()<.5;const b=build(ctx,{lung:'acpe',lungX:{C:36,R:7,shunt:.32,vdx:.26,pm0:15,vco2:.22,hco3:23,grad:60,reg:35,rrx:17},dis:1,co2:33,o2:.5,fio2:.5,o2name:'ベンチュリマスク 50%',set:{ipap:8,epap:4,rr:12,fio2:60},mask:{size:'L',tens:2},need:'M'},{pull:pull(ctx),
   on:(k,v,e)=>{if(k==='set'&&v==='epap'&&e.v-e.old>4)ctx.log('患者「うっ、急に強い…」','call')},
   abg:l=>{const x=last(l);ctx.log(`P/F 比 ${pf(x)}（始める前 ${ctx.s.pf0}）、呼吸数 ${Math.round(ctx.patient.rr)}`,'info');if(x.onT>=2400&&x.onT<=5400){ctx.mark('abg');ctx.s.gas=x}else if(x.onT>0&&x.onT<2400)ctx.log('判断にはまだ早い。1時間前後でもう一度','info')},
   tick:dt=>{const n=N_(ctx),s=ctx.s;n.snd='両側の下で fine crackles';const t=n.onT;if(s.good){n.lung.shunt=toward(n.lung.shunt,n.linked()?.12:.33,dt,1300);n.load=toward(n.load??.6,n.linked()?.1:.6,dt,1100)}
     else{n.lung.shunt=toward(n.lung.shunt,t>900?.56:.36,dt,1400);n.load=toward(n.load??.6,.95,dt,900)}}});const p=ctx.patient;s.pf0=Math.round(p.pao2/p.fio2);return b},
 decide(ctx,v){const s=ctx.s,p=ctx.patient;if(!s.gas){ctx.log('上級医「1時間の血液ガスを見てから決めよう」','call');return}
   if(v==='go'&&s.good){ctx.mark('dec');ctx.finish(true,`P/F 比 ${pf(s.gas)}、呼吸数 ${Math.round(p.rr)}。良くなっているので NPPV を続けました。`)}
   else if(v==='tube'&&!s.good){ctx.mark('dec');if(!s.called)ctx.deduct('noprep',10,'挿管の準備ができていなかった');ctx.finish(true,`P/F 比 ${pf(s.gas)}、呼吸数 ${Math.round(p.rr)}。良くならないと見切り、落ち着いて挿管しました。`)}
   else if(v==='go'){ctx.deduct('stay',25,'1時間たっても良くならないのに、NPPV を続けた');ctx.finish(false,'NPPV を続けるうちに低酸素が進み、緊急で挿管になりました。')}
   else{ctx.deduct('early',15,'良くなっているのに挿管を選んだ');ctx.finish(false,'数字は良くなっていました。続けながら見直す選択がありました。')}},
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;link(ctx,dt);if(n.linked()&&!s.st){s.st=1;if(s.talked)ctx.mark('talk');if(n.peak()<=12&&n.set.epap<=6)ctx.mark('start')}
   if(hold(ctx,dt,'ep',n.linked()&&n.set.epap>=8&&n.set.epap<=10&&n.pr.leak<=45,60))ctx.mark('ep');if(s.called)ctx.mark('call');
   if(hold(ctx,dt,'o2',n.linked()&&p.spo2>=91.5&&n.set.fio2<=(s.good?65:100),180))ctx.mark('o2');
   if(n.onT>6000&&!ctx.done){ctx.finish(false,'決めないまま時間がたち、疲れきってしまいました。')}},
 debrief:`<ul><li>免疫が落ちた人の両側の肺炎では、挿管を避けるために NPPV を<b>早めに試します</b>（日本呼吸器学会、ERS/ATS）。</li><li>ただし、ICU では半分ほどが挿管になります。うまくいかないときに<b>早く気づく</b>ことが大切です。</li><li>1時間で P/F 比、呼吸数、息苦しさが良くならなければ、挿管に切り替えます。</li><li>もう一度やると、反対の経過になることがあります。</li></ul>`},

/* ---------- トラブルと方針 ---------- */
{id:'n12',title:'NPPV 中に急に胸を痛がった',tag:'急変',lv:'応用',summary:'落ち着いていた患者が、突然苦しみ出した。',hideSteps:true,offOk:true,
 speed:1,speeds:[1,2,5],timeout:1800,monitor:{trend:'spo2',band:[88,92]},
 patient:{label:'69歳 男性',weight:56,dx:'COPD（ブラあり）',baseMap:92,baseHr:92,resp:{}},cxr:'胸部X線：右の肺がしぼみ、縦隔が左へ寄っている',
 lead:`<p>69歳男性、COPD 増悪。以前の CT で大きなブラを指摘されています。NPPV（S/T、IPAP 18・EPAP 5、FiO₂ 25%）を始めて3時間、呼吸は落ち着いていました。</p>`,
 order:`<div class="rx">NPPV 継続　SpO₂ 88〜92%</div>`,
 steps:[['look','左右の呼吸音を聴く',2],['off','圧を下げるか、マスクを外す',2],['call','応援を呼ぶ'],['cxr','胸部X線を頼む'],['drain','胸腔ドレーンを依頼する',3],['re','ドレーンが入ってから、低めの圧で再開する',2]],
 ev:[{t:40,f:c=>{c.s.ptx=.18;c.s.n.startle=.2},msg:'患者「うっ…！ 右の胸が…痛い…！」'},{t:70,msg:'看護師「SpO₂ が下がっています。IPAP を上げますか？」'}],
 tips:['急な胸の痛みと低酸素。まず左右の呼吸音を聴き比べる。','陽圧を続けると、漏れた空気がどんどん増える。圧を下げるか、マスクを外して酸素に替える。','応援を呼び、胸部X線と胸腔ドレーン。血圧が下がってきたら、X線を待たない。','ドレーンが入って肺が広がってから、低めの圧で NPPV を再開する。'],
 acts:[ACT.look,ACT.jcs,ACT.call,ACT.cxr,{l:'胸腔ドレーンを依頼する',f:ctx=>{const s=ctx.s;if(!s.ptx){ctx.log('いまは必要ない','info');return}if(s.dr){ctx.log('準備中','info');return}s.dr=ctx.t||.1;ctx.log('上級医に胸腔ドレーンを依頼した')}},{l:'鎮静薬で落ち着かせる',f:ctx=>{ctx.deduct('sed',15,'原因を調べずに鎮静した');ctx.log('上級医「待って。急に苦しがった理由を先に探そう」','call')}}],
 build:ctx=>build(ctx,{lung:'copd',lungX:{hco3:33,vdx:.36},dis:.2,co2:61,on:true,o2:.6,o2name:'酸素マスク',set:{ipap:18,epap:5,rr:14,fio2:25},mask:{size:'M',tens:3,how:'strap'}},{pull:()=>{},
   on:(k,v,e)=>{if(k==='set'&&(v==='ipap'||v==='epap')&&e.v>e.old&&ctx.s.ptx&&!ctx.s.drained)ctx.deduct('upp',15,'気胸があるのに圧を上げた')},
   tick:dt=>{const n=N_(ctx),s=ctx.s;let v=s.ptx||0;if(v>0){if(s.drained)v=Math.max(.02,v-dt/140);else v+=dt/60*(n.linked()?.05+n.peak()*.009:.05);s.ptx=v}
     n.lung.C=46*(1-.62*clamp(v,0,1));n.lung.shunt=.15+.42*clamp(v,0,1.1);n.load=.5*clamp(v*1.6,0,1);n.map0=92-46*clamp(v-.42,0,1);n.snd=v>.12?'右の呼吸音が聞こえない。打診で右が響く':'両側で呼吸音が聞こえる。呼気延長と wheeze';
     if(s.dr&&!s.drained&&ctx.t-s.dr>(s.called?60:110)){s.drained=ctx.t;ctx.log('右に胸腔ドレーンが入った。空気が勢いよく出て、肺が広がってきた','info')}}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(!s.ptx)return;if(s.drained&&common(ctx,dt))return;
   if(s.lookAfter)ctx.mark('look');if(s.called)ctx.mark('call');if(s.cxr)ctx.mark('cxr');if(s.dr)ctx.mark('drain');
   if(!s.drained&&(!n.linked()||n.set.ipap<=10))ctx.mark('off');
   if(s.drained&&hold(ctx,dt,'re',n.linked()&&n.set.ipap<=14&&n.set.mode!=='CPAP'&&ctx.t-s.drained>60,30)){ctx.mark('re');s.fin=s.fin||ctx.t}
   if(s.ptx>=1.25){ctx.finish(false,'緊張性気胸で血圧が保てず、心停止になりました。');return}
   if(s.fin&&ctx.t-s.fin>30)ctx.finish(true,'肺が広がり、低めの圧で NPPV を続けられています。')},
 debrief:`<ul><li>NPPV 中の<b>突然の胸痛・低酸素・血圧低下</b>は、まず気胸を疑います。ブラのある COPD は特に注意します。</li><li>陽圧は気胸を悪くします。SpO₂ が低いからと圧を上げてはいけません。</li><li>血圧が下がれば緊張性気胸です。X線を待たずに脱気します。</li><li>ドレーンが入ってから、NPPV を続けるかを考え、低めの圧で再開します。</li></ul>`},

{id:'n13',title:'挿管しない方針の人に使う',tag:'方針',lv:'応用',summary:'「管は入れたくない」。何のために、どこまで使うかを一緒に決める。',offOk:true,
 speed:2,speeds:SPD,timeout:7200,monitor:{trend:'spo2',band:[88,92]},
 patient:{label:'88歳 男性',weight:48,dx:'COPD 終末期',baseMap:84,baseHr:108,resp:{}},cxr:'胸部X線：肺は膨らみすぎ。新しい影はない',
 lead:`<p>88歳男性、在宅酸素中の COPD。この1年で4回目の入院です。以前から<b>「のどに管は入れないでほしい」</b>と話し、書面もあります。</p><p>今日は息が苦しく、眠れていません。鼻カニュラ 1 L/min で SpO₂ 87%。pH 7.30、PaCO₂ 74。意識は清明です。娘さんがそばにいます。</p>`,
 order:`<div class="rx">挿管・心肺蘇生はしない　SpO₂ 88〜92%</div><p>苦しさを和らげる治療は行う</p>`,
 steps:[['plan','本人・家族と、NPPV の目的とやめどきを話し合う',3],['start','低めの圧で、手で当てて始める',2],['pad','鼻に保護材を貼る'],['sym','息苦しさを和らげる薬を相談する',2],['rest','マスクを外して、話したり飲んだりする時間をつくる',2],['ask','本人に、楽になったかを聞く',2]],
 ev:[{t:4,msg:'患者「苦しいのは…なんとかしてほしい。でも、管は嫌だ」'},{c:c=>c.s.n.onT>1500,msg:'娘「孫が来ました。少し話せませんか？」'}],
 tips:['まず方針を確かめる。良くなるまで試すのか、苦しさを和らげるために使うのか。うまくいかないときにどうするかも決めておく。','低い圧で、手で当てて始める。保護材も最初から貼る。','薬で息苦しさを和らげることも、治療の一つ。上級医や緩和ケアに相談する。','30分ほど続けたら、装置を止めてマスクを外し、家族と過ごす時間をつくる。そのあと本人に聞く。'],
 acts:[{l:'方針を話し合う',f:async ctx=>{if(ctx.s.plan){ctx.log('方針は共有できている','info');return}const v=await ask(ctx,'NPPV をどう使う？','<p>本人と娘さんに、どう話しますか。</p>',[{label:'苦しくても、できるだけ長く着けてもらいます',value:'long'},{label:'楽になるか試し、つらければ外す。外したあとの苦しさは薬で和らげます',value:'ok'},{label:'悪くなったら、やはり挿管しましょう',value:'tube'}]);
     if(v==='ok'){ctx.s.plan=ctx.t||.1;ctx.log('目的とやめどきを共有した。患者「それなら、やってみる」')}else if(v==='tube')ctx.deduct('tube',15,'本人の意思に反して挿管を勧めた');else if(v==='long')ctx.log('患者「ずっとは無理だ…」','call')}},
   ACT.talk,ACT.look,once('sym','息苦しさを和らげる薬を相談する','上級医・緩和ケアチームと相談し、少量のモルヒネを始めた。呼吸数と意識を見ていく'),{l:'マスクを外して休む',f:ctx=>{const n=N_(ctx);if(!n.linked()){ctx.log('いまは外している','info');return}if(n.onT<900){ctx.log('始めたばかり。もう少し続けてから','info');return}n.on=false;n.mask.how='off';ctx.s.rest=ctx.t;ctx.log('装置を止めてマスクを外した。口を湿らせ、水を一口。孫と話している')}},
   {l:'楽になったかを聞く',f:ctx=>{const n=N_(ctx);if(n.onT<900){ctx.log('患者「まだ…わからない」','call');return}ctx.log(n.disc>.45?'患者「マスクが、つらい」':'患者「ずいぶん楽だ。ありがとう」','call');if(n.disc<=.45)ctx.s.asked=1}}],
 build:ctx=>build(ctx,{lung:'copd',lungX:{hco3:35,vdx:.4,pm0:17,shunt:.13},dis:.8,co2:74,o2:.28,set:{ipap:14,epap:4,rr:12,fio2:35},mask:{size:'M',tens:2}},{pull:pull(ctx),
   tick:dt=>{const n=N_(ctx),s=ctx.s;s.calm=toward(s.calm||0,s.sym?1:0,dt,400);n.load=.2-.35*s.calm;n.anx=s.plan?0:.18}}),
 check(ctx,dt){const n=N_(ctx),s=ctx.s;if(common(ctx,dt))return;link(ctx,dt);if(s.plan)ctx.mark('plan');if(s.sym)ctx.mark('sym');if(n.mask.pad&&n.onT>5)ctx.mark('pad');
   if(n.linked()&&n.mask.how==='hand'&&okStart(n.set)&&n.set.ipap<=12&&hold(ctx,dt,'hs',true,20))ctx.mark('start');if(n.linked()&&!s.plan&&n.onT>600)ctx.deduct('noplan',10,'方針を話し合わないまま続けた');
   if(s.rest&&ctx.t-s.rest>60)ctx.mark('rest');if(s.asked)ctx.mark('ask');
   if(s.asked&&ctx.marks.has('rest'))ctx.finish(true,ctx.marks.has('plan')?'本人の希望に沿って、休みながら続けることにしました。':'苦しさは和らぎましたが、方針の共有が残っています。')},
 debrief:`<ul><li>挿管しない方針でも、COPD や心不全の増悪では NPPV が役立ちます（日本呼吸器学会）。</li><li>始める前に<b>目的</b>（治すため／楽にするため）と<b>やめどき</b>を、本人・家族・チームで共有します。</li><li>食べる、話す、休む時間をつくります。マスクがつらければ外してよく、息苦しさは薬でも和らげられます。</li><li>評価するのは数字だけではありません。<b>本人が楽になったか</b>を聞きます。</li></ul>`},

{id:'n14',title:'NPPV をやめていく',tag:'離脱',lv:'基本',summary:'3日目、もう楽そう。どう外していく？',offOk:true,
 speed:30,speeds:[5,10,30,60],timeout:43200,monitor:{trend:'spo2',band:[88,92]},
 patient:{label:'71歳 女性',weight:50,dx:'COPD 増悪・3日目',baseMap:88,baseHr:88,resp:{}},cxr:'胸部X線：肺は膨らみすぎ。新しい影や気胸はない',
 lead:`<p>71歳女性、COPD 増悪で NPPV を始めて3日目の朝。S/T、IPAP 16・EPAP 5、FiO₂ 24%。夜も眠れ、食欲も出てきました。</p><p>「いつ外せますか？」と聞かれています。</p>`,
 order:`<div class="rx">離脱を進める　SpO₂ 88〜92%</div>`,
 steps:[['abg0','外す前に血液ガスを確かめる',2],['off','日中に外して、酸素カニュラに替える',2],['o2','外している間も SpO₂ 88〜92% を保つ',2],['abg1','外して1時間以上たって血液ガスを再検する',2],['night','夜はもう一度つける',2]],
 ev:[{t:5,msg:'患者「もう苦しくないの。顔が痛いから外したいわ」'},{c:c=>c.s.offT>7200,msg:'看護師「外して2時間です。苦しくはなさそうです」'}],
 tips:['まず血液ガス。pH と PaCO₂ が落ち着いていれば、日中から外してみる。','装置の電源ボタンで止めてから（2回押す）、マスクを「外す」。カニュラの流量を選び、SpO₂ 88〜92% に合わせる。','外して1時間以上たったら、血液ガスを測り直す。','落ち着いていても、初日は夜だけまたつける。日中 → 夜の順に、2〜3日かけてやめていく。「夜になった」を押して夜へ進む。'],
 acts:[ACT.look,ACT.talk,{l:'カニュラの酸素を選ぶ',f:async ctx=>{const n=N_(ctx),v=await ask(ctx,'鼻カニュラの流量','<p>何 L/min にしますか。</p>',[{label:'1 L/min',value:1},{label:'2 L/min',value:2},{label:'4 L/min',value:4}]);if(v){n.o2=.2+.04*v;n.o2name=`鼻カニュラ ${v} L/min`;ctx.log(`鼻カニュラ ${v} L/min にした`)}}},
   {l:'夜になった',f:ctx=>{const s=ctx.s,n=N_(ctx);if(s.night){ctx.log('もう夜です','info');return}if((s.offT||0)<3600){ctx.log('まだ日中。外してみてから','info');return}s.night=ctx.t;slow5(ctx);ctx.call('看護師「消灯です。今夜は NPPV、どうしますか？」')}},ACT.jcs],
 build:ctx=>build(ctx,{lung:'copd',lungX:{hco3:33.5,vdx:.33,pm0:21,fl:4,shunt:.13},dis:.05,co2:50,on:true,o2:.32,o2name:'鼻カニュラ 3 L/min',set:{ipap:16,epap:5,rr:14,fio2:24},mask:{size:'M',tens:3,how:'strap'}},{pull:()=>{},
   abg:l=>{const s=ctx.s,x=last(l);if(!s.offT){ctx.mark('abg0');ctx.log('pH も PaCO₂ も落ち着いている','info')}else if(s.offT>=3600){ctx.mark('abg1');ctx.log(`外しても pH ${x.ph.toFixed(2)}。大きくは悪くなっていない`,'info')}else ctx.log('外してまだ1時間たっていない','info')},
   tick:dt=>{const n=N_(ctx),s=ctx.s;if(!n.linked())s.offT=(s.offT||0)+dt;n.meds=.8;n.load=-.25;if(s.night)n.lung.pm0=toward(n.lung.pm0,n.linked()?21:11,dt,900)}}),
 check(ctx,dt){const n=N_(ctx),p=ctx.patient,s=ctx.s;if(common(ctx,dt))return;if((s.offT||0)>300&&ctx.marks.has('abg0'))ctx.mark('off');if((s.offT||0)>300&&!ctx.marks.has('abg0'))ctx.deduct('nogas',10,'血液ガスを確かめずに外した');
   if(hold(ctx,dt,'o2',!n.linked()&&p.spo2>=87.5&&p.spo2<=92.9,900))ctx.mark('o2');if(hold(ctx,dt,'hi',!n.linked()&&p.spo2>94,2400))ctx.deduct('hio',8,'外している間、SpO₂ 94% 超えが続いた（酸素の上げすぎ）');
   if(s.night&&hold(ctx,dt,'nt',n.linked()&&n.set.mode!=='CPAP',300)){ctx.mark('night');ctx.finish(true,`日中は外せました。夜は続け、明日は昼の時間を延ばします（PaCO₂ ${Math.round(p.co2)}）。`);return}
   if(s.night&&ctx.t-s.night>7200)ctx.finish(false,'夜に外したままで、明け方に CO₂ がたまって眠気と頭痛が出ました。')},
 debrief:`<ul><li>pH と PaCO₂ が落ち着き、全身も良くなったら離脱を始めます。</li><li>最初の24時間はできるだけ長く使い、その後は<b>日中 → 夜</b>の順に、2〜3日かけて減らします。眠ると換気が減るので、夜は最後に外します。</li><li>外している間も酸素は 88〜92%。CO₂ がまた上がるなら、つけ直します。</li><li>落ち着いても CO₂ が高いまま続く人は、在宅 NPPV の相談をします。</li></ul>`}
];
function slow5(ctx){ctx.sim.speed=5;document.querySelectorAll('.play .spd button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===5))}
SCN.push(...ADD);

/* 気胸：胸を痛がったあとに聴診したときだけ「左右の呼吸音」を達成にする */
const s12=ADD.find(x=>x.id==='n12');s12.acts[0]={l:ACT.look.l,f:ctx=>{ACT.look.f(ctx);if((ctx.s.ptx||0)>.12)ctx.s.lookAfter=1}};

/* ---------- 講義 ---------- */
const FIG=`<svg class="fig" viewBox="0 0 560 190" role="img" aria-label="CPAPと二相性の圧の波形のちがい"><g fill="none" stroke-width="3.5"><path d="M46 78 Q66 66 86 78 T126 78 T166 78 T206 78 T246 78" stroke="var(--pri)"/>
  <path d="M320 112H345C351 112 351 42 359 42H400C407 42 407 112 414 112H455C461 112 461 42 469 42H510C517 42 517 112 524 112H540" stroke="var(--alarm)"/></g><path d="M46 150H250M46 150V22M320 150H545M320 150V22" stroke="var(--mut)" fill="none"/>
  <text x="148" y="178" font-size="15" text-anchor="middle" fill="var(--ink)">CPAP：いつも同じ圧</text><text x="432" y="178" font-size="15" text-anchor="middle" fill="var(--ink)">S/T：吸うときに圧を足す</text>
  <text x="148" y="50" font-size="13" text-anchor="middle" fill="var(--ink)">肺胞を開いておく</text><text x="432" y="30" font-size="13" text-anchor="middle" fill="var(--ink)">換気も助ける</text></svg>`;
const CH=[
{id:'n-cpap',part:'設定',try:'n5',title:'CPAP と心不全',point:'心原性肺水腫は<b>まず CPAP</b>。4〜5・FiO₂ 100% から始め、8〜10 へ。<br>CO₂ がたまる・疲れてきたら <b>S/T</b>。ショックなら使わない。',html:`${FIG}
  <h3>なぜ効く</h3><ul><li>水のたまった肺胞を開き、酸素化が良くなる</li><li>心臓に戻る血液が減り、うっ血が軽くなる</li><li>左心室が血液を押し出す負担が減る</li></ul>
  <h3>始めるとき</h3><p>室内気で SpO₂ 90% 以下、または起坐呼吸などの強い息苦しさがあれば、すぐに始めます。</p>
  <table class="stack"><thead><tr><th></th><th>始める値</th><th>そのあと</th></tr></thead><tbody>
  <tr><td><b>CPAP（EPAP）</b></td><td>4〜5 cmH₂O</td><td>酸素化と楽さを見ながら 8〜10 へ</td></tr>
  <tr><td><b>FiO₂</b></td><td>100%</td><td>SpO₂ 90% 以上を保てるところまで下げる</td></tr></tbody></table>
  <h3>並行すること</h3><p>上体を起こす。血圧が高ければ硝酸薬、体液が多ければ利尿薬。心電図で心筋梗塞を探す。</p>
  <div class="key"><b>S/T に替えるとき</b>PaCO₂ が高い、息苦しさが残る、呼吸が浅く疲れてきた。EPAP は保って IPAP を上げます。</div>
  <div class="key"><b>使わないとき</b>ショック、心室頻拍・心室細動、意識消失。1時間で酸素化が良くならなければ、挿管を考えます。</div>
  <p class="note">日本呼吸器学会「NPPV ガイドライン 改訂第2版」、ERS/ATS ガイドライン（2017）、則末泰博ほか「人工呼吸管理レジデントマニュアル」（医学書院）によります。</p>`,
 quiz:[{q:'心不全で CPAP 8。SpO₂ 95% だが眠そうで、PaCO₂ 64、pH 7.23。次は？',o:['CPAP を 12 に上げる','S/T に替えて IPAP を上げる','FiO₂ を上げる','SpO₂ が良いので様子を見る'],a:1,ex:'CPAP は換気を助けません。圧の差（PS）をつくれる S/T に替えます。'},{q:'心不全で NPPV 中。血圧 76/44、手足が冷たい。どう考える？',o:['EPAP を上げる','輸液を急速に入れて続ける','IPAP だけ上げて続ける','ショックなので、挿管に切り替える'],a:3,ex:'ショックは NPPV の禁忌です。圧を下げ、昇圧薬を始め、挿管の準備をします。'}]},
{id:'n-dis',part:'設定',try:'n8',title:'病気ごとの違い',point:'<b>肥満</b>は EPAP も IPAP も高め。<b>神経筋</b>は回数を多めに。<br><b>抜管後</b>は悪くなる前から。<b>低酸素の肺炎</b>は1時間で見極める。',html:`
  <table class="stack"><thead><tr><th>病気</th><th>設定と考え方</th></tr></thead><tbody>
  <tr><td><b>COPD 増悪</b></td><td>S/T。IPAP を上げて CO₂ を下げる。SpO₂ 88〜92%</td></tr>
  <tr><td><b>心原性肺水腫</b></td><td>CPAP から。CO₂ がたまれば S/T</td></tr>
  <tr><td><b>肥満低換気</b></td><td>のどを開くため EPAP 8 以上、IPAP は 20 台後半〜30 になることも。体液過剰を見落とさない</td></tr>
  <tr><td><b>神経筋の病気</b></td><td>吸い始めを拾えなければ、回数を上げるか T モード。圧の差は小さめ。咳を助けて痰を出す</td></tr>
  <tr><td><b>側弯・胸郭の病気</b></td><td>胸が硬く、圧の差は大きめ。吸気時間は長めに</td></tr>
  <tr><td><b>抜管後</b></td><td>リスクの高い人に、抜管直後から予防として。呼吸不全になってからは勧められない</td></tr>
  <tr><td><b>免疫不全の肺炎</b></td><td>早めに試す。EPAP を 2〜3 ずつ 10 くらいまで。1時間で良くならなければ挿管</td></tr>
  <tr><td><b>喘息</b></td><td>意見が分かれる。日本呼吸器学会は「試みてもよい」、BTS/ICS は急性の高 CO₂ 血症では勧めていない。上級医と、すぐ挿管できる態勢で</td></tr></tbody></table>
  <div class="key"><b>1回換気量は理想体重で</b>肥満の人の実体重で計算すると、大きすぎる量になります。装置の「換気量計算」で確かめられます。</div>
  <p class="note">日本呼吸器学会「NPPV ガイドライン 改訂第2版」、BTS/ICS（2016）、ERS/ATS（2017）によります。</p>`,
 quiz:[{q:'筋ジストロフィーの患者。漏れはないのに、吸おうとしても装置が送らない。まず？',o:['FiO₂ を上げる','ベルトを締める','回数を上げて、装置から送る','EPAP を下げる'],a:2,ex:'吸う力が弱く、装置が吸い始めに気づけません。S/T の回数を上げるか、T モードにします。'},{q:'抜管後の NPPV で正しいのは？',o:['リスクの高い人に、抜管直後から使う','全員に使う','呼吸不全になるまで待って使う','抜管後は使ってはいけない'],a:0,ex:'COPD や心不全など、再挿管のリスクが高い人に予防として使います。悪くなってからでは再挿管が遅れます。'}]}
];
const at=LECTURE.findIndex(c=>c.id==='n-set')+1;LECTURE.splice(at,0,...CH);

/* ---------- フリー操作の患者 ---------- */
Object.assign(FREE,{ohs:['肥満低換気',{lung:'copd',lungX:{C:23,R:9,fl:0,pm0:21,pf:8.5,slow:2.4,vdA:120,vdx:.18,vco2:.25,shunt:.19,hco3:37,obs:9,obk:4.5},co2:82,o2:.28,need:'L'},{label:'58歳 男性',weight:66,height:170,dx:'肥満低換気症候群',baseMap:104,baseHr:104,resp:{}}],
 nmd:['筋ジストロフィー',{lung:'copd',lungX:{C:33,R:8,fl:0,pm0:7,pf:1.05,vdA:85,vdx:.26,vco2:.155,shunt:.2,grad:32,hco3:31},co2:68,o2:.3},{label:'28歳 男性',weight:42,height:160,dx:'筋ジストロフィー',baseMap:82,baseHr:112,resp:{}}]});
})();
