/* 医療機器道場 — 指導者モードと成績の共有
   ■ 指導者モード（#inst）：指導者が4けたの部屋コードを作り、研修医はシナリオ中の「⋯／指導者とつなぐ」でコードを入れる。
     研修医の端末は presence で今の状態（シナリオ・時間・バイタル・達成・最近の記録・起こせるトラブル）を流し、
     指導者の端末は topic "cmd"（Editor 以上だけ送れる）でトラブル・バイタルの変化・連絡・一時停止を送る。
   ■ 成績の共有：シナリオ・段位の結果を db の scores/<自分のid> に保存（Contributor 以上）。指導者（Editor 以上）が一覧で見る。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,store,toast,mmss,fmt}=D;
const SELF=!!(window.DOJO_FIREBASE&&window.DOJO_FIREBASE.apiKey);
const cap=n=>window.claude&&window.claude.use?window.claude.use(n).catch(()=>null):Promise.resolve(null);
const MODNAME={s:'輸液・シリンジポンプ',o:'酸素投与デバイス',d:'胸腔ドレーン',a:'動脈ライン',u:'吸引器',n:'NPPV',dan:'段位認定'};
const modOf=id=>/^dan/.test(id)?'dan':id[0];

/* ---------- 起こせるトラブル（機器ごと） ---------- */
const TR=[
  {k:'sp_occ',l:'シリンジ：三方活栓を閉じる（閉塞）',ok:c=>c.s.sp&&c.s.sp.syringe,f:c=>{c.s.sp.stopcock=false}},
  {k:'sp_seat',l:'シリンジ：押子が外れる',ok:c=>c.s.sp&&c.s.sp.syringe,f:c=>{const sp=c.s.sp;sp.seated=false;if(sp.running)sp.setAlarm('seat','シリンジ・押子 外れ',true)}},
  {k:'sp_near',l:'シリンジ：残量を少なくする',ok:c=>c.s.sp&&c.s.sp.syringe&&c.s.sp.rate>0,f:c=>{const sp=c.s.sp;sp.syringe.vol=Math.min(sp.syringe.vol,sp.rate*.45);sp.nearWarned=false}},
  {k:'ip_clamp',l:'輸液：クレンメを閉じる（下流閉塞）',ok:c=>c.s.ip&&c.s.ip.loaded,f:c=>{c.s.ip.clampOpen=false}},
  {k:'ip_door',l:'輸液：ドアが開く',ok:c=>c.s.ip&&c.s.ip.loaded,f:c=>{const ip=c.s.ip;ip.doorOpen=true;if(ip.running)ip.setAlarm('door','ドア開',true)}},
  {k:'o2_off',l:'酸素：デバイスが外れる',ok:c=>c.s.st&&c.s.st.device!=='none',f:c=>{c.s.st.device='none'}},
  {k:'o2_zero',l:'酸素：流量計が 0 になる',ok:c=>c.s.st&&c.s.st.wall>0,f:c=>{c.s.st.wall=0}},
  {k:'dr_disc',l:'ドレーン：接続部が外れる',ok:c=>c.s.dr,f:c=>{c.s.dr.disc=true}},
  {k:'dr_kink',l:'ドレーン：チューブが折れる',ok:c=>c.s.dr,f:c=>{c.s.dr.kink=true}},
  {k:'dr_seal',l:'ドレーン：水封室の水がこぼれる',ok:c=>c.s.dr,f:c=>{c.s.dr.seal=.4}},
  {k:'dr_high',l:'ドレーン：バッグが胸より高くなる',ok:c=>c.s.dr,f:c=>{c.s.dr.bag='high'}},
  {k:'al_bub',l:'Aライン：気泡',ok:c=>c.s.al,f:c=>{c.s.al.bubble=true}},
  {k:'al_drop',l:'Aライン：トランスデューサ落下',ok:c=>c.s.al,f:c=>{c.s.al.tdH=-40}},
  {k:'al_zero',l:'Aライン：ゼロ点がずれる',ok:c=>c.s.al,f:c=>{c.s.al.zeroOff=14}},
  {k:'al_bag',l:'Aライン：加圧が抜ける',ok:c=>c.s.al,f:c=>{c.s.al.bagP=60}},
  {k:'nv_off',l:'NPPV：マスクが外れる',ok:c=>c.s.n&&c.s.n.mask&&c.s.n.mask.how!=='off',f:c=>{c.s.n.mask.how='off'}},
  {k:'nv_leak',l:'NPPV：マスクがずれる',ok:c=>c.s.n&&c.s.n.mask&&c.s.n.mask.how!=='off',f:c=>{c.s.n.mask.shift=1}},
  {k:'nv_sec',l:'NPPV：痰が増える',ok:c=>c.s.n&&c.s.n.mask,f:c=>{c.s.n.sec=Math.min(1,c.s.n.sec+.4)}},
  {k:'su_sec',l:'吸引：痰が増える',ok:c=>c.s.su,f:c=>{c.patient.sec=Math.min(1,(c.patient.sec||0)+.45)}}
];
const VIT=[['map',-10,'血圧 −10'],['map',10,'血圧 ＋10'],['hr',15,'脈 ＋15'],['hr',-15,'脈 −15'],['sp',-5,'SpO₂ −5'],['sp',5,'SpO₂ ＋5']];

