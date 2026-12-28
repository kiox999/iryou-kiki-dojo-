/* 医療機器道場 — 学習の導線
   1. はじめての人ルート（トップに表示。次にやることを1つ示す）
   2. 振り返り（シナリオの後：バイタルの推移と、自分の操作・達成・警告を時間軸に並べる）
   3. 復習（#review：点数が低かったシナリオと、まちがえた確認問題をまとめて解き直す） */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,store,mmss,modal}=D;

/* ---------- シナリオの場所 ---------- */
const where=id=>/^dan/.test(id)?{mod:'dan',hash:'#dan-'+id,name:'段位認定'}:/^s\d/.test(id)?{mod:'pump',hash:'#pump-play-'+id,name:'輸液・シリンジポンプ'}
  :/^o\d/.test(id)?{mod:'oxygen',hash:'#oxygen-play-'+id,name:'酸素投与デバイス'}:/^d\d/.test(id)?{mod:'drain',hash:'#drain-play-'+id,name:'胸腔ドレーン'}:/^a\d/.test(id)?{mod:'aline',hash:'#aline-play-'+id,name:'動脈ライン'}:/^n\d/.test(id)?{mod:'nppv',hash:'#nppv-play-'+id,name:'NPPV'}:/^u\d/.test(id)?{mod:'suction',hash:'#suction-play-'+id,name:'吸引器'}:null;

/* ---------- 1回分の記録を残す（復習用） ---------- */
D.saveAttempt=(sc,ctx,score,pass)=>{
  const missed=(sc.steps||[]).filter(s=>!ctx.marks.has(s[0])).map(s=>s[1]);
  const deds=ctx.deds.map(d=>d.msg);
  const rec={id:sc.id,title:sc.title,score,pass,date:new Date().toISOString().slice(0,10),missed:sc.exam?[]:missed,nMissed:missed.length,deds:sc.exam?[]:deds,exam:!!sc.exam};
  store.set('last:'+sc.id,rec);
  let q=store.get('reviewq',[]).filter(x=>x.id!==sc.id);
  if(score<80)q.unshift(rec);store.set('reviewq',q.slice(0,40));
  if(!window.__selftestRun)D.shareScore&&D.shareScore(sc,score,pass);
};
/* ---------- 確認問題のまちがい ---------- */
D.quizMark=(mid,chap,qi,ok)=>{
  const k=`${mid}:${chap.id}:${qi}`;let w=store.get('qwrong',[]);
  if(ok){if(w.includes(k)&&!store.get('qtry:'+k,false))return;w=w.filter(x=>x!==k)}else if(!w.includes(k))w.unshift(k);
  store.set('qwrong',w.slice(0,80));
};
const LECS=()=>({pump:D.pump&&D.pump.LECTURE,oxygen:D.oxygen&&D.oxygen.LECTURE,drain:D.drain&&D.drain.LECTURE,aline:D.aline&&D.aline.LECTURE,suction:D.suction&&D.suction.LECTURE,nppv:D.nppv&&D.nppv.LECTURE});

/* ---------- 振り返り ---------- */
const TT={'':['操作','#4a6fa5'],info:['所見','#7a8a99'],call:['連絡','#d18a00'],ok:['達成','#18804a'],bad:['警告','#e4572e'],hint:['ヒント','#5aa06a']};
function timeline(ctx,sc){
  const T=Math.max(60,ctx.sim.t),W=900,L=70,R=16,X=t=>L+(W-L-R)*t/T;
  const vt=ctx.vt,lanes=[['ok','達成'],['','操作'],['call','連絡'],['bad','警告']];
  const H1=150,LH=30,H=H1+20+lanes.length*LH+30;
  let g=`<svg class="rv-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="時間の流れ">`;
  // 目盛り
  const step=T>1800?600:T>600?120:60;
  for(let t=0;t<=T;t+=step)g+=`<line x1="${X(t)}" x2="${X(t)}" y1="8" y2="${H-24}" stroke="var(--line)"/><text x="${X(t)}" y="${H-8}" font-size="12" text-anchor="middle" fill="var(--mut)">${mmss(t)}</text>`;
  // バイタル
  const sp=v=>H1-(Math.max(70,Math.min(100,v))-70)/30*(H1-14),mp=v=>H1-(Math.max(30,Math.min(130,v))-30)/100*(H1-14);
  const path=(f,k)=>{let d='',pen=0;vt.forEach(o=>{const v=o[k];if(v==null){pen=0;return}d+=(pen?'L':'M')+X(o.t).toFixed(1)+' '+f(v).toFixed(1);pen=1});return d};
  g+=`<text x="4" y="20" font-size="12" fill="#2a8fbf">SpO₂</text><text x="4" y="36" font-size="12" fill="#d0453a">MAP</text>`;
  g+=`<line x1="${L}" x2="${W-R}" y1="${mp(65)}" y2="${mp(65)}" stroke="#d0453a" stroke-dasharray="4 4" opacity=".5"/><text x="${L-4}" y="${mp(65)+4}" font-size="10" text-anchor="end" fill="#d0453a">65</text>`;
  g+=`<line x1="${L}" x2="${W-R}" y1="${sp(90)}" y2="${sp(90)}" stroke="#2a8fbf" stroke-dasharray="4 4" opacity=".5"/><text x="${L-4}" y="${sp(90)+4}" font-size="10" text-anchor="end" fill="#2a8fbf">90%</text>`;
  g+=`<path d="${path(sp,'sp')}" fill="none" stroke="#2a8fbf" stroke-width="2"/><path d="${path(mp,'map')}" fill="none" stroke="#d0453a" stroke-width="2"/>`;
  // できごと
  lanes.forEach(([k,l],i)=>{const y=H1+20+i*LH+LH/2;g+=`<text x="4" y="${y+4}" font-size="12" fill="var(--mut)">${l}</text><line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="var(--line)"/>`;
    ctx.events.filter(e=>(e.type||'')===k).forEach(e=>{g+=`<circle cx="${X(e.t).toFixed(1)}" cy="${y}" r="6" fill="${TT[k][1]}"><title>${esc(mmss(e.t)+' '+e.msg)}</title></circle>`})});
  return g+'</svg>';
}
D.showReview=async(sc,ctx,score)=>{
  const steps=(sc.steps||[]).map(([id,l])=>{const t=ctx.markT[id];return `<li class="${t!=null?'ok':'ng'}">${t!=null?`✓ <b>${mmss(t)}</b>`:'✗ <b>未達成</b>'}　${esc(l)}</li>`}).join('');
  const tips=(D.tipsOf?D.tipsOf(sc):[]);
  const ev=ctx.events.filter(e=>e.type!=='hint').slice(-200).map(e=>`<li class="rv-e"><time>${mmss(e.t)}</time><span class="tg" style="background:${(TT[e.type||'']||TT[''])[1]}">${(TT[e.type||'']||TT[''])[0]}</span>${esc(e.msg)}</li>`).join('');
  const html=`<p class="note">${esc(sc.title)}　${score} 点　経過 ${mmss(ctx.sim.t)}</p>
    <div class="rv-tl">${timeline(ctx,sc)}</div>
    <p class="note">点にカーソルを合わせる（タップ）と内容が出ます。青＝SpO₂、赤＝平均血圧。</p>
    <div class="rv-cols"><div><h3>課題を達成した時刻</h3><ul class="rl rv-st">${steps}</ul>
      ${ctx.deds.length?`<h3>減点</h3><ul class="rl">${ctx.deds.map(d=>`<li class="ng">−${d.pts}　${esc(d.msg)}</li>`).join('')}</ul>`:''}
      ${tips.length&&!sc.exam?`<h3>模範の流れ（ヒントの順）</h3><ol class="rv-tips">${tips.map(t=>`<li>${esc(t)}</li>`).join('')}</ol>`:''}</div>
    <div><h3>自分の記録（時間順）</h3><ol class="rv-ev">${ev||'<li class="note">記録がありません</li>'}</ol></div></div>`;
  return modal({title:'振り返り',html,dismiss:false,actions:[{label:'一覧へ',value:'back'},{label:'もう一度',value:'retry',primary:true}]});
};