/* ---------- 研修医の端末：シナリオに「指導者とつなぐ」を足す ---------- */
const myKey=Math.random().toString(36).slice(2,10);
// ほかの端末には本名を出さず、動物の名前で表示する（タブを閉じるまで同じ名前）
const ANIMALS=['キリン','ペンギン','コアラ','カワウソ','ラッコ','パンダ','シロクマ','アルパカ','カピバラ','ハリネズミ','フクロウ','イルカ','クジラ','ウサギ','リス','キツネ','タヌキ','シマウマ','ゾウ','カバ','サイ','ライオン','トラ','チーター','オオカミ','クマ','シカ','ヒツジ','ヤギ','ウマ','インコ','ツバメ','カモメ','ペリカン','フラミンゴ','カメ','ヤモリ','カエル','オットセイ','モモンガ'];
const myNick=(()=>{try{const v=sessionStorage.getItem('dojoNick');if(v&&ANIMALS.includes(v))return v;const n=ANIMALS[Math.floor(Math.random()*ANIMALS.length)];sessionStorage.setItem('dojoNick',n);return n}catch(e){return ANIMALS[Math.floor(Math.random()*ANIMALS.length)]}})();
let link=null; // {room, code, off:[]}
async function connect(ctx,node){
  const v=await D.keypad('指導者の部屋コード（4けた）',0,{unit:'',decimals:0,min:1000,max:9999});if(v==null)return;
  await joinCode(Math.round(v));
}
// 部屋に入る（シナリオの外からでも入れる。入ったらタブを閉じるまでつながったまま）
async function joinCode(code,quiet){
  code=Math.round(+code);if(!(code>=1000&&code<=9999)){toast('部屋コードは4けたの数字です');return false}
  const room=await cap('room');
  if(!room){toast(SELF?'右上のボタンからログインすると、指導者とつなげます':'この画面では指導者とつなげません（共有されたページで開いてください）');return false}
  let r;try{r=await room.join('kiki-'+code)}catch(e){toast('部屋に入れませんでした');return false}
  if(link)try{link.r.leave()}catch(e){}
  const cur=window.__ctx&&!window.__ctx.done?window.__ctx:null;
  link={r,code,ctx:cur};
  r.on('cmd',m=>{const d=m.data||{};if(d.to!==myKey&&d.to!=='all')return;apply(d)});
  try{sessionStorage.setItem('dojoJoin',String(code))}catch(e){}
  if(!cur)r.presence({role:'trainee',key:myKey,nick:myNick,sc:null,title:'（一覧を見ています）',t:0,ev:[],tr:[]}).catch(()=>{});
  if(!quiet)toast(`部屋 ${code} に「${myNick}」としてつながりました`);
  paintAll();return true;
}
function leaveLink(){
  if(!link)return;try{link.r.leave()}catch(e){}link=null;
  try{sessionStorage.removeItem('dojoJoin')}catch(e){}
  paintAll();toast('指導者との接続を切りました');
}
async function askJoin(){
  if(link){if(confirm(`部屋 ${link.code} との接続を切りますか？`))leaveLink();return}
  const v=await D.keypad('指導者の部屋コード（4けた）',0,{unit:'',decimals:0,min:1000,max:9999});if(v==null)return;
  joinCode(v);
}
// つながっている間は、上の道場バーに表示（押すと切れる）
const chip=(()=>{const top=document.querySelector('header.top');if(!top)return null;
  const b=el('<button type="button" class="snd instchip" hidden></button>');
  const au=top.querySelector('#snd');au?top.insertBefore(b,au):top.appendChild(b);b.addEventListener('click',askJoin);return b})();