/* ---------- はじめての人ルート ---------- */
const vdone=k=>{try{return +localStorage.getItem('vdojo-'+k)>0}catch(e){return false}};
const ROUTE=[
  {t:'ポンプの講義（使い方・設定）',h:'#pump-lecture',ok:()=>store.get('lec:use',false)&&store.get('lec:set',false)},
  {t:'操作練習：輸液ポンプ',h:'#pump-play-s0',ok:()=>store.get('best:s0',null)!=null},
  {t:'操作練習：シリンジポンプ',h:'#pump-play-s0b',ok:()=>store.get('best:s0b',null)!=null},
  {t:'操作練習：酸素',h:'#oxygen-play-o0',ok:()=>store.get('best:o0',null)!=null},
  {t:'操作練習：NPPV',h:'#nppv-play-n0',ok:()=>store.get('best:n0',null)!=null},
  {t:'操作練習：ドレーン',h:'#drain-play-d0',ok:()=>store.get('best:d0',null)!=null},
  {t:'操作練習：人工呼吸器',h:'#vent-cases',ok:()=>vdone('tutorial')},
  {t:'蘇生モニター：波形図鑑',h:'#defib-study',ok:()=>store.get('seen:defib-study',0)},
  {t:'基本のシナリオを4本（ポンプ・酸素・NPPV・ドレーン）',h:'#pump',ok:()=>['s1','o1','n1','d1'].every(i=>(store.get('best:'+i,0)||0)>=60)},
  {t:'初段に挑戦',h:'#dan-dan1',ok:()=>(store.get('dan:dan1',null)||{}).pass}
];
D.hubStart=()=>{
  const st=ROUTE.map(r=>!!r.ok()),n=st.filter(Boolean).length,next=st.indexOf(false);
  const q=store.get('reviewq',[]).length+store.get('qwrong',[]).length;
  if(next<0)return q?`<section class="start done"><div class="row" style="justify-content:space-between"><h2>復習</h2><a class="btn" href="#review" style="text-decoration:none;display:inline-flex;align-items:center">復習する（${q}）</a></div></section>`:'';
  return `<section class="start"><div class="st-h"><h2>はじめての人へ</h2><span class="pill">${n}/${ROUTE.length}</span>${q?`<a class="st-rv" href="#review">復習 ${q}</a>`:''}</div>
    <a class="st-next" href="${ROUTE[next].h}"><small>次はこれ</small><b>${next+1}. ${esc(ROUTE[next].t)}</b><span aria-hidden="true">→</span></a>
    <ol class="st-list">${ROUTE.map((r,i)=>`<li class="${st[i]?'ok':i===next?'cur':''}"><a href="${r.h}">${st[i]?'✓':i+1}</a><span>${esc(r.t)}</span></li>`).join('')}</ol></section>`;
};

/* ---------- 復習 ---------- */
D.register({id:'review',name:'復習',enter(app){
  const n=el(`<section class="band"><div class="mhead"><h1>復習</h1></div>
    <p class="note" style="max-width:60em">80点に届かなかったシナリオと、まちがえた確認問題を集めています。合格点を取るか、正しく答えると消えます。</p>
    <h2 class="cath">シナリオ</h2><div class="sclist rv-sc"></div>
    <h2 class="cath">確認問題</h2><div class="rv-q"></div></section>`);
  app.appendChild(n);
  const q=store.get('reviewq',[]).filter(r=>{const l=store.get('last:'+r.id,null);return !l||l.score<80});store.set('reviewq',q);
  $('.rv-sc',n).innerHTML=q.length?q.map(r=>{const w=where(r.id);if(!w)return'';return `<a class="card case" href="${w.hash}"><span class="lv">${esc(w.name)}・${esc(r.date)}</span><h3>${esc(r.title)}</h3>
    <span class="best" style="color:var(--alarm)">前回 ${r.score} 点</span>${r.missed.length?`<p>できなかった：${r.missed.slice(0,4).map(esc).join('／')}</p>`:''}${r.deds.length?`<p>減点：${r.deds.slice(0,2).map(esc).join('／')}</p>`:''}</a>`}).join(''):'<p class="note">いまはありません。</p>';
  const L=LECS(),box=$('.rv-q',n);
  const paint=()=>{const w=store.get('qwrong',[]);
    const items=w.map(k=>{const [m,c,i]=k.split(':');const ch=(L[m]||[]).find(x=>x.id===c);const qq=ch&&ch.quiz&&ch.quiz[+i];return qq?{k,m,ch,q:qq}:null}).filter(Boolean);
    box.innerHTML=items.length?items.map((x,j)=>`<div class="card quiz rv-qi" data-k="${esc(x.k)}" style="margin-bottom:12px"><p class="note">${esc(({pump:'輸液・シリンジポンプ',oxygen:'酸素投与デバイス',drain:'胸腔ドレーン',aline:'動脈ライン',suction:'吸引器',nppv:'NPPV'})[x.m]||'')}・${esc(x.ch.title)}</p>
      <p class="qt"><b>${esc(x.q.q)}</b></p><div class="opts">${x.q.o.map((o,oi)=>`<button type="button" data-o="${oi}">${esc(o)}</button>`).join('')}</div><p class="expl" hidden></p></div>`).join(''):'<p class="note">いまはありません。</p>';
    $$('.rv-qi',box).forEach(d=>d.addEventListener('click',e=>{const b=e.target.closest('[data-o]');if(!b||b.disabled)return;const x=items.find(y=>y.k===d.dataset.k),ok=+b.dataset.o===x.q.a;
      b.classList.add(ok?'right':'wrong');const ex=$('.expl',d);ex.hidden=false;ex.textContent=ok?'正解。'+(x.q.ex||''):'不正解。もう一度考えてみましょう。';
      if(ok){$$('[data-o]',d).forEach(y=>y.disabled=true);store.set('qwrong',store.get('qwrong',[]).filter(k=>k!==x.k))}}))};
  paint();return null;
}});
})();

/* ---------- このアプリについて（免責・基準・出典・保存するデータ） ---------- */
(function(){const D=window.Dojo;if(!D||!D.register)return;
D.register({id:'about',name:'このアプリについて',enter(app){
  app.appendChild(D.el(`<div class="band"><section class="chap" style="max-width:760px">
  <h2>このアプリについて</h2>
  <h3>使うときの注意</h3>
  <ul><li>医療者が機器の扱いを練習するための<b>教育用シミュレータ</b>です。診断や治療の判断には使えません。</li>
  <li>機器の動きは一般的な機種を簡略化しています。ボタンの並び、アラームの条件や時間は機種で違います。</li>
  <li>用量や基準の数値は目安です。実際の診療では、<b>薬の添付文書・機種の取扱説明書・施設の手順</b>を優先してください。</li>
  <li>患者の反応は単純なモデルで、実際の患者とは違う動きをすることがあります。</li></ul>
  <h3>もとにした基準</h3>
  <ul><li>蘇生モニター：AHA 2020/2025 のアルゴリズム。日本の添付文書や JRC 蘇生ガイドラインと用量が違う薬は、その場に注記しています。</li>
  <li>酸素：日本呼吸器学会ほか「酸素療法マニュアル」。ROX 指数は Roca らの報告（2・6・12 時間の値）。</li>
  <li>NPPV：日本呼吸器学会「NPPV ガイドライン 改訂第2版」（2015）、BTS/ICS の急性高 CO₂ 性呼吸不全ガイドライン（2016）、ERS/ATS の急性呼吸不全に対する NIV ガイドライン（2017）、ERS の HFNC ガイドライン（2022）、則末泰博ほか「人工呼吸管理レジデントマニュアル」（医学書院）。</li>
  <li>人工呼吸器：肺保護換気（予測体重あたり 6〜8 mL/kg、プラトー圧 30 cmH₂O 以下）。</li>
  <li>ポンプ：各薬剤の添付文書（塩化カリウムの濃度・速度など）、輸血は「輸血療法の実施に関する指針」。</li>
  <li>胸腔ドレーン：外傷初期診療の一般的な目安。排液量の基準は施設で異なります。</li></ul>
  <p class="note">内容の最終確認日：2026年12月29日（NPPV）、12月28日（酸素の加湿）、ほかは2026年12月1日。まちがいに気づいたら作者に知らせてください。</p>
  <h3>出典</h3>
  <p>胸部X線の画像は、BodyParts3D の人体モデルから計算で作った仮想X線です。<br>BodyParts3D, © ライフサイエンス統合データベースセンター（<a href="https://creativecommons.org/licenses/by-sa/2.1/jp/" target="_blank" rel="noopener">クリエイティブ・コモンズ 表示-継承 2.1 日本</a>）。元のモデルを改変（体積データへの変換と、X線の投影の計算）して作成しています。この仮想X線の画像と、そのもとにした体積データ（vol/・data/xray.json）は、同じ CC 表示-継承 2.1 日本 のもとで提供します。</p>
  <h3>著作権と免責</h3>
  <p>上記以外の文章・画面・プログラムは作成者（カシオレ侍）が作成したものです。内容の正確性には努めていますが保証はできず、このシミュレータの利用により生じた損害について作成者は責任を負いません。機器の画面は一般的な機種を簡略化したもので、特定のメーカー・製品とは関係ありません。</p>
  <h3>保存するデータ</h3>
  <ul><li>点数・段位・復習リストは、<b>この端末のブラウザの中</b>に保存します。</li>
  <li>Google でログインして使うと（自分のサーバーで公開している版のみ）、これらの記録を<b>そのアカウントに保存</b>し、別の端末でログインしても続きから使えます。見られるのは本人だけです。</li>
  <li>あわせて<b>表示名と各シナリオの点数</b>（最高点・最新の点・回数・日付）を送ります。これは本人と、管理者（指導者）が見られます。</li>
  <li>指導者モードでつないでいる間は、シナリオの進み具合・画面のバイタル・最近の操作記録が、同じ部屋コードの指導者に見えます。名前は出さず、端末ごとにランダムな動物の名前（例：キリン）で表示します。</li>
  <li>患者の情報は架空です。実際の患者の情報は入力しないでください。</li></ul>
  <p style="margin-top:20px"><a class="btn" href="#home">トップへ戻る</a></p></section></div>`));
}});})();