function paintAll(){
  if(chip){chip.hidden=!link;if(link)chip.innerHTML=`● <span class="lg">指導者 </span>${link.code}<span class="lg">（${esc(myNick)}）</span>`}
  $$('.b-join').forEach(b=>{b.textContent=link?`指導者 ${link.code} に接続中（${myNick}）`:'指導者とつなぐ';b.classList.toggle('on',!!link);const n=b.parentNode&&b.parentNode.querySelector('.note');if(n&&b.parentNode.classList.contains('hub-join'))n.textContent=link?'指導者の画面に「'+myNick+'」として表示されています。押すと接続を切れます':'研修で指導者から部屋コードを聞いたら、ここに入れます'});
  $$('.b-inst').forEach(b=>{b.textContent=link?`指導者 ${link.code} に接続中（${myNick}）`:'指導者とつなぐ'});
}
document.addEventListener('click',e=>{const b=e.target.closest('.b-join');if(b){e.preventDefault();askJoin()}});
window.addEventListener('hashchange',()=>setTimeout(paintAll,0));
// 読み直してもつながったままにする
(()=>{let c=null;try{c=sessionStorage.getItem('dojoJoin')}catch(e){}if(c)setTimeout(()=>joinCode(c,true),300)})();
function apply(d){
  const ctx=link&&link.ctx;if(!ctx||ctx.done)return;const p=ctx.patient;
  if(d.type==='tr'){const t=TR.find(x=>x.k===d.k);if(t&&t.ok(ctx)){t.f(ctx);ctx.s.instTr=(ctx.s.instTr||0)+1}}
  if(d.type==='vit'&&p.adj&&['map','hr','sp'].includes(d.f)){p.adj[d.f]=Math.max(-40,Math.min(40,p.adj[d.f]+(+d.v||0)))}
  if(d.type==='reset'&&p.adj){p.adj={map:0,hr:0,sp:0}}
  if(d.type==='call'&&typeof d.text==='string')ctx.call(String(d.text).slice(0,120));
  if(d.type==='hint'&&typeof d.text==='string'){ctx.log('指導者：'+String(d.text).slice(0,160),'hint');toast('指導者からのヒント')}
  if(d.type==='pause'){ctx.sim.paused=!!d.on;const pb=document.querySelector('.play .b-pause');if(pb&&pb.textContent!=='開始する')pb.textContent=ctx.sim.paused?'再開':'一時停止'}
}
function paintBadge(){paintAll()}
setInterval(()=>{
  if(!link)return;const ctx=window.__ctx;if(!ctx||ctx!==link.ctx){return}
  const p=ctx.patient,m=ctx.monitor&&ctx.monitor.disp;
  const ev=ctx.events.slice(-4).map(e=>`${mmss(e.t)} ${e.msg}`.slice(0,90));
  link.r.presence({role:'trainee',key:myKey,nick:myNick,sc:ctx.sc.id,title:String(ctx.sc.title).slice(0,40),t:Math.round(ctx.sim.t),paused:!!ctx.sim.paused,done:!!ctx.done,
    v:{hr:m?m.hr:Math.round(p.hr),bp:m?m.bp:`${p.sbp}/${p.dbp}`,sp:m?m.sp:Math.round(p.spo2),rr:m?m.rr:Math.round(p.rr)},
    got:ctx.marks.size,tot:(ctx.sc.steps||[]).length,ded:ctx.deds.reduce((a,x)=>a+x.pts,0),ev,tr:TR.filter(x=>{try{return x.ok(ctx)}catch(e){return false}}).map(x=>x.k)}).catch(()=>{});
},1500);
window.addEventListener('dojo:leave',()=>{if(link){try{link.r.presence({role:'trainee',key:myKey,nick:myNick,sc:null,title:'（一覧を見ています）',t:0,ev:[],tr:[]})}catch(e){}link.ctx=null}});
// runScenario から呼ばれる
D.instHook=(ctx,node)=>{
  const more=node.querySelector('.c-more');if(!more)return;
  const b=el('<button class="btn b-inst" type="button">指導者とつなぐ</button>');more.insertBefore(b,more.querySelector('.b-fin'));
  if(link)link.ctx=ctx;paintBadge(node);
  b.addEventListener('click',async()=>{if(link){if(confirm(`部屋 ${link.code} との接続を切りますか？`))leaveLink();return}const was=ctx.sim.paused;ctx.sim.paused=true;await connect(ctx,node);if(link)link.ctx=ctx;ctx.sim.paused=was});
};

/* ---------- 成績を db に保存 ---------- */
let dbWarned=false;
D.shareScore=async(sc,score,pass)=>{
  try{
    const [db,user]=await Promise.all([cap('db'),cap('user')]);if(!db||!user)return;
    const id=await user.id();if(!id)return;
    const ref=db.doc('scores/'+id);const snap=await ref.get();const cur=snap.exists?JSON.parse(JSON.stringify(snap.data())):{uid:id,res:{}};
    const r=cur.res||{};const o=r[sc.id]||{};const d=new Date().toISOString().slice(0,10);
    r[sc.id]={title:String(sc.title).slice(0,40),best:Math.max(o.best??0,score),last:score,pass:!!(pass||o.pass),n:(o.n||0)+1,date:d};
    await ref.set({uid:id,res:r,updated:new Date().toISOString()});
  }catch(e){if(!dbWarned){dbWarned=true;console.warn('成績を共有できませんでした',e)}}
};

/* ---------- 指導者の画面 ---------- */
// 一般公開版だけ：参加用の URL を QR コードにする（アーティファクトの中の URL は他の端末から開けないので出さない）
let qrP=null;
function loadQR(){if(window.qrcode)return Promise.resolve();if(qrP)return qrP;qrP=new Promise((ok,ng)=>{const t=document.createElement('script');t.src='js/vendor/qrcode.js';t.onload=ok;t.onerror=ng;document.head.appendChild(t)});return qrP}
function paintQR(body,code){
  const box=$('.iqr',body);if(!box||!SELF)return;
  const url=location.origin+location.pathname+'#join-'+code;
  loadQR().then(()=>{const q=window.qrcode(0,'M');q.addData(url);q.make();
    box.innerHTML=q.createSvgTag({cellSize:5,margin:2,scalable:true})+`<a class="note iqr-u" href="${esc(url)}">${esc(url.replace(/^https?:\/\//,''))}</a>`}).catch(()=>{box.hidden=true});
}

/* ---------- 参加用の URL（#join-1234）：開くとその部屋に入り、トップへ ---------- */
D.register({id:'join',name:'指導者とつなぐ',enter(app,sub){
  const n=el(`<section class="band"><div class="mhead"><h1>指導者とつなぐ</h1></div><p class="j-st">部屋 ${esc(sub)} につないでいます…</p><p class="j-act"></p></section>`);
  app.appendChild(n);
  joinCode(sub).then(ok=>{
    if(ok){location.replace('#home');return}
    $('.j-st',n).textContent=SELF?'つなぐには Google でのログインが必要です。ログインすると、そのまま部屋に入ります。':'部屋に入れませんでした。';
    $('.j-act',n).innerHTML=SELF&&window.DojoAuth?'<button class="btn pri" type="button" data-login>Google でログイン</button> <a class="btn" href="#home">トップへ</a>':'<a class="btn" href="#home">トップへ</a>';
    const lb=$('[data-login]',n);if(lb)lb.addEventListener('click',()=>window.DojoAuth.signIn());
  });
}});

D.register({id:'inst',name:'指導者モード',enter(app,sub){
  const n=el(`<section class="band"><div class="mhead"><h1>指導者モード</h1></div>
    <nav class="tabs"><a href="#inst" ${sub!=='scores'?'aria-current="page"':''}>シミュレーションを動かす</a><a href="#inst-scores" ${sub==='scores'?'aria-current="page"':''}>研修医の成績</a></nav>
    <div class="ibody" style="margin-top:18px"></div></section>`);
  app.appendChild(n);const body=$('.ibody',n);
  if(sub==='scores'){scoresView(body);return null}
  return liveView(body);
}});
async function liveView(body){
  body.innerHTML=`<div class="card irow"><div><div class="note">部屋コード</div><div class="icode">----</div><p class="note i-how">研修医は、トップの「指導者とつなぐ」にこのコードを入れます${SELF?'。スマホのカメラで右の QR コードを読み取っても入れます':''}。</p></div><div class="iqr" ${SELF?'':'hidden'}></div>
    <div class="row"><button class="btn b-new" type="button">コードを変える</button><span class="pill i-st">準備中</span></div></div>
    <p class="note i-perm" hidden></p><div class="itr"></div><p class="note i-empty">研修医がつながると、ここに表示されます。</p>`;
  const room=await cap('room'),user=await cap('user');
  if(!room){$('.i-st',body).textContent='この画面では使えません';$('.i-perm',body).hidden=false;$('.i-perm',body).textContent=SELF?'右上のボタンからログインすると使えます。':'指導者モードは、共有された医療機器道場のページで使えます。';return null}
  const canSend=user?await user.canEdit().catch(()=>null):null;
  if(canSend===false){const p=$('.i-perm',body);p.hidden=false;p.textContent=SELF?'指導者として登録された人だけが、研修医の端末にトラブルを送れます。状態を見ることはできます。':'このページを編集できる人（Editor 以上）だけが、研修医の端末にトラブルを送れます。状態を見ることはできます。'}
  let r=null,code=store.get('instCode',0)||Math.floor(1000+Math.random()*9000),off=null;
  const open=async()=>{if(r){try{off&&off();await r.leave()}catch(e){}}store.set('instCode',code);$('.icode',body).textContent=code;paintQR(body,code);$('.i-st',body).textContent='接続中…';
    try{r=await room.join('kiki-'+code)}catch(e){$('.i-st',body).textContent='部屋を開けませんでした';return}
    $('.i-st',body).textContent='待っています';r.presence({role:'inst'}).catch(()=>{});off=r.onPeers(ch=>paint(ch.peers))};
  const send=d=>{if(!r)return;r.emit('cmd',d).catch(e=>toast(e&&e.code==='not_permitted'?(SELF?'送る権限がありません（指導者として登録が必要）':'送る権限がありません（Editor 以上）'):'送れませんでした'))};
  const cards={};
  function paint(peers){
    const ts=peers.filter(p=>!p.sameTab&&p.presence&&p.presence.role==='trainee');$('.i-empty',body).hidden=ts.length>0;$('.i-st',body).textContent=ts.length?`研修医 ${ts.length} 人`:'待っています';
    const box=$('.itr',body),keys=new Set();
    ts.forEach(p=>{const s=p.presence,k=String(s.key||p.peer);keys.add(k);let c=cards[k];
      if(!c){c=cards[k]=el(`<div class="card icard"><div class="ih"><b class="i-nm">研修医</b><span class="i-sc"></span><span class="pill i-t"></span></div>
        <div class="ivit"></div><div class="i-prog note"></div><ol class="i-ev"></ol>
        <details open><summary>トラブルを起こす</summary><div class="ctl i-tr"></div></details>
        <details><summary>バイタルを変える</summary><div class="ctl">${VIT.map(([f,v,l])=>`<button class="chip" type="button" data-f="${f}" data-v="${v}">${l}</button>`).join('')}<button class="chip" type="button" data-reset>元に戻す</button></div></details>
        <div class="row i-msg"><input class="i-txt" type="text" maxlength="100" placeholder="看護師・上級医からの連絡、またはヒント"><button class="btn" type="button" data-call>連絡として送る</button><button class="btn" type="button" data-hint>ヒントとして送る</button><button class="btn" type="button" data-pause>一時停止</button></div></div>`);
        box.appendChild(c);
        c.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
          if(b.dataset.tr)send({to:k,type:'tr',k:b.dataset.tr});
          if(b.dataset.f)send({to:k,type:'vit',f:b.dataset.f,v:+b.dataset.v});
          if(b.hasAttribute('data-reset'))send({to:k,type:'reset'});
          if(b.hasAttribute('data-call')||b.hasAttribute('data-hint')){const t=$('.i-txt',c).value.trim();if(!t)return;send({to:k,type:b.hasAttribute('data-call')?'call':'hint',text:t});$('.i-txt',c).value=''}
          if(b.hasAttribute('data-pause'))send({to:k,type:'pause',on:!c._paused})});
      }
      {const nk=ANIMALS.includes(s.nick)?s.nick:'研修医',dup=ts.filter(q=>q.presence&&q.presence.nick===s.nick).length>1;$('.i-nm',c).textContent=dup?nk+'（'+k.slice(0,3)+'）':nk}
      c._paused=!!s.paused;
      $('.i-sc',c).textContent=s.title||'';$('.i-t',c).textContent=s.sc?`${mmss(s.t||0)}${s.paused?'・停止中':''}${s.done?'・終了':''}`:'一覧';
      const v=s.v||{};$('.ivit',c).innerHTML=s.sc?`<span class="hr">HR <b>${esc(v.hr)}</b></span><span class="bp">BP <b>${esc(v.bp)}</b></span><span class="sp">SpO₂ <b>${esc(v.sp)}</b></span><span class="rr">RR <b>${esc(v.rr)}</b></span>`:'';
      $('.i-prog',c).textContent=s.sc?`課題 ${+s.got||0}/${+s.tot||0}　減点 ${+s.ded||0}`:'';
      $('.i-ev',c).innerHTML=(Array.isArray(s.ev)?s.ev:[]).slice().reverse().map(x=>`<li>${esc(x)}</li>`).join('');
      const trs=Array.isArray(s.tr)?s.tr:[];$('.i-tr',c).innerHTML=trs.length?TR.filter(t=>trs.includes(t.k)).map(t=>`<button class="chip" type="button" data-tr="${t.k}">${esc(t.l)}</button>`).join(''):'<span class="note">このシナリオで起こせるトラブルはありません</span>';
      $('[data-pause]',c).textContent=s.paused?'再開':'一時停止';
    });
    Object.keys(cards).forEach(k=>{if(!keys.has(k)){cards[k].remove();delete cards[k]}});
  }
  $('.b-new',body).addEventListener('click',()=>{code=Math.floor(1000+Math.random()*9000);open()});
  open();
  return{leave(){try{off&&off();r&&r.leave()}catch(e){}}};
}
async function scoresView(body){
  body.innerHTML='<p class="note">読み込み中…</p>';
  const [db,user]=await Promise.all([cap('db'),cap('user')]);
  if(!db){body.innerHTML=SELF?'<p class="note">Google でログインすると使えます（研修医の成績を見られるのは指導者だけです）。</p>':'<p class="note">成績の一覧は、共有された医療機器道場のページで使えます。</p>';return}
  const t=setTimeout(()=>{body.innerHTML='<p class="note">成績を読み込めませんでした（時間切れ）。</p>'},10000);
  let snap;try{snap=await db.collection('scores').get()}catch(e){clearTimeout(t);body.innerHTML='<p class="note">成績を読み込めませんでした。</p>';return}clearTimeout(t);
  const rows=snap.docs.map(d=>d.data()).filter(x=>x&&x.res);
  if(!rows.length){body.innerHTML=SELF?'<p class="note">まだ成績がありません。研修医が Google でログインしてシナリオを終えると、ここに集まります。指導者でない人には、他の人の成績は表示されません。</p>':'<p class="note">まだ成績がありません。研修医が Contributor 以上の権限でシナリオを終えると、ここに集まります（閲覧だけの権限では保存されません）。</p>';return}
  const ids=rows.map(r=>r.uid).filter(Boolean);let ps={};try{ps=user?await user.profiles(ids):{}}catch(e){}
  const dan=['dan1','dan2','dan3','dan4','dan5','dan6','dan7','dan8','dan9','dan10'];
  body.innerHTML=`<p class="note">合格（60点以上）のシナリオ数と、合格した最高段位。研修医ごとの詳しい結果は名前を押して開きます。</p>
    <div class="card" style="overflow-x:auto"><table><thead><tr><th>研修医</th><th style="text-align:end">合格したシナリオ</th><th>最高段位</th><th>最終</th></tr></thead><tbody>${rows.map((r,i)=>{
      const res=r.res,ks=Object.keys(res),pass=ks.filter(k=>!/^dan/.test(k)&&res[k].pass).length,tot=ks.filter(k=>!/^dan/.test(k)).length;
      const top=dan.filter(k=>res[k]&&res[k].pass).pop();const nm=(ps[r.uid]&&ps[r.uid].name)||'研修医';
      return `<tr><td><details><summary>${esc(nm)}</summary><ul class="rl">${ks.sort().map(k=>`<li class="${res[k].pass?'ok':'ng'}">${esc(MODNAME[modOf(k)]||'')}・${esc(res[k].title)}：最高 ${+res[k].best||0} 点（${+res[k].n||0} 回）</li>`).join('')}</ul></details></td>
        <td style="text-align:end">${pass}/${tot}</td><td>${top?esc(top.replace('dan','')+'段'):'—'}</td><td>${esc(String(r.updated||'').slice(0,10))}</td></tr>`}).join('')}</tbody></table></div>`;
}
})();
