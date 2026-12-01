/* 医療機器道場 — 胸腔ドレーン モジュール（水封式3連ボトル） */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,toast,clamp}=D;const U=D.ui;

/* ================= モデル ================= */
/* dr：ドレーン回路の状態　pl：胸腔の状態（教育用の簡略モデル） */
function newDrain(o={}){return Object.assign({seal:2,sucWater:15,wall:{on:true,kpa:-2},sucConn:true,clamp:false,bag:'low',kink:false,kinkSeen:false,loop:false,disc:false,coll:0,fluid:'serous',fluct:0,bub:0,sucApplied:0,backflow:false,cough:0},o)}
function newPleura(o={}){return Object.assign({V:0,leak:0,heal:0,F:0,bleed:0,airOut:0,baseShunt:.05,map0:82,hr0:92,rr0:18,fio2:.35,F0:0},o)}
function sysTick(dr,pl,p,dt){
  const patent=!dr.clamp&&!dr.kink&&!dr.disc&&!dr.clampAt,sealed=dr.seal>=1.5;
  const wallCm=dr.wall.on&&dr.sucConn?Math.abs(dr.wall.kpa)*10.2:0;
  const suc=wallCm>0?(dr.sucWater>0?Math.min(wallCm,dr.sucWater):wallCm):0;
  dr.sucApplied=suc;dr.wallCm=wallCm;
  dr.bub=wallCm>0&&dr.sucWater>0?clamp((wallCm-dr.sucWater)/40,0,1.5):0;
  if(dr.bub>1)dr.sucWater=Math.max(0,dr.sucWater-dr.bub*.25*dt/60);
  // 空気
  let inflow=pl.leak;
  if(dr.disc)inflow+=300;
  if(patent&&!sealed)inflow+=400;
  // 抜ける量：肺からのリークはそのまま出ていき、たまった空気は肺が膨らむのに合わせて少しずつ抜ける
  // （たまった分の時定数：吸引あり 約3分、水封のみ 約6分。気胸 1.5 L なら吸引で 10分前後、水封で 20分前後でほぼ抜ける）
  const cap=patent&&sealed?(suc>0?700:400):0;
  const out=cap?Math.min(cap,Math.min(inflow,cap)+pl.V*(suc>0?1/3:1/6)):0;
  pl.V=Math.max(0,pl.V+(inflow-out)*dt/60);if(pl.V<2&&inflow<1)pl.V=0;pl.airOut=out;
  const cl=dr.cLeak>0&&sealed&&(!dr.clampAt||dr.clampAt==='A')?dr.cLeak:0;pl.sealAir=out+cl;
  if(pl.heal)pl.leak*=Math.exp(-dt/pl.heal);
  // 液体
  pl.F+=pl.bleed*dt/3600;
  const fac=patent&&sealed?(dr.bag==='low'?1:dr.bag==='bed'?.35:0)*(dr.loop?.25:1):0;
  const d=pl.F*(1-Math.exp(-dt/150))*fac;pl.F-=d;dr.coll+=d;
  dr.backflow=false;
  if(dr.bag==='high'&&!dr.clamp&&!dr.kink&&dr.coll>0){const b=Math.min(dr.coll,4*dt);dr.coll-=b;pl.F+=b;dr.backflow=true}
  // 呼吸性移動
  dr.fluct=patent&&sealed&&!dr.clampAt?(1.2+4*Math.min(1,pl.V/600))*(suc>0?.7:1):0;
  if(dr.cough>0)dr.cough=Math.max(0,dr.cough-dt);
  // 患者への影響
  const col=clamp(pl.V/2500,0,1),ten=clamp((pl.V-1300)/900,0,1),lost=Math.max(0,dr.coll+pl.F-pl.F0);
  pl.tension=ten;
  p.resp.shunt=pl.baseShunt+.5*col+.15*clamp(pl.F/1500,0,1);
  p.resp.rrBase=pl.rr0+10*col+8*ten;
  p.baseMap=pl.map0-50*ten-lost/40;
  p.baseHr=pl.hr0+40*ten+lost/25;
  p.fio2=pl.fio2;
}
const leakClass=pl=>{const a=pl.sealAir??pl.airOut;return a>=150?'cont':a>=8?'exp':'none'};
const LEAK_TXT={none:'なし',exp:'呼気時・咳のときだけ',cont:'持続的（吸気・呼気とも）'};

/* ================= 描画 ================= */
// 3連ボトル本体（静的描画にも使う）
function unitSvg(dr,pl,rr,u){
  const per=(60/Math.max(8,rr)).toFixed(2);
  const lc=pl?leakClass(pl):'none';
  let g=`<defs><linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#eef4f8"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#e3ebf1"/></linearGradient></defs>
    <rect x="18" y="44" width="384" height="376" rx="18" fill="#c7cfd6"/>
    <rect x="18" y="40" width="384" height="374" rx="18" fill="url(#${u}p)" stroke="#9aa8b3" stroke-width="2"/>
    <rect x="40" y="414" width="60" height="16" rx="4" fill="#9aa8b3"/><rect x="320" y="414" width="60" height="16" rx="4" fill="#9aa8b3"/>`;
  // 吸引圧制御室
  const sx=34,sw=78,top=96,bot=392,cm=10.2;
  g+=`<text x="${sx+sw/2}" y="72" text-anchor="middle" font-size="12" font-weight="700" fill="#2c3740">吸引圧制御室</text>
    <rect x="${sx}" y="${top}" width="${sw}" height="${bot-top}" rx="6" fill="#ffffff" stroke="#8a9aa6"/>`;
  const wy=bot-dr.sucWater*cm;
  if(dr.sucWater>0)g+=`<rect x="${sx+1}" y="${wy}" width="${sw-2}" height="${bot-wy}" fill="#9dc8ee" opacity=".85"/>`;
  for(let v=0;v<=25;v+=5)g+=`<path d="M${sx} ${bot-v*cm}h10" stroke="#3d4a55"/><text x="${sx+13}" y="${bot-v*cm+4}" font-size="10" fill="#3d4a55">${v}</text>`;
  g+=`<rect x="${sx+sw/2+6}" y="${top-20}" width="8" height="${bot-top+10}" fill="#e5edf2" stroke="#8a9aa6"/>`;
  if(dr.bub>0&&dr.sucWater>0){const nb=dr.bub>1?9:dr.bub>.4?5:3,dur=dr.bub>1?.45:1.1;
    for(let i=0;i<nb;i++)g+=`<circle cx="${sx+sw/2+10+(i%3-1)*6}" cy="${bot-4}" r="${dr.bub>1?4:3}" fill="#fff" stroke="#6fa3cf"><animate attributeName="cy" values="${bot-4};${wy+4}" dur="${dur}s" begin="${(i*dur/nb).toFixed(2)}s" repeatCount="indefinite"/></circle>`}
  g+=`<text x="${sx+sw/2}" y="${bot+16}" text-anchor="middle" font-size="10" fill="#3d4a55">cmH₂O</text>`;
  // 水封室（U字管）
  const wx=124,ww=78,ny=bot,base=bot-10;
  g+=`<text x="${wx+ww/2}" y="72" text-anchor="middle" font-size="12" font-weight="700" fill="#2c3740">水封室</text>
    <rect x="${wx}" y="${top}" width="34" height="${bot-top}" rx="6" fill="#ffffff" stroke="#8a9aa6"/>
    <rect x="${wx+46}" y="${top+60}" width="26" height="${bot-top-60}" rx="5" fill="#ffffff" stroke="#8a9aa6"/>
    <path d="M${wx+17} ${bot}v8h42v-8" fill="none" stroke="#8a9aa6" stroke-width="2"/>`;
  for(let v=0;v<=10;v+=1)g+=`<path d="M${wx+72} ${base-v*14}h6" stroke="#3d4a55"/>${v%2?'':`<text x="${wx+80}" y="${base-v*14+4}" font-size="9" fill="#3d4a55">${v}</text>`}`;
  if(dr.seal>0){
    const h=dr.seal*14,yN=base-h,amp=(dr.fluct*7).toFixed(1);
    g+=`<rect x="${wx+1}" y="${bot-h-4}" width="32" height="${h+4}" fill="#9dc8ee" opacity=".85"/>`;
    g+=`<rect x="${wx+47}" y="${yN}" width="24" height="${bot-yN}" fill="#9dc8ee" opacity=".85">${dr.fluct>.3?`<animate attributeName="y" values="${yN};${yN-amp};${yN}" dur="${per}s" repeatCount="indefinite"/><animate attributeName="height" values="${bot-yN};${bot-yN+ +amp};${bot-yN}" dur="${per}s" repeatCount="indefinite"/>`:''}</rect>`;
    // エアリークの気泡
    const show=lc!=='none'||dr.cough>0;
    if(show&&(dr.fluct>0||(pl&&pl.sealAir>0))){
      const cont=lc==='cont',n=cont?6:4;
      for(let i=0;i<n;i++){const d=cont?.5:+per;
        g+=`<circle cx="${wx+12+(i%2)*9}" cy="${bot-2}" r="3.5" fill="#fff" stroke="#6fa3cf" ${cont||dr.cough>0?'':'opacity="0"'}>
          <animate attributeName="cy" values="${bot-2};${bot-h-2}" dur="${cont||dr.cough>0?.5:d}s" begin="${(i*.12).toFixed(2)}s" repeatCount="indefinite"/>
          ${cont||dr.cough>0?'':`<animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;.5;.55;.95;1" dur="${per}s" repeatCount="indefinite"/>`}</circle>`}
    }
  }else g+=`<text x="${wx+17}" y="${bot-14}" text-anchor="middle" font-size="11" font-weight="700" fill="#c2401b">空</text>`;
  g+=`<text x="${wx+ww/2}" y="${bot+16}" text-anchor="middle" font-size="10" fill="#3d4a55">2 cm の線</text><path d="M${wx} ${base-2*14}h34" stroke="#2f8f4e" stroke-dasharray="3 2"/>`;
  // 排液室（3列）
  const cx0=216,cw=54,gap=8,colH=bot-top;
  const cols=[[0,500],[500,1500],[1500,2500]];
  const fcol=dr.fluid==='blood'?'#a3262a':'#e9c86a';
  g+=`<text x="${cx0+(cw*3+gap*2)/2}" y="72" text-anchor="middle" font-size="12" font-weight="700" fill="#2c3740">排液室（mL）</text>`;
  cols.forEach(([a,b],i)=>{
    const x=cx0+i*(cw+gap);
    g+=`<rect x="${x}" y="${top}" width="${cw}" height="${colH}" rx="5" fill="#ffffff" stroke="#8a9aa6"/>`;
    const v=clamp(dr.coll-a,0,b-a),h=v/(b-a)*colH;
    if(h>0)g+=`<rect x="${x+1}" y="${bot-h}" width="${cw-2}" height="${h}" fill="${fcol}" opacity=".85"/>`;
    const step=i===0?50:100;
    for(let m=a+step;m<=b;m+=step){const y=bot-(m-a)/(b-a)*colH,big=m%(i===0?100:500)===0;
      g+=`<path d="M${x} ${y}h${big?14:8}" stroke="#3d4a55"/>${big?`<text x="${x+16}" y="${y+4}" font-size="9" fill="#3d4a55">${m}</text>`:''}`}
  });
  // 上部のポート
  g+=`<rect x="64" y="22" width="18" height="22" rx="3" fill="#c7cfd6" stroke="#8a9aa6"/><text x="73" y="16" text-anchor="middle" font-size="10" fill="#3d4a55">吸引ポート</text>
    <rect x="360" y="22" width="20" height="22" rx="3" fill="#c7cfd6" stroke="#8a9aa6"/><text x="370" y="16" text-anchor="middle" font-size="10" fill="#3d4a55">患者側</text>`;
  return g;
}
function renderUnit(dr,pl,p,opt={}){
  const u='d'+U.uid();
  const n=el(`<div class="dev dr-u">
    <div class="dev-cap"><b>胸腔ドレーンバッグ</b><span>水封式・3連ボトル型</span></div>
    <svg class="devsvg" viewBox="0 0 420 440" role="img" aria-label="胸腔ドレーンバッグ"><g class="un"></g></svg>
    <div class="ctl">
      <button class="chip c-seal" type="button"></button>
      <label class="chip">制御室の水<select class="c-sw">${[0,10,15,20,25].map(v=>`<option value="${v}">${v} cm</option>`).join('')}</select></label>
      <label class="chip">バッグの位置<select class="c-bag"><option value="low">胸より低い（床・ベッド柵の下）</option><option value="bed">ベッドの上（胸と同じ高さ）</option><option value="high">胸より高い</option></select></label>
      ${opt.noCough?'':'<button class="chip c-cough" type="button">咳をしてもらう</button>'}
      ${opt.onEval?'<button class="chip c-eval" type="button">水封室を評価する</button>':''}</div>
    <p class="flowtxt dr-note"></p>
    <div class="warnbar w-bf">逆流：バッグが胸より高く、排液が胸腔へ戻っています</div></div>`);
  const svg=$('svg',n);
  $('.c-seal',n).addEventListener('click',()=>{if(dr.seal>=1.5){toast('水封室は 2 cm まで注水済みです');return}dr.seal=2;opt.onChange&&opt.onChange('seal',dr.seal)});
  $('.c-sw',n).addEventListener('change',e=>{dr.sucWater=+e.target.value;opt.onChange&&opt.onChange('sucWater',dr.sucWater)});
  $('.c-bag',n).addEventListener('change',e=>{dr.bag=e.target.value;opt.onChange&&opt.onChange('bag',dr.bag)});
  const cb=$('.c-cough',n);cb&&cb.addEventListener('click',()=>{dr.cough=8;opt.onChange&&opt.onChange('cough',leakClass(pl))});
  const ev=$('.c-eval',n);ev&&ev.addEventListener('click',()=>opt.onEval());
  let sig='';
  function update(){
    const s=[Math.round(dr.sucWater*2),dr.seal,Math.round(dr.bub*4),Math.round(dr.fluct*2),leakClass(pl),dr.cough>0,Math.round(dr.coll/5),dr.fluid,Math.round(p.rr/3)].join('|');
    if(s!==sig){sig=s;$('.un',svg).innerHTML=unitSvg(dr,pl,p.rr,u)}
    $('.c-seal',n).textContent=dr.seal>=1.5?'水封室：2 cm まで注水済み':'水封室に滅菌水を入れる（2 cm）';
    $('.c-seal',n).classList.toggle('bad',dr.seal<1.5);
    const sw=$('.c-sw',n);const sv=[0,10,15,20,25].reduce((a,b)=>Math.abs(b-dr.sucWater)<Math.abs(a-dr.sucWater)?b:a);if(+sw.value!==sv)sw.value=String(sv);
    const bg=$('.c-bag',n);if(bg.value!==dr.bag)bg.value=dr.bag;
    $('.dr-note',n).textContent=`制御室の水 ${fmt(dr.sucWater,1)} cm／壁の吸引 ${dr.wallCm>0?`${dr.wall.kpa} kPa`:'なし'}`+(dr.wallCm>0&&dr.sucWater>0?(dr.bub<=0?'（気泡なし＝吸引が弱い）':dr.bub>1?'（激しい気泡＝強すぎ、水が蒸発する）':'（穏やかな気泡）'):dr.wallCm>0?'（制御室が空：壁の吸引圧がそのまま胸腔にかかる）':'（水封のみ）')+`　排液 ${Math.round(dr.coll)} mL`;
    $('.w-bf',n).classList.toggle('show',dr.backflow);
  }
  // 吸引が強すぎるときの制御室のボコボコと、接続外れのシュー
  const va=D.snd&&D.snd.voice('dra'+U.uid(),n),vb=D.snd&&D.snd.voice('drb'+U.uid(),n);
  const up0=update;update=r=>{up0(r);if(!va)return;const lc=leakClass(pl);
    // 泡の音は、吸引が明らかに強すぎるとき（制御室が激しく泡立つ＝bub>1）だけ
    va.set({hiss:dr.disc?.02:0,freq:5200,q:.6,bub:dr.bub>1?10+(dr.bub-1)*40:0,size:.4,bvol:.035});
    vb.set({})};
  update();return{node:n,update};
}
// 壁の低圧持続吸引
function renderWallSuc(dr,opt={}){
  const n=el(`<div class="dev dr-w">
    <div class="dev-cap"><b>壁の吸引</b><span>低圧持続吸引器</span></div>
    <svg class="devsvg" viewBox="0 0 200 250" role="img" aria-label="壁の吸引器"><g class="ws"></g></svg>
    <div class="ctl"><button class="chip c-on" type="button"></button><button class="chip" type="button" data-k="1">弱く</button><button class="chip" type="button" data-k="-1">強く</button>
      <button class="chip c-con" type="button"></button></div></div>`);
  const svg=$('svg',n);
  $('.c-on',n).addEventListener('click',()=>{dr.wall.on=!dr.wall.on;opt.onChange&&opt.onChange('wallon',dr.wall.on)});
  $$('[data-k]',n).forEach(b=>b.addEventListener('click',()=>{dr.wall.kpa=clamp(dr.wall.kpa+(+b.dataset.k),-15,0);opt.onChange&&opt.onChange('kpa',dr.wall.kpa)}));
  $('.c-con',n).addEventListener('click',()=>{dr.sucConn=!dr.sucConn;opt.onChange&&opt.onChange('sucConn',dr.sucConn)});
  let sig='';
  function update(){
    const s=[dr.wall.on,dr.wall.kpa,dr.sucConn].join('|');
    if(s!==sig){sig=s;
      const k=dr.wall.on?dr.wall.kpa:0,ang=-120+(-k)/15*240;
      let g=`<rect x="8" y="6" width="184" height="238" rx="12" fill="#e7e3da" stroke="#cbc6bb"/>
        <circle cx="100" cy="36" r="22" fill="#1f2326" stroke="#000" stroke-width="2"/><circle cx="100" cy="36" r="9" fill="#9aa1a8"/><text x="138" y="40" font-size="12" font-weight="700" fill="#1f2326">吸引</text>
        <rect x="92" y="58" width="16" height="14" fill="#9aa1a8"/><circle cx="100" cy="112" r="40" fill="#fbfbf8" stroke="#7d868d" stroke-width="4"/>`;
      for(let v=0;v<=15;v+=5){const a=(-120+v/15*240)*Math.PI/180;g+=`<path d="M${100+Math.sin(a)*28} ${112-Math.cos(a)*28}L${100+Math.sin(a)*36} ${112-Math.cos(a)*36}" stroke="#2c3740" stroke-width="2"/><text x="${100+Math.sin(a)*19}" y="${116-Math.cos(a)*19}" text-anchor="middle" font-size="9" fill="#2c3740">${v?'−'+v:0}</text>`}
      g+=`<g transform="rotate(${ang} 100 112)"><path d="M100 112V80" stroke="#c2401b" stroke-width="3"/></g><circle cx="100" cy="112" r="4" fill="#333"/><text x="100" y="140" text-anchor="middle" font-size="9" fill="#6b7068">kPa</text>
        <rect x="78" y="156" width="44" height="14" rx="5" fill="${dr.wall.on?'#2a9a58':'#5c6268'}"/><text x="100" y="167" text-anchor="middle" font-size="9" fill="#fff">${dr.wall.on?'ON':'OFF'}</text>
        <rect x="70" y="178" width="60" height="52" rx="8" fill="#eef6fb" stroke="#8fa3b3"/><text x="100" y="208" text-anchor="middle" font-size="10" fill="#3d4a55">トラップ</text>`;
      if(dr.sucConn)g+=`<path d="M130 200H190" stroke="#6f7a83" stroke-width="7"/><path d="M130 200H190" stroke="#c9d1d7" stroke-width="4"/>`;
      $('.ws',svg).innerHTML=g;
    }
    $('.c-on',n).textContent=dr.wall.on?'吸引：ON（止める）':'吸引：OFF（始める）';$('.c-on',n).setAttribute('aria-pressed',dr.wall.on);
    $('.c-con',n).textContent=dr.sucConn?'ドレーンバッグに接続中（外す）':'ドレーンバッグにつなぐ';$('.c-con',n).setAttribute('aria-pressed',dr.sucConn);
  }
  update();return{node:n,update};
}
// 胸部とドレーンチューブ
function renderChest(dr,pl,p,opt={}){
  const n=el(`<div class="dev dr-c">
    <div class="dev-cap"><b>患者</b><span>${esc(p.label)}　左胸腔ドレーン（第5肋間・中腋窩線）</span></div>
    <svg class="devsvg" viewBox="0 0 380 300" role="group" aria-label="患者の胸部とドレーンチューブ"><g class="ch"></g></svg>
    <div class="ctl">
      <button class="chip c-clamp" type="button"></button>
      <button class="chip c-trace" type="button">チューブを患者側からたどる</button>
      <button class="chip c-fix" type="button" hidden>屈曲を直す</button>
      <button class="chip c-loop" type="button" hidden>たるみ（ループ）を直す</button>
      <button class="chip c-disc" type="button" hidden>接続部をつなぎ直す</button>
      ${opt.milk?'<button class="chip c-milk" type="button">ミルキングする</button>':''}</div></div>`);
  const svg=$('svg',n);
  U.wireSvg(svg,{clamp:()=>{dr.clamp=!dr.clamp;opt.onChange&&opt.onChange('clamp',dr.clamp)}});
  $('.c-clamp',n).addEventListener('click',()=>{dr.clamp=!dr.clamp;opt.onChange&&opt.onChange('clamp',dr.clamp)});
  $('.c-trace',n).addEventListener('click',()=>{
    const found=[];if(dr.kink){dr.kinkSeen=true;found.push('患者の背中の下でチューブが折れ曲がっている')}
    if(dr.loop)found.push('ベッドの横でチューブがたるみ、排液がたまっている');if(dr.disc)found.push('接続部が外れている');if(dr.clamp)found.push('クランプが閉じている');
    toast(found.length?found.join('／'):'チューブに屈曲・たるみ・外れはありません');opt.onChange&&opt.onChange('trace',found)});
  $('.c-fix',n).addEventListener('click',()=>{dr.kink=false;dr.kinkSeen=false;opt.onChange&&opt.onChange('fix')});
  $('.c-loop',n).addEventListener('click',()=>{dr.loop=false;opt.onChange&&opt.onChange('loopfix')});
  $('.c-disc',n).addEventListener('click',()=>{dr.disc=false;opt.onChange&&opt.onChange('reconnect')});
  const mk=$('.c-milk',n);mk&&mk.addEventListener('click',()=>opt.onChange&&opt.onChange('milk'));
  let sig='';
  function update(){
    const per=(60/Math.max(8,p.rr)).toFixed(2),ten=pl.tension||0;
    const s=[dr.clamp,dr.kink&&dr.kinkSeen,dr.loop,dr.disc,Math.round(p.rr/3),dr.fluid,dr.coll>5,ten>.3].join('|');
    if(s!==sig){sig=s;
      const tc=dr.coll>5?(dr.fluid==='blood'?'#b23a3e':'#e2c26a'):'#cfd9e0';
      const sk='url(#chsk)',ln='#c4977a';
      let g=`<defs><linearGradient id="chsk" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#d6a685"/><stop offset=".16" stop-color="#e9c2a3"/><stop offset=".5" stop-color="#f4d8bf"/><stop offset=".84" stop-color="#e9c2a3"/><stop offset="1" stop-color="#d3a181"/></linearGradient>
          <linearGradient id="char" x1="0" x2="1" y1="1" y2="0"><stop offset="0" stop-color="#dcae8d"/><stop offset=".6" stop-color="#efcbad"/><stop offset="1" stop-color="#e2b696"/></linearGradient>
          <radialGradient id="chsh" cx=".5" cy=".42" r=".6"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#5a3a26" stop-opacity=".18"/></radialGradient>
          <pattern id="chgw" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#a9c8de"/><circle cx="3" cy="3" r="1.1" fill="#8fb3cd"/><circle cx="8" cy="8" r="1.1" fill="#8fb3cd"/></pattern></defs>
        <rect x="0" y="0" width="380" height="300" rx="10" fill="#dfe7ee"/>
        <path d="M0 40Q60 52 70 300M380 120Q330 150 336 300" stroke="#cfd9e2" stroke-width="2" fill="none"/>
        <ellipse cx="190" cy="2" rx="128" ry="34" fill="#f6f8fa" stroke="#d3dce4"/>
        <path d="M276 68C296 50 318 28 334 0H380V22C364 48 346 78 332 108C326 118 318 122 314 118Z" fill="url(#char)" stroke="${ln}" stroke-width="1.4"/>
        <path d="M300 96C310 104 318 112 322 122" stroke="${ln}" stroke-width="1.2" fill="none" opacity=".6"/>
        <path d="M104 72C72 78 48 108 42 160L34 300H74L80 180C82 146 88 116 100 98Z" fill="url(#char)" stroke="${ln}" stroke-width="1.4"/><path d="M60 140C64 170 66 200 66 230" stroke="#d6a685" stroke-width="1.2" fill="none" opacity=".6"/>
        <path d="M150 0C152 26 170 40 190 40C210 40 228 26 230 0Z" fill="#efcaab" stroke="${ln}" stroke-width="1.2"/>
        <path d="M164 34C166 50 163 60 154 68H226C217 60 214 50 216 34C206 40 174 40 164 34Z" fill="#e8bf9f" stroke="${ln}" stroke-width="1.2"/>
        <path d="M170 44C176 56 182 62 188 68M210 44C204 56 198 62 192 68" stroke="#d6a98a" stroke-width="1.4" fill="none"/>
        <g transform-origin="190 210"><animateTransform attributeName="transform" type="scale" values="1 1;1.012 1.018;1 1" dur="${per}s" repeatCount="indefinite"/>
        <path d="M108 70C134 62 162 64 190 66C218 64 248 62 286 72C304 80 312 98 314 118C318 152 314 192 308 232C304 262 302 282 302 300H80C80 282 78 262 74 232C68 192 64 152 68 118C70 98 84 80 108 70Z" fill="${sk}" stroke="${ln}" stroke-width="1.6"/>
        <path d="M108 70C134 62 162 64 190 66C218 64 248 62 286 72C304 80 312 98 314 118C318 152 314 192 308 232C304 262 302 282 302 300H80C80 282 78 262 74 232C68 192 64 152 68 118C70 98 84 80 108 70Z" fill="url(#chsh)"/>
        <path d="M120 84C142 77 162 86 182 82M198 82C218 86 238 77 260 84" stroke="#d2a283" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <path d="M184 82Q190 88 196 82" stroke="#c99878" stroke-width="1.6" fill="none"/>
        <path d="M190 92V196" stroke="#dcb093" stroke-width="1.4" opacity=".8"/>
        <path d="M108 150C128 172 160 174 182 160M198 160C220 174 252 172 272 150" stroke="#d6a688" stroke-width="2" fill="none" opacity=".75"/>
        <circle cx="146" cy="146" r="7.5" fill="#d9a084" opacity=".55"/><circle cx="146" cy="146" r="3.6" fill="#b97a63"/>
        <circle cx="234" cy="146" r="7.5" fill="#d9a084" opacity=".55"/><circle cx="234" cy="146" r="3.6" fill="#b97a63"/>
        <path d="M184 202C160 224 130 238 102 246M196 202C220 224 250 238 278 246" stroke="#d8aa8a" stroke-width="1.6" fill="none" opacity=".7"/>
        <path d="M74 262C130 252 250 252 306 262L308 300H76Z" fill="url(#chgw)" stroke="#7fa4bf" stroke-width="1.2"/>
        <path d="M74 262C130 252 250 252 306 262" stroke="#6f95b1" stroke-width="2" fill="none"/>
        </g>
        ${[[118,98],[262,98],[252,232]].map(([x,y],i)=>`<path d="M${x} ${y}Q${x-20} ${y-40} ${i?x+60:x-70} -4" stroke="${['#e9e9e9','#3a3a3a','#d94a4a'][i]}" stroke-width="1.3" fill="none" opacity=".6"/><circle cx="${x}" cy="${y}" r="8" fill="#fbfbfb" stroke="#c7cdd2"/><circle cx="${x}" cy="${y}" r="3.2" fill="#9aa3ab"/>`).join('')}
        ${ten>.3?`<text x="190" y="290" text-anchor="middle" font-size="12" font-weight="700" fill="#c2401b">左胸郭の動きが乏しい・頸静脈怒張</text>`:''}
        <g transform="rotate(-10 312 170)"><rect x="294" y="150" width="34" height="40" rx="5" fill="#ffffff" fill-opacity=".72" stroke="#b9c4cc"/><rect x="299" y="157" width="24" height="26" rx="3" fill="#f3efe4" stroke="#ddd5c2"/>
          <path d="M306 166l4 4M314 166l4 4" stroke="#5a6570" stroke-width="1.2"/></g>`;
      const path=dr.loop?'M320 172C346 178 362 206 360 236C356 270 312 266 320 300':'M320 172C346 178 362 206 360 236C358 262 356 282 358 300';
      g+=`<path d="${path}" fill="none" stroke="#8a9aa6" stroke-width="9" stroke-linecap="round"/><path d="${path}" fill="none" stroke="${tc}" stroke-width="5" stroke-linecap="round"/>`;
      if(dr.loop)g+=`<text x="210" y="272" font-size="11" fill="#a8681a">たるみに排液がたまる</text>`;
      if(dr.kink&&dr.kinkSeen)g+=`<path d="M346 262l16 -6 -14 -6 16 -6" stroke="#e4572e" stroke-width="5" fill="none"/><text x="290" y="250" font-size="12" font-weight="700" fill="#c2401b">屈曲</text>`;
      g+=U.btn('clamp',dr.clamp?'クランプを開ける':'クランプを閉じる',`<rect x="330" y="196" width="50" height="40" fill="transparent"/>
        <rect x="${dr.clamp?340:345}" y="${dr.clamp?206:210}" width="${dr.clamp?30:20}" height="${dr.clamp?14:8}" rx="4" fill="${dr.clamp?'#e4572e':'#2a9a58'}" stroke="#fff" stroke-width="2"/>
        <text x="364" y="${dr.clamp?200:206}" font-size="11" font-weight="700" fill="${dr.clamp?'#c2401b':'#1d7d46'}">${dr.clamp?'閉':'開'}</text>`);
      if(dr.disc)g+=`<rect x="346" y="280" width="16" height="10" fill="#f2f5f7" stroke="#8a9aa6"/><text x="236" y="284" font-size="12" font-weight="700" fill="#c2401b">接続部が外れている</text>`;
      $('.ch',svg).innerHTML=g;
    }
    $('.c-clamp',n).textContent=dr.clamp?'クランプ：閉（開ける）':'クランプ：開（閉じる）';$('.c-clamp',n).classList.toggle('bad',dr.clamp);
    $('.c-fix',n).hidden=!(dr.kink&&dr.kinkSeen);$('.c-loop',n).hidden=!dr.loop;$('.c-disc',n).hidden=!dr.disc;
  }
  update();return{node:n,update};
}
// 胸部X線（模式図）
function renderXray(pl,ctx,xo={}){
  const n=el(`<div class="dev dr-x"><div class="dev-cap"><b>胸部X線</b><span class="xr-t">未撮影</span></div>
    <div class="xr-box" style="position:relative;aspect-ratio:280/233;background:#000;border-radius:10px;overflow:hidden"><canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas>
      <p class="xr-msg" style="position:absolute;inset:0;margin:0;display:grid;place-items:center;color:#8a949c;font-size:13px">まだ撮影していません</p></div>
    <div class="ctl"><button class="btn b-xr" type="button">ポータブルで撮影する</button></div><p class="flowtxt xr-n"></p>
    <p class="note" style="margin:4px 0 0">BodyParts3D の人体モデルから作った仮想X線（DRR）です。</p></div>`);
  const cv=$('canvas',n),msg=$('.xr-msg',n),bt=$('.b-xr',n);
  bt.addEventListener('click',async()=>{
    const col=clamp(pl.V/2500,0,.9),fl=Math.max(0,pl.F),ten=pl.tension||0;
    bt.disabled=true;msg.hidden=false;msg.textContent=D.xray&&!D.xray.ready?'人体モデルを読み込み中…（初回のみ）':'撮影中…';
    try{await D.xray.render(cv,{col,fluid:fl,tube:xo.tube?xo.tube():true});D.xray.ready=true;msg.hidden=true}
    catch(e){msg.textContent='X線画像を作れませんでした';}
    bt.disabled=false;
    $('.xr-t',n).textContent=`撮影 ${D.mmss(ctx?ctx.t:0)}`;
    const txt=(col<.08?'左肺は再膨張している':col<.3?'左に軽度の気胸が残る':'左に中等度以上の気胸（肺紋理のない透過性亢進域）')+(fl>300?'・左胸腔に液体貯留（仰臥位のため左胸郭全体の透過性低下）':'')+(ten>.3?'・縦隔の右方偏位が疑われる（緊張性気胸）':'');
    $('.xr-n',n).textContent='所見：'+txt;
    ctx&&ctx.onXray&&ctx.onXray(col,fl/1800,ten,txt);
  });
  return n;
}
function evalModal(dr,pl){
  const truthF=dr.fluct>.5,truthL=leakClass(pl);window.__drEval=null;
  return D.modal({title:'水封室を評価する',html:`<p>水封室をよく見て選んでください。</p>
    <p><b>呼吸性移動</b></p><div class="opts ev-f"><button type="button" data-v="1">ある（呼吸に合わせて水面が上下する）</button><button type="button" data-v="0">ない</button></div>
    <p style="margin-top:12px"><b>エアリーク（気泡）</b></p><div class="opts ev-l">${Object.entries(LEAK_TXT).map(([k,v])=>`<button type="button" data-v="${k}">${v}</button>`).join('')}</div>`,
    actions:[{label:'キャンセル',value:null},{label:'回答する',primary:true,value:'ok'}]}).then(()=>{
      const r=window.__drEval||{};window.__drEval=null;
      return{f:r.f,l:r.l,okF:r.f===truthF,okL:r.l===truthL,truthF,truthL};
    });
}
// 評価ダイアログの選択を拾う
document.addEventListener('click',e=>{
  const b=e.target.closest('.ev-f [data-v],.ev-l [data-v]');if(!b)return;
  const box=b.parentElement;$$('button',box).forEach(x=>x.classList.toggle('right',x===b));
  window.__drEval=window.__drEval||{};
  if(box.classList.contains('ev-f'))window.__drEval.f=b.dataset.v==='1';else window.__drEval.l=b.dataset.v;
});

/* ================= 講義 ================= */
const FIG_UNIT=(()=>{const dr=newDrain({coll:320,bub:.3,fluct:2,sucWater:15,seal:2}),pl=newPleura({airOut:60});
  return `<svg class="fig" viewBox="0 0 420 440" role="img" aria-label="3連ボトル型ドレーンバッグの構造" style="max-height:360px">${unitSvg(dr,pl,16,'lf')}</svg>`})();
const LECTURE=[
{id:'d-struct',title:'3連ボトルのしくみ',html:`
  <p>胸腔ドレーンバッグは、もともと3本の瓶だった仕組みを1つにまとめたものです。患者側から順に、<b>排液室 → 水封室 → 吸引圧制御室</b>とつながっています。</p>${FIG_UNIT}
  <div class="key"><b>排液室</b>胸腔からの排液をためます。目盛りで量を読み、色と性状を記録します。</div>
  <div class="key"><b>水封室</b>2 cm の水が「一方弁」になります。胸腔の空気は出ていけますが、外の空気は入りません。<b>水がないと、吸気のたびに空気が胸腔へ入ります。</b></div>
  <div class="key"><b>吸引圧制御室</b>入れた<b>水の高さ（cm）が吸引圧（cmH₂O）</b>になります。壁の吸引は、制御室に穏やかな気泡が出る程度にします。</div>`,
 quiz:[{q:'吸引圧制御室に 15 cm まで水を入れ、壁の吸引で穏やかな気泡が出ている。胸腔にかかる吸引圧は？',o:['−15 cmH₂O','壁の吸引器の設定値','−2 cmH₂O','0'],a:0,ex:'水の高さが吸引圧を決めます。壁の吸引を強くしても、気泡が激しくなるだけです。'}]},
{id:'d-seal',title:'水封室の見かた',html:`
  <div class="key"><b>呼吸性移動</b>呼吸に合わせて水封室の水面が上下すること。自発呼吸では吸気で上がります。<b>ある＝チューブが胸腔とつながっている。</b></div>
  <p><b>呼吸性移動が消えたら</b>：チューブの閉塞（屈曲、体の下敷き、凝血塊）か、肺が完全に膨らんでチューブの先がふさがれた状態です。まず患者側からチューブをたどり、それでもわからなければX線で確認します。</p>
  <div class="key"><b>エアリーク</b>水封室に出る気泡。<br>・呼気時や咳のときだけ → 胸腔に残った空気や小さな肺の損傷<br>・吸気でも呼気でも持続的 → 大きな肺の損傷（気管支胸膜瘻）か、<b>回路のどこかからの空気の漏れ</b></div>
  <p>回路の漏れを疑ったら、患者側から順に短時間クランプして、気泡が止まる位置を探します（クランプは数秒にとどめる）。</p>`,
 quiz:[{q:'それまであった呼吸性移動が急に消え、SpO₂ が下がってきた。まずすべきことは？',o:['吸引圧を上げる','チューブを患者側からたどり、屈曲や閉塞を探す','クランプする','様子を見る'],a:1,ex:'閉塞すると、空気や液が胸腔にたまります。屈曲・下敷き・凝血塊をまず確認します。'}]},
{id:'d-suc',title:'吸引圧の設定',html:`
  <ul><li>吸引圧の指示は多くが −10〜−20 cmH₂O。吸引せず<b>水封のみ</b>で管理することもあります。</li>
  <li>制御室の水を指示の高さまで入れてから、壁の吸引を少しずつ強め、<b>制御室に穏やかな気泡が続く</b>ところで止めます。</li>
  <li>気泡が出ない ＝ 壁の吸引が弱く、設定した圧に届いていない。</li>
  <li>気泡が激しい ＝ 吸引圧は変わらず、音がうるさく、<b>水が早く蒸発</b>して吸引圧が下がっていきます。</li>
  <li><b>制御室に水がないまま吸引すると、壁の強い吸引圧がそのまま胸腔にかかります。</b></li>
  <li>水の代わりにダイヤルで吸引圧を設定する「乾式」の製品もあります。使う製品の構造を確認してください。</li></ul>`,
 quiz:[{q:'吸引圧制御室に気泡がまったく出ていない。考えられることは？',o:['吸引圧が強すぎる','壁の吸引が弱く、設定した圧まで届いていない','エアリークがない','正常'],a:1,ex:'制御室の穏やかな気泡が「設定どおりの圧がかかっている」サインです。'}]},
{id:'d-dont',title:'やってはいけないこと',html:`
  <ul><li><b>バッグを胸より高くしない</b>。排液が胸腔へ逆流します。搬送中・体位変換中も同じです。</li>
  <li><b>チューブをたるませない</b>。下に垂れたループに排液がたまると、流れが妨げられます。</li>
  <li><b>エアリークがあるのにクランプしない</b>。空気の逃げ場がなくなり、緊張性気胸になりえます。搬送時も、クランプではなく水封のまま移動するのが原則です。</li>
  <li>バッグを倒さない。倒れると水封室の水が流れて、水封が崩れます。</li>
  <li>ルーチンのミルキング（チューブをしごくこと）は勧められていません。凝血塊による閉塞が疑われるときに、施設の手順で行います。</li></ul>`,
 quiz:[{q:'持続的なエアリークがある患者を CT 室へ運ぶ。ドレーンの扱いは？',o:['クランプして運ぶ','吸引を外し、水封のままバッグを胸より低く保って運ぶ','バッグを患者の胸の上に置く','ドレーンを抜く'],a:1,ex:'クランプすると空気がたまります。水封のまま、バッグは胸より低く。'}]},
{id:'d-fluid',title:'排液の観察と血胸',html:`
  <p>排液は<b>量・色・性状</b>を時間ごとに記録します。排液室の目盛りは列によって刻みが違うので、読み違いに注意します。</p>
  <div class="key"><b>外傷性血胸で手術を考える目安</b>（施設や指針で多少異なる）<br>・ドレーン挿入時の排液が 1,000〜1,500 mL 以上<br>・<b>200 mL/h 以上の出血が2〜4時間続く</b><br>・輸血をしても循環が安定しない</div>
  <div class="key"><b>再膨張性肺水腫</b>大量の胸水や長期間つぶれていた肺を一気に膨らませると、肺水腫を起こすことがあります。大量の胸水では、最初の排液を 1,000〜1,500 mL 程度にとどめます。</div>`,
 quiz:[{q:'外傷後の左血胸。ドレーン挿入時 800 mL、その後 1時間 250 mL、2時間目 240 mL。対応は？',o:['経過観察','外科に報告し、手術を検討する','クランプして止血を待つ','吸引圧を強くする'],a:1,ex:'200 mL/h 以上が続いており、手術を考える目安に当たります。'}]},
{id:'d-table',title:'トラブル早見表',html:`
  <table class="stack"><thead><tr><th>こんなとき</th><th>考えること</th><th>すること</th></tr></thead><tbody>
  <tr><td>呼吸性移動が消えた</td><td>屈曲・下敷き・凝血塊、肺の完全な再膨張</td><td>チューブをたどる、X線</td></tr>
  <tr><td>新たに持続的な気泡</td><td>回路の漏れ（接続部・刺入部）、肺の損傷</td><td>接続部を確認、短時間のクランプで位置を特定</td></tr>
  <tr><td>制御室に気泡が出ない</td><td>壁の吸引が弱い、吸引チューブが外れている</td><td>吸引器と接続を確認</td></tr>
  <tr><td>接続部が外れた</td><td>胸腔に空気が入る</td><td>清潔に素早くつなぎ直す（施設の手順で一時クランプ）、呼吸状態を観察</td></tr>
  <tr><td>バッグが倒れた</td><td>水封が崩れる</td><td>起こして水封室の水位を確認、必要なら交換</td></tr>
  <tr><td>急な呼吸困難・血圧低下</td><td>緊張性気胸、出血</td><td>クランプを外す、回路を確認、上級医を呼ぶ</td></tr></tbody></table>`,quiz:[]},
{id:'d-remove',title:'抜去の目安と抜去後の観察',html:`
  <p>抜去の判断は上級医が行いますが、判断材料をそろえるのは担当医の仕事です。</p>
  <div class="key"><b>気胸のドレーン</b>エアリークが止まっている（咳をしても気泡が出ない）、X線で肺が膨らんでいる。施設によっては、水封のみ・クランプテストで再発がないことを確認してから。</div>
  <div class="key"><b>胸水・血胸のドレーン</b>排液が少なくなった（目安として 1日 100〜200 mL 以下、施設で異なる）、性状が漿液性、X線で液体が減っている。</div>
  <ul><li>抜去の瞬間は、患者に息を止めてもらうか、呼気の終わりに合わせて抜き、すぐに刺入部を閉じます。</li>
  <li>抜去後数時間は、呼吸困難・SpO₂・皮下気腫に注意し、指示に応じて X 線で再膨張を確認します。</li></ul>`,
 quiz:[{q:'気胸のドレーン抜去を考えるときに確認するものとして、適切でないものは？',o:['咳をしても水封室に気泡が出ない','X線で肺が膨らんでいる','吸引圧制御室の気泡が激しい','呼吸状態が安定している'],a:2,ex:'吸引圧制御室の気泡は壁吸引の強さの目安で、抜去の判断材料ではありません。'}]}
];
/* ================= シナリオ ================= */
const hold=(ctx,dt,k,cond,sec)=>{ctx.s['h_'+k]=cond?(ctx.s['h_'+k]||0)+dt:0;return ctx.s['h_'+k]>=sec};
function baseBuild(ctx,dr,pl,{onChange,onEval,xray=true,milk=false,extra=[]}){
  const p=ctx.patient;ctx.s.dr=dr;ctx.s.pl=pl;
  const u=renderUnit(dr,pl,p,{onChange,onEval}),w=renderWallSuc(dr,{onChange}),c=renderChest(dr,pl,p,{onChange,milk});
  const nodes=[c.node,u.node,w.node];
  if(xray)nodes.push(renderXray(pl,ctx));
  nodes.push(...extra);
  return{nodes,tick:dt=>sysTick(dr,pl,p,dt),update:r=>{u.update(r);w.update(r);c.update(r)}};
}
function doEval(ctx){
  const {dr,pl}=ctx.s;const was=ctx.sim.paused;ctx.sim.paused=true;
  return evalModal(dr,pl).then(r=>{ctx.sim.paused=was;
    if(r.f===undefined||r.l===undefined){toast('両方選んでから回答してください');return null}
    ctx.log(`評価：呼吸性移動 ${r.f?'あり':'なし'}・エアリーク ${LEAK_TXT[r.l]}`+(r.okF&&r.okL?'（正しい）':`（実際は 呼吸性移動 ${r.truthF?'あり':'なし'}・${LEAK_TXT[r.truthL]}）`),r.okF&&r.okL?'ok':'bad');
    return r;});
}
const PT=(o)=>Object.assign({weight:60,baseMap:82,baseHr:96,resp:{shunt:.05,grad:10,pif:30,rrBase:20,sv:.7}},o);

/* 処置・評価（人工呼吸器道場と同じ役割） */
const DACT={
  look:{l:'視診・聴診する',f:ctx=>{const {pl,dr}=ctx.s,a=[],p=ctx.patient;
    a.push(pl.V>800?'左の呼吸音が著明に減弱。打診で鼓音':pl.V>300?'左の呼吸音がやや減弱':'呼吸音の左右差なし');
    if(pl.tension>.3)a.push('気管が右に偏位、頸静脈が怒張している');
    if(pl.F>500)a.push('左背側で呼吸音減弱、打診で濁音');
    a.push(`呼吸数 ${Math.round(p.rr)}、${p.spo2<92?'苦しそう':'会話は可能'}`);
    ctx.log('診察：'+a.join('。')+'。','info')}},
  site:{l:'刺入部を観察する',f:ctx=>ctx.log('刺入部：出血なし。固定の糸・テープはしっかりしている。周囲に皮下気腫なし。','info')},
  call:{l:'上級医に報告する',f:ctx=>{const {pl,dr}=ctx.s;
    ctx.log(pl.tension>.3?'上級医「すぐ行く！　クランプしていないか、チューブが折れていないか見て」':
      dr&&dr.clamp?'上級医「クランプしたまま？　エアリークがあるなら開けて」':
      '上級医「了解。水封室の呼吸性移動と気泡、排液の量と色を記録しておいて」','call')}}
};
const dActs=ks=>ks.map(k=>DACT[k]);

const LEC_META_D={
 'd-struct':{part:'しくみ',try:'d1',point:'患者側から<b>排液室 → 水封室 → 吸引圧制御室</b>。<br>水封室の 2 cm の水が一方弁になる。'},
 'd-seal':{part:'しくみ',try:'d2',point:'<b>呼吸性移動</b>があればチューブは開通している。消えたら閉塞か肺の再膨張。<br><b>気泡</b>は胸腔からの空気（エアリーク）。持続するか、呼気・咳のときだけかを見る。'},
 'd-suc':{part:'しくみ',try:'d1',point:'吸引圧は<b>制御室の水の高さ</b>で決まる（15 cm → −15 cmH₂O）。<br>壁の吸引は、制御室が<b>穏やかに泡立つ</b>程度に。'},
 'd-dont':{part:'管理',try:'d3',point:'エアリークがあるときに<b>クランプしない</b>。バッグは<b>胸より低く</b>、倒さない。<br>原因を確かめずにミルキングしない。'},
 'd-fluid':{part:'管理',try:'d4',point:'血胸は挿入時 <b>1000〜1500 mL</b>、または <b>200 mL/h が数時間</b>続けば手術を考える。<br>報告は数字で。'},
 'd-table':{part:'管理',try:'d6',point:'トラブルは<b>患者側からたどる</b>。持続する気泡は、短時間のクランプで肺か回路かを分ける。'},
 'd-remove':{part:'抜去',point:'エアリークが止まり、排液が少なく、X線で肺が膨らんでいれば抜去を考える。<br>抜去後は呼吸状態と X線を確認する。'}
};
LECTURE.forEach(c=>Object.assign(c,LEC_META_D[c.id]||{}));
const SCN=[
{id:'d0',title:'操作練習：ドレーンバッグの使い方',tag:'準備',lv:'入門',summary:'はじめての人向け。水封・吸引圧・クランプ開放の順番、水封室の見かた、X線での確認を練習する。',
 speed:2,timeout:1800,patient:PT({label:'30歳 男性',dx:'左自然気胸（小さめ）',baseHr:88}),monitor:{trend:'spo2'},
 lead:`<p>操作の練習用シナリオです。左の小さな気胸にドレーンが入り、<b>クランプした状態</b>でバッグにつながっています。患者さんは安定しています。課題を左から順にやってみましょう。わからなければ「ヒントを見る」を押してください。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O で持続吸引</div>`,
 steps:[['seal','① 水封室に滅菌水（2 cm）'],['suc','② 制御室の水を 15 cm に'],['wall','③ 壁の吸引をつなぎ、穏やかな気泡に'],['open','④ クランプを開ける'],['eval','⑤ 水封室を評価する'],['cough','⑥ 咳をしてもらい気泡を見る'],['trace','⑦ チューブを患者側からたどる'],['xray','⑧ X線で肺の再膨張を確かめる']],
 tips:['① バッグの「水封室に滅菌水を入れる（2 cm）」。水封室の水が一方弁になる。',
  '② 「制御室の水」を 15 cm に。吸引圧は制御室の水の高さで決まる（15 cm → −15 cmH₂O）。',
  '③ 壁の吸引器で「ドレーンバッグにつなぐ」→「吸引：OFF（始める）」→「強く／弱く」で、制御室に穏やかな泡が続く程度にする。',
  '④ 準備ができたら、患者の「クランプ：閉（開ける）」。水封がないまま開けると空気が胸腔に入る。',
  '⑤ バッグの「水封室を評価する」。呼吸性移動（水面の上下）と気泡を見て答える。',
  '⑥ 「咳をしてもらう」。咳で気泡が出れば、胸腔にまだ空気が残っている。',
  '⑦ 患者の「チューブを患者側からたどる」。屈曲・たるみ・外れがないかを確認する。',
  '⑧ 「ポータブルで撮影する」。肺が胸壁まで膨らみ、ドレーンの先端が肺尖に向かっていることを確かめる。'],
 acts:dActs(['look','site','call']),
 debrief:`<ul><li>順番は「水封 → 制御室の水 → 壁の吸引 → 最後にクランプを開ける」。</li><li>水封室では呼吸性移動と気泡を見る。トラブルは患者側からたどる。</li><li>X線では肺の再膨張と、ドレーンの走行・先端の位置を確かめる。</li></ul>`,
 build(ctx){
   const dr=newDrain({seal:0,sucWater:0,wall:{on:false,kpa:0},sucConn:false,clamp:true});
   const pl=newPleura({V:500,leak:15,heal:300,map0:84,hr0:88,rr0:18,fio2:.3});
   const onChange=(k,v)=>{
     if(k==='seal'&&v>=1.5){ctx.mark('seal');ctx.log('水封室に滅菌水 2 cm')}
     if(k==='sucWater'){ctx.log(`制御室の水 ${v} cm`);if(v===15)ctx.mark('suc')}
     if(k==='clamp'&&!v){ctx.log('クランプを開けた','info');if(dr.seal<1.5)ctx.deduct('noseal',10,'水封室に水がないままクランプを開けた');else ctx.mark('open')}
     if(k==='wallon'||k==='kpa'||k==='sucConn')ctx.log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa${dr.sucConn?'':'（未接続）'}`);
     if(k==='cough'){ctx.log(`咳をしてもらった：気泡 ${v==='none'?'なし':'あり'}`,'info');if(!dr.clamp)ctx.mark('cough')}
     if(k==='trace'){ctx.log('チューブをたどった：'+(v.length?v.join('、'):'異常なし'),'info');ctx.mark('trace')}
   };
   ctx.onXray=(col,fl,ten,txt)=>{ctx.log('X線：'+txt,'info');if(col<.08&&ctx.marks.has('open'))ctx.mark('xray')};
   return baseBuild(ctx,dr,pl,{onChange,onEval:()=>doEval(ctx).then(r=>{if(!r)return;if(dr.clamp){toast('クランプが閉じていると評価できません');return}if(r.okF&&r.okL)ctx.mark('eval')})});
 },
 check(ctx){const {dr}=ctx.s;
   if(dr.wall.on&&dr.sucConn&&dr.sucWater>=14&&dr.bub>0&&dr.bub<=1)ctx.mark('wall');
   if(ctx.marks.size>=8&&!ctx.s.fin){ctx.s.fin=1;ctx.log('すべての課題を達成しました。「終了して評価」で結果を確認できます。','ok')}
 }},
{id:'d1',title:'ドレーンバッグを準備する',tag:'準備',lv:'基本',summary:'気胸にドレーンが入った直後。水封・吸引圧・クランプ開放の順番。',
 speed:2,timeout:1800,patient:PT({label:'24歳 男性',dx:'左自然気胸',baseHr:104}),monitor:{trend:'spo2'},
 lead:`<p>24歳男性、左の自然気胸。上級医が左胸腔にドレーンを入れ、チューブを<b>クランプした状態</b>でバッグにつなぎました。上級医は次の処置に呼ばれ、あとは任されました。</p><p>ドレーンバッグは新品で、まだ水が入っていません。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O で持続吸引</div><p>酸素マスクで FiO₂ 約35%</p>`,
 steps:[['seal','水封室に滅菌水を入れる（2 cm）'],['suc','吸引圧制御室に 15 cm まで水を入れる'],['wall','壁の吸引をつなぎ、制御室が穏やかに泡立つよう調整'],['open','準備ができてからクランプを開ける'],['eval','水封室を正しく評価する'],['xray','X線で肺の再膨張を確かめる']],
 ev:[{t:2,msg:'上級医「ドレーン入ったよ。クランプしてあるから、バッグの準備をお願い。終わったら写真も撮って」'}],acts:dActs(['look', 'site', 'call']),
 hint:`<p>順番：水封室に水 → 制御室に水（指示の cm）→ 壁の吸引をつなぎ、制御室に穏やかな気泡が出るまで強める → <b>最後に</b>クランプを開ける。</p><p>水封室の水がないままクランプを開けると、空気が胸腔へ入ります。</p>`,
 build(ctx){
   const dr=newDrain({seal:0,sucWater:0,wall:{on:false,kpa:0},sucConn:false,clamp:true});
   const pl=newPleura({V:1400,leak:60,heal:900,map0:84,hr0:104,rr0:22,fio2:.35});
   const onChange=(k,v)=>{
     if(k==='seal'&&v>=1.5){ctx.mark('seal');ctx.log('水封室に滅菌水 2 cm')}
     if(k==='sucWater'){ctx.log(`制御室の水 ${v} cm`);if(v===15)ctx.mark('suc')}
     if(k==='clamp'&&!v){ctx.log('クランプを開けた','info');if(dr.seal<1.5)ctx.deduct('noseal',20,'水封室に水がないままクランプを開けた（空気が胸腔へ入る）');else ctx.mark('open');if(!(dr.wall.on&&dr.sucConn))ctx.log('吸引がかかっていません（水封のみ）','info')}
     if(k==='wallon'||k==='kpa'||k==='sucConn')ctx.log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa${dr.sucConn?'':'（未接続）'}`);
     if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした');
     if(k==='cough')ctx.log(`咳をしてもらった：気泡 ${v==='none'?'なし':'あり'}`);
   };
   ctx.onXray=(col,fl,ten,txt)=>{ctx.log('X線：'+txt,'info');if(col<.08&&ctx.marks.has('open'))ctx.mark('xray')};
   return baseBuild(ctx,dr,pl,{onChange,onEval:()=>doEval(ctx).then(r=>{if(!r)return;if(!ctx.marks.has('open')){toast('クランプが閉じていると評価できません');return}if(r.okF&&r.okL)ctx.mark('eval');else ctx.deduct('evalng',10,'水封室の評価を誤った')})});
 },
 check(ctx,dt){
   const {dr}=ctx.s;
   if(dr.wall.on&&dr.sucConn&&dr.sucWater>0&&dr.bub>0&&dr.bub<=1&&dr.sucWater>=14)ctx.mark('wall');
   if(hold(ctx,dt,'dry',dr.wall.on&&dr.sucConn&&dr.sucWater<=0,5))ctx.deduct('dry',15,'制御室に水がないまま吸引した（壁の吸引圧がそのまま胸腔へ）');
   if(hold(ctx,dt,'vig',dr.bub>1,30))ctx.deduct('vig',5,'制御室の気泡が激しすぎる（水が蒸発し、うるさい）');
   if(ctx.marks.has('eval')&&ctx.marks.has('xray'))ctx.finish(true,'ドレーンを安全に始め、肺の再膨張を確認しました。');
 },
 debrief:`<ul><li><b>水封室に水を入れてから</b>クランプを開けます。水がないと一方弁にならず、空気が胸腔へ入ります。</li>
  <li>吸引圧は<b>制御室の水の高さ</b>で決まります（15 cm → −15 cmH₂O）。壁の吸引は穏やかな気泡が出る程度に。</li>
  <li>制御室が空のまま吸引すると、壁の強い陰圧が直接かかります。</li>
  <li>呼吸性移動があればチューブは開通しています。呼気時や咳のときの気泡は、胸腔に残った空気が抜けているサインです。</li></ul>`},

{id:'d2',title:'呼吸性移動が消えた',tag:'トラブル',lv:'応用',summary:'体位変換のあと、水封室が動かない。原因を探して直す。',
 speed:5,timeout:1800,patient:PT({label:'58歳 男性',dx:'左気胸（肺嚢胞）',baseHr:96}),monitor:{trend:'spo2'},
 lead:`<p>58歳男性、肺嚢胞による左気胸。ドレーンは −15 cmH₂O で吸引中、呼気時に少しエアリークがあります。</p><p>さきほど看護師と一緒に、体位変換とシーツ交換をしました。そのあと、なんとなく呼吸が苦しそうです。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div><p>SpO₂ 低下時は報告</p>`,
 steps:[['notice','水封室を評価し、呼吸性移動の消失に気づく'],['trace','チューブを患者側からたどる'],['fix','屈曲を直す'],['back','呼吸性移動が戻ったことを確認する'],['stable','SpO₂ 94% 以上に回復する']],
 ev:[{t:2,msg:'看護師「体位変換とシーツ交換、終わりました。ちょっと苦しそうです」'}],acts:dActs(['look', 'site', 'call']),
 hint:`<p>水封室の水面が呼吸で動いているかを見ましょう。動かないなら、チューブがどこかでふさがっています。</p><p>吸引圧を上げても、閉塞の先には届きません。</p>`,
 build(ctx){
   const dr=newDrain({kink:true});
   const pl=newPleura({V:380,leak:90,map0:86,hr0:96,rr0:20,fio2:.35});
   const onChange=(k,v)=>{
     if(k==='trace'){ctx.mark('trace');ctx.log('チューブをたどった：'+(v.length?v.join('、'):'異常なし'),'info')}
     if(k==='fix'){ctx.mark('fix');ctx.log('屈曲を直した','ok')}
     if(k==='clamp'&&v)ctx.deduct('clamp',20,'エアリークのある患者でクランプした');
     if(k==='kpa'&&v<-3)ctx.deduct('kpa',5,'閉塞の原因を探す前に、壁の吸引を強めた（効果はない）');
     if(k==='milk')ctx.deduct('milk',5,'原因を確かめずにミルキングした');
     if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした');
   };
   return baseBuild(ctx,dr,pl,{onChange,milk:true,onEval:()=>doEval(ctx).then(r=>{if(!r)return;
     if(!(r.okF&&r.okL))ctx.deduct('evalng',5,'水封室の評価を誤った');
     if(dr.kink&&r.f===false&&r.okF)ctx.mark('notice');
     if(!dr.kink&&ctx.marks.has('fix')&&r.f&&r.okF)ctx.mark('back');})});
 },
 check(ctx,dt){
   const p=ctx.patient,{pl}=ctx.s;
   if(pl.tension>.5){ctx.s.t5=(ctx.s.t5||0)+dt;if(ctx.s.t5>60){ctx.finish(false,'緊張性気胸になり、循環が保てなくなりました。');return}}
   if(ctx.marks.has('back')&&p.spo2>=94){ctx.mark('stable');ctx.finish(true,'屈曲を見つけて直し、呼吸状態が戻りました。')}
 },
 debrief:`<ul><li>体位変換やシーツ交換のあとは、<b>チューブが体の下敷きになっていないか</b>を必ず確認します。</li>
  <li>呼吸性移動の消失は、閉塞のサインです。エアリークのある患者では、空気がたまって気胸が悪化します。</li>
  <li>吸引圧を上げたりミルキングしたりする前に、まず<b>患者側からチューブをたどる</b>。</li>
  <li>エアリークがあるときのクランプは、緊張性気胸の原因になります。</li></ul>`},

{id:'d3',title:'エアリークのある患者を CT へ',tag:'搬送',lv:'応用',summary:'持続的なエアリーク。クランプせず、水封のまま運ぶ。',
 speed:2,speeds:[1,2,5,10],timeout:3600,patient:PT({label:'66歳 女性',dx:'左気胸（術後のエアリーク）',baseHr:92}),monitor:{trend:'spo2'},
 lead:`<p>66歳女性。左肺手術後で、持続的なエアリークがあります。ドレーンは −10 cmH₂O で吸引中です。</p><p>胸部 CT に行くことになりました。検査室までの往復と検査で約15分です。移動の準備をして出発してください。</p>`,
 order:`<div class="rx">胸部 CT（ストレッチャーで移動）<br>帰室後は −10 cmH₂O 吸引を再開</div>`,
 steps:[['wall','壁の吸引を外し、水封のまま移動する'],['noclamp','移動中にクランプしない'],['low','移動中もバッグを胸より低く保つ'],['go','検査を終えて帰室する'],['resume','帰室後に吸引を再開する']],
 ev:[{t:2,msg:'放射線科「CT 空きました。お願いします」'}],acts:dActs(['look', 'site', 'call']),
 hint:`<p>持続的なエアリークがある患者をクランプすると、空気の逃げ場がなくなります。</p><p>吸引を外しても、水封室が一方弁として働きます。バッグはストレッチャーの柵の下など、胸より低い位置に。</p>`,
 build(ctx){
   const dr=newDrain({sucWater:10,wall:{on:true,kpa:-2},sucConn:true});
   const pl=newPleura({V:120,leak:260,map0:84,hr0:92,rr0:20,fio2:.3});
   const onChange=(k,v)=>{
     if(k==='clamp'){ctx.log(v?'クランプした':'クランプを開けた',v?'bad':'info');if(v&&ctx.s.phase==='go')ctx.s.clamped=true;if(v&&ctx.s.phase!=='go')ctx.s.preClamp=true}
     if(k==='sucConn')ctx.log(v?'吸引をつないだ':'吸引を外した');
     if(k==='bag'){ctx.log(`バッグの位置：${({low:'胸より低い',bed:'胸と同じ高さ',high:'胸より高い'})[v]}`);if(v==='high')ctx.deduct('high',10,'バッグを胸より高くした（逆流）')}
     if(k==='wallon'||k==='kpa')ctx.log(`壁の吸引 ${dr.wall.on?'ON':'OFF'} ${dr.wall.kpa} kPa`);
   };
   const card=el(`<div class="tray"><h3>移動</h3><p class="mv-st">病室にいます。準備ができたら出発します。</p><button class="btn pri b-go" type="button">CT へ出発する</button></div>`);
   $('.b-go',card).addEventListener('click',()=>{
     if(ctx.s.phase)return;
     if(dr.sucConn){toast('壁の吸引がつながったままでは移動できません');return}
     ctx.s.phase='go';ctx.s.goT=ctx.t;ctx.s.sp0=ctx.sim.speed;ctx.sim.speed=20;$('.b-go',card).disabled=true;
     ctx.mark('wall');ctx.log('CT へ出発（20倍速）','info');
     if(dr.clamp)ctx.s.clamped=true;
   });
   ctx.s.card=card;
   const b=baseBuild(ctx,dr,pl,{onChange,xray:false,extra:[card]});
   const up=b.update;b.update=r=>{up(r);if(ctx.s.phase==='go')$('.mv-st',card).textContent=`移動・検査中…… ${Math.floor((ctx.t-ctx.s.goT)/60)}分 / 15分`;if(ctx.s.phase==='back')$('.mv-st',card).textContent='帰室しました。吸引を再開してください。'};
   return b;
 },
 check(ctx,dt){
   const {dr,pl}=ctx.s;
   if(ctx.s.phase==='go'){
     if(dr.bag!=='low')ctx.s.notLow=true;
     if(pl.tension>.6){ctx.finish(false,'移動中に緊張性気胸になりました。クランプで空気の逃げ場がなくなったためです。');return}
     if(ctx.t-ctx.s.goT>=900){ctx.s.phase='back';ctx.sim.speed=ctx.s.sp0||2;ctx.mark('go');
       if(!ctx.s.clamped)ctx.mark('noclamp');else ctx.deduct('clamp',25,'移動中にクランプしていた');
       if(!ctx.s.notLow)ctx.mark('low');else ctx.deduct('notlow',10,'移動中にバッグが胸より低い位置になかった');
       ctx.log('帰室しました','info')}
   }
   if(ctx.s.phase==='back'&&!dr.clamp&&dr.sucConn&&dr.wall.on&&dr.sucWater>=9&&dr.bub>0&&dr.bub<=1){ctx.mark('resume');ctx.finish(true,'エアリークのある患者を安全に搬送できました。')}
 },
 debrief:`<ul><li>持続的なエアリークがある患者は、<b>クランプしない</b>。15分のクランプで数リットルの空気がたまりえます。</li>
  <li>吸引を外しても<b>水封室が一方弁</b>として働き、呼気や咳で空気は抜けます。</li>
  <li>移動中もバッグは胸より低く、倒さないように。</li>
  <li>帰室後は、指示の吸引圧で再開し、制御室の気泡と呼吸性移動を確認します。</li></ul>`},

{id:'d4',title:'外傷性血胸の排液を見守る',tag:'血胸',lv:'応用',summary:'排液量を時間ごとに読み、手術を考える基準に気づく。',
 speed:30,speeds:[5,10,30,60],timeout:13000,patient:PT({label:'45歳 男性',dx:'左外傷性血胸（交通外傷）',baseMap:80,baseHr:104,resp:{shunt:.05,grad:10,pif:30,rrBase:22,sv:.68}}),monitor:{trend:'map'},
 lead:`<p>45歳男性、交通外傷による左血胸。上級医がドレーンを入れ、クランプしたままバッグにつなぎました。輸液と輸血の準備は進んでいます。</p><p>あなたは<b>ドレーンの排液を時間ごとに記録</b>し、必要なら外科に報告します。</p><p class="note">時間は30倍速です（1時間 ＝ 約2分）。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引<br>排液量：開放直後と、以後1時間ごとに記録</div>`,
 steps:[['open','クランプを開けて排液を始める'],['r0','開放10分後の排液量を記録'],['r1','1時間後の排液量を記録'],['r2','2時間後の排液量を記録'],['call','基準に気づいて外科に報告する']],
 ev:[{t:2,msg:'看護師「輸血、つながりました。ドレーンのほうお願いします」'}],acts:dActs(['look', 'site']),
 hint:`<p>排液室の目盛りは、1列目が 50 mL ごと、2・3列目が 100 mL ごとです。</p><p>外傷性血胸で手術を考える目安：挿入時の排液 1,000〜1,500 mL 以上、または <b>200 mL/h 以上が2〜4時間</b>続く。</p>`,
 build(ctx){
   const dr=newDrain({clamp:true,fluid:'blood'});
   const pl=newPleura({V:150,F:820,F0:820,bleed:250,map0:80,hr0:104,rr0:22,fio2:.3});
   const onChange=(k,v)=>{
     if(k==='clamp'&&!v&&!ctx.s.openT){ctx.s.openT=ctx.t;ctx.mark('open');ctx.log('クランプを開けた：血性の排液','info')}
     if(k==='clamp'&&v&&ctx.s.openT)ctx.deduct('reclamp',15,'出血を止めようとクランプした（血胸がたまり、出血の評価もできなくなる）');
     if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした');
   };
   const rec=el(`<div class="tray"><h3>排液の記録</h3><p>排液室の目盛りを読んで記録します。</p><button class="btn b-rec" type="button">排液量を記録する</button>
     <ul class="rec-l" style="padding-inline-start:18px;margin:10px 0 0;font-size:14px"></ul>
     <h3 style="margin-top:14px">報告</h3><button class="btn pri b-call" type="button">外科に報告する</button></div>`);
   ctx.s.recs=[];
   $('.b-rec',rec).addEventListener('click',async()=>{
     if(!ctx.s.openT){toast('まだ排液を始めていません');return}
     const was=ctx.sim.paused;ctx.sim.paused=true;
     const v=await D.keypad('排液量（目盛りの読み）',0,{unit:'mL',decimals:0,max:2500});ctx.sim.paused=was;if(v==null)return;
     const real=dr.coll,m=(ctx.t-ctx.s.openT)/60,ok=Math.abs(v-real)<=60;
     ctx.s.recs.push({m,v,real});
     $('.rec-l',rec).insertAdjacentHTML('beforeend',`<li>開放後 ${Math.round(m)}分：${Math.round(v)} mL</li>`);
     ctx.log(`記録：開放後${Math.round(m)}分 ${Math.round(v)} mL`+(ok?'':`（実際は約 ${Math.round(real/10)*10} mL）`),ok?'ok':'bad');
     if(!ok)ctx.deduct('read'+ctx.s.recs.length,5,'目盛りの読み違い');
     if(m>=5&&m<=20)ctx.mark('r0');else if(m>=50&&m<=75)ctx.mark('r1');else if(m>=110&&m<=140)ctx.mark('r2');
   });
   $('.b-call',rec).addEventListener('click',async()=>{
     const was=ctx.sim.paused;ctx.sim.paused=true;
     const r=await D.modal({title:'外科に報告する理由',html:'<p>報告の根拠として、いま当てはまるものを選んでください。</p>',actions:[{label:'挿入時の排液が 1,500 mL 以上',value:'init'},{label:'200 mL/h 以上が2時間続いている',value:'rate',primary:true},{label:'特に基準はないが念のため',value:'none'}]});
     ctx.sim.paused=was;if(!r)return;
     const m=ctx.s.openT?(ctx.t-ctx.s.openT)/60:0;
     if(r==='rate'&&m>=115&&ctx.marks.has('r1')){ctx.mark('call');ctx.finish(true,'200 mL/h 以上の出血が続いていることを、根拠とともに報告できました。')}
     else if(r==='rate'){ctx.log('まだ2時間たっていないか、記録が足りません。報告はよいことですが、根拠をそろえましょう','info')}
     else if(r==='init')ctx.deduct('init',10,'挿入時の排液は約 800 mL で、1,500 mL には達していない');
     else ctx.log('早めの相談は悪くありませんが、根拠を伝えましょう','info');
   });
   return baseBuild(ctx,dr,pl,{onChange,extra:[rec]});
 },
 check(ctx,dt){
   const p=ctx.patient;
   if(ctx.s.openT&&(ctx.t-ctx.s.openT)/60>170&&!ctx.marks.has('call')){ctx.finish(false,'2時間を過ぎても報告がなく、出血が続いています。');return}
   if(p.map<55){ctx.finish(false,'出血性ショックが進みました。');return}
 },
 debrief:`<ul><li>この患者では、開放直後に約 800 mL、その後 <b>毎時 約250 mL</b>の血性排液が続きました。2時間続いた時点で手術を考える目安に当たります。</li>
  <li>排液室の目盛りは列によって刻みが違います。<b>時刻と累計量</b>を記録し、1時間あたりの量を計算します。</li>
  <li>出血を止めるためにクランプするのは誤りです。胸腔に血液がたまって肺が圧迫され、出血量もわからなくなります。</li>
  <li>報告するときは「挿入時○ mL、その後○ mL/h が○時間」と<b>数字で</b>伝えます。</li></ul>`},
{id:'d5',title:'接続部が外れた',tag:'トラブル',lv:'基本',summary:'体を起こしたときに接続部が外れた。すぐにつなぎ直し、状態を確かめる。',
 speed:2,timeout:1500,patient:PT({label:'35歳 男性',dx:'左自然気胸',baseHr:92}),monitor:{trend:'spo2'},
 lead:`<p>35歳男性、左自然気胸でドレーン管理中（−15 cmH₂O 吸引、小さなエアリーク）。状態は安定しています。</p><p>これから患者さんがベッドで体を起こして食事をします。その様子を見ていてください。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`,
 steps:[['notice','接続部の外れに気づく'],['fix','すぐに清潔につなぎ直す'],['eval','水封室を評価する'],['xray','X線で肺の状態を確かめる']],
 ev:[{t:2,msg:'看護師「これから体を起こして食事にしますね」'}],acts:dActs(['look', 'site', 'call']),
 hint:`<p>患者の胸と記録をよく見てください。外れた接続部から空気が胸腔へ入ります。</p><p>すぐにつなぎ直します（施設の手順で、つなぎ直すまでの短時間クランプも可）。つないだら、クランプは外したままに。</p>`,
 build(ctx){
   const dr=newDrain({sucWater:15,wall:{on:true,kpa:-2}});
   const pl=newPleura({V:60,leak:25,map0:84,hr0:92,rr0:18,fio2:.21});
   ctx.patient.resp.shunt=.05;
   const onChange=(k,v)=>{
     if(k==='reconnect'){ctx.mark('notice');const g=ctx.t-(ctx.s.discT||ctx.t);ctx.log(`接続部をつなぎ直した（外れてから ${D.mmss(g)}）`,'ok');if(g<=60)ctx.mark('fix');else{ctx.deduct('slow',10,'つなぎ直すまでに1分以上かかった');ctx.mark('fix')}}
     if(k==='trace'&&dr.disc)ctx.mark('notice');
     if(k==='clamp'){ctx.log(v?'クランプした':'クランプを開けた');if(v)ctx.s.clT=ctx.t;else ctx.s.clT=null}
     if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした');
   };
   ctx.onXray=(col,fl,ten,txt)=>{ctx.log('X線：'+txt,'info');if(ctx.marks.has('fix'))ctx.mark('xray')};
   const b=baseBuild(ctx,dr,pl,{onChange,onEval:()=>doEval(ctx).then(r=>{if(!r)return;if(r.okF&&r.okL&&ctx.marks.has('fix'))ctx.mark('eval');else if(!(r.okF&&r.okL))ctx.deduct('evalng',5,'水封室の評価を誤った')})});
   const tick=b.tick;b.tick=dt=>{if(!ctx.s.ev&&ctx.t>40){ctx.s.ev=1;dr.disc=true;ctx.s.discT=ctx.t;ctx.log('患者が体を起こした','info');D.beep(520,.2,.05)}tick(dt)};
   return b;
 },
 check(ctx,dt){
   const {dr}=ctx.s,p=ctx.patient;
   if(ctx.s.clT&&!dr.disc&&ctx.t-ctx.s.clT>90)ctx.deduct('clampleft',10,'つなぎ直したあともクランプしたままにした');
   if(dr.disc&&ctx.t-ctx.s.discT>240){ctx.finish(false,'接続部が外れたまま4分たち、気胸が広がりました。');return}
   if(['fix','eval','xray'].every(k=>ctx.marks.has(k))&&!dr.clamp&&p.spo2>=94)ctx.finish(true,'すぐにつなぎ直し、状態を確認できました。');
 },
 debrief:`<ul><li>接続部が外れると、水封が効かず、<b>空気が胸腔へ入ります</b>。見つけたらすぐに清潔につなぎ直します。</li>
  <li>つなぎ直すまでの間、施設の手順でごく短時間クランプすることがあります。<b>つないだらクランプは外す</b>。</li>
  <li>つなぎ直したあとは、呼吸性移動とエアリークを確認し、必要なら X 線で肺の状態を確かめます。</li>
  <li>体位変換や食事の前に、接続部がしっかり固定されているか確認しておきます（テープでの補強など）。</li></ul>`},

{id:'d6',title:'持続する気泡の原因を探す',tag:'トラブル',lv:'上級',summary:'急に持続的な気泡が出た。肺からか、回路からか。短時間のクランプで場所を特定する。',
 speed:2,timeout:1500,patient:PT({label:'49歳 女性',dx:'左気胸（エアリークは止まりかけ）',baseHr:88}),monitor:{trend:'spo2'},
 lead:`<p>49歳女性、左気胸。昨日までは咳のときに少し気泡が出る程度で、エアリークは止まりかけていました。</p><p>ところが今朝、<b>水封室に持続的な気泡</b>が出ていると看護師から連絡がありました。呼吸状態は変わりありません。</p>`,
 order:`<div class="rx">胸腔ドレーン　−15 cmH₂O 持続吸引</div>`,
 steps:[['eval','持続的な気泡を確認する'],['a','刺入部の近くで短時間クランプ → 気泡が続く（回路の漏れ）'],['b','接続部の先で短時間クランプ → 気泡が止まる（接続部が原因）'],['fix','接続部を締め直す'],['ok','クランプを外し、気泡が消えたことを確かめる']],
 ev:[{t:2,msg:'看護師「さっきまでは咳のときだけだった泡が、ずっと出ています」'}],acts:dActs(['look', 'site', 'call']),
 hint:`<p>患者側から順に、数秒だけクランプしていきます。</p><p>クランプした位置より<b>バッグ側</b>に漏れがあれば、気泡は続きます。気泡が止まった位置の手前に漏れがあります。</p><p>クランプは必ず外しましょう。</p>`,
 build(ctx){
   const dr=newDrain({sucWater:15,wall:{on:true,kpa:-2},cLeak:220,clampAt:null});
   const pl=newPleura({V:0,leak:0,map0:84,hr0:88,rr0:18,fio2:.21});
   const onChange=(k,v)=>{if(k==='clamp')ctx.log(v?'クランプした':'クランプを開けた');if(k==='bag'&&v==='high')ctx.deduct('high',10,'バッグを胸より高くした')};
   const b=baseBuild(ctx,dr,pl,{onChange,xray:false,onEval:()=>doEval(ctx).then(r=>{if(!r)return;
     if(r.okF&&r.okL){if(r.l==='cont')ctx.mark('eval');if(ctx.marks.has('fix')&&!dr.clampAt&&r.l!=='cont')ctx.mark('ok')}else ctx.deduct('evalng',5,'水封室の評価を誤った')})});
   const tc=el(`<div class="tray"><h3>クランプテスト（数秒だけ）</h3><p>患者側から順にクランプして、気泡が止まる位置を探します。</p>
     <div class="ctl"><button class="chip" type="button" data-c="A">① 刺入部の近く</button><button class="chip" type="button" data-c="B">② 接続部の先</button><button class="chip" type="button" data-c="C">③ バッグの手前</button><button class="chip" type="button" data-c="">クランプを外す</button></div>
     <p class="flowtxt ct-st"></p><button class="btn b-fix" type="button">接続部を締め直す</button></div>`);
   tc.addEventListener('click',e=>{const bt=e.target.closest('[data-c]');if(!bt)return;dr.clampAt=bt.dataset.c||null;ctx.s.caT=ctx.t;
     const where={A:'刺入部の近く',B:'接続部の先',C:'バッグの手前'}[dr.clampAt];
     ctx.log(where?`${where}でクランプ`:'テストのクランプを外した','info');
     $$('[data-c]',tc).forEach(x=>x.setAttribute('aria-pressed',(x.dataset.c||null)===dr.clampAt));
     if(dr.clampAt){ctx.s.pendObs=dr.clampAt}});
   $('.b-fix',tc).addEventListener('click',()=>{if(!dr.cLeak){toast('接続部はしっかり締まっています');return}dr.cLeak=0;ctx.log('接続部を締め直した','ok');if(ctx.marks.has('b'))ctx.mark('fix');else{ctx.deduct('guess',5,'場所を確かめずに締め直した');ctx.mark('fix')}});
   b.nodes.splice(2,0,tc);
   const up=b.update;b.update=r=>{up(r);$('.ct-st',tc).textContent=dr.clampAt?`クランプ中（${({A:'①',B:'②',C:'③'})[dr.clampAt]}）：水封室の気泡 ${leakClass(pl)==='none'?'止まった':'続いている'}`:'クランプなし'};
   return b;
 },
 check(ctx,dt){
   const {dr,pl}=ctx.s;
   if(dr.clampAt&&ctx.t-ctx.s.caT>2){
     const lc=leakClass(pl);
     if(dr.clampAt==='A'&&lc!=='none')ctx.mark('a');
     if(dr.clampAt==='B'&&lc==='none'&&ctx.marks.has('a'))ctx.mark('b');
     if(dr.clampAt==='B'&&lc==='none'&&!ctx.marks.has('a')){ctx.mark('b')}
   }
   if(dr.clampAt&&ctx.t-ctx.s.caT>60)ctx.deduct('long',10,'テストのクランプを1分以上続けた');
   if(ctx.marks.has('ok'))ctx.finish(true,'回路の漏れを見つけて直せました。');
 },
 debrief:`<ul><li>急に出た持続的な気泡は、<b>肺ではなく回路の漏れ</b>のことがあります（接続部のゆるみ、刺入部の周りから空気を吸い込んでいる、など）。</li>
  <li>患者側から順に<b>数秒だけ</b>クランプし、気泡が止まる位置を探します。刺入部の近くでクランプしても気泡が続くなら、漏れは回路側です。</li>
  <li>刺入部の近くでクランプして気泡が止まるなら、肺からのリークか、刺入部の周りから空気を吸い込んでいます。</li>
  <li>テストのクランプは必ず外します。エアリークのある患者で長くクランプすると危険です。</li></ul>`}
];
/* ================= 画面 ================= */
const TABS=[['lecture','講義'],['scenario','シナリオ演習'],['free','フリー操作']];
function progressText(){
  const lec=LECTURE.filter(c=>store.get('lec:'+c.id,false)).length,sc=SCN.filter(s=>store.get('best:'+s.id,null)!=null).length;
  return `講義 ${lec}/${LECTURE.length}・シナリオ ${sc}/${SCN.length} クリア`;
}
const PRE={
  small:{label:'気胸（小さなエアリーク）',p:{V:1200,leak:60,heal:900},fluid:'serous'},
  big:{label:'持続的なエアリーク',p:{V:300,leak:260},fluid:'serous'},
  hemo:{label:'血胸（出血が続く）',p:{V:150,F:800,F0:800,bleed:250},fluid:'blood'}
};
function freeView(body){
  const sim=new D.Sim();let P,dr,pl,u,w,c,mon,xr;
  const n=el(`<div class="free"><aside class="play-side"><div class="mon-slot"></div>
    <div class="card"><h3>練習の条件</h3><div class="form"><label>状態<select class="f-p">${Object.entries(PRE).map(([k,v])=>`<option value="${k}">${v.label}</option>`).join('')}</select></label></div>
      <div class="row" style="margin-top:12px"><div class="spd" role="group" aria-label="時間の速さ">${[1,5,10,30].map(v=>`<button type="button" data-s="${v}" aria-pressed="${v===1}">×${v}</button>`).join('')}</div><button class="btn b-reset" type="button">リセット</button></div>
      <h3 style="margin-top:14px">トラブルを起こす</h3><div class="ctl"><button class="chip" type="button" data-t="kink">チューブを体の下敷きに</button><button class="chip" type="button" data-t="loop">チューブをたるませる</button><button class="chip" type="button" data-t="disc">接続部を外す</button></div>
      <p class="note">状態を変えたら「リセット」。</p></div>
    <div class="card"><h3>胸腔の状態（フリー操作だけの表示）</h3><p class="fr-st note" style="margin:0"></p></div></aside><div class="devs dv"></div></div>`);
  body.appendChild(n);D.mod.freeLayout(n);const mk=D.mobileKit(n,()=>P,[['dev','機器'],['side','モニター・記録']],{sim});sim.speed=1;
  function setup(){
    const pr=PRE[$('.f-p',n).value];
    P=new D.Patient(PT({label:'練習用患者',dx:pr.label}));
    dr=newDrain({fluid:pr.fluid});pl=newPleura(Object.assign({map0:82,hr0:96,rr0:20,fio2:.35},pr.p));
    const dv=$('.dv',n);dv.innerHTML='';
    c=renderChest(dr,pl,P,{milk:true});u=renderUnit(dr,pl,P,{onEval:()=>{const r=leakClass(pl);toast(`呼吸性移動 ${dr.fluct>.5?'あり':'なし'}・エアリーク ${LEAK_TXT[r]}`)}});w=renderWallSuc(dr);xr=renderXray(pl,{get t(){return sim.t}});
    [c.node,u.node,w.node,xr].forEach(x=>dv.appendChild(x));
    const ms=$('.mon-slot',n);ms.innerHTML='';mon=D.monitor(P,{sim,trend:'spo2'});ms.appendChild(mon.node);mon.update(1);
  }
  sim.on(dt=>{sysTick(dr,pl,P,dt);P.tick(dt)});
  sim.onRender((t,r)=>{mk.update(r);c.update(r);u.update(r);w.update(r);mon.update(r);
    $('.fr-st',n).textContent=`胸腔の空気 ${Math.round(pl.V)} mL・胸腔の液 ${Math.round(pl.F)} mL・肺からのリーク ${Math.round(pl.leak)} mL/min・水封室を通る空気 ${Math.round(pl.airOut)} mL/min・胸腔にかかる吸引 ${fmt(dr.sucApplied,0)} cmH₂O`});
  $('.spd',n).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;sim.speed=+b.dataset.s;$$('.spd button',n).forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $('[data-t="kink"]',n).addEventListener('click',()=>{dr.kink=true;toast('チューブが体の下で折れ曲がりました')});
  $('[data-t="loop"]',n).addEventListener('click',()=>{dr.loop=true});
  $('[data-t="disc"]',n).addEventListener('click',()=>{dr.disc=true});
  $('.b-reset',n).addEventListener('click',setup);$('.f-p',n).addEventListener('change',setup);
  setup();sim.start();
  return{leave(){sim.stop()}};
}
const M={id:'drain',title:'胸腔ドレーン',progress:progressText,tabs:TABS};
D.register({id:'drain',name:'胸腔ドレーン',progress:progressText,
  enter(app,sub){
    if(sub.startsWith('play-')){const sc=SCN.find(x=>x.id===sub.slice(5));
      if(sc){let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#drain'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}}}}
    const tab=TABS.some(t=>t[0]===sub)?sub:'scenario';
    const body=D.mod.frame(app,tab,M);
    if(tab==='lecture')D.mod.lectureView(body,LECTURE,'drain');
    else if(tab==='free')return freeView(body);
    else D.mod.scenarioList(body,SCN,'drain');
    return null;
  }
});
D.drain={DACT,hold,LECTURE,baseBuild,doEval,PT,SCN,sysTick,newDrain,newPleura,leakClass,renderUnit,renderWallSuc,renderChest,renderXray,evalModal:(dr,pl)=>evalModal(dr,pl),LEAK_TXT};
})();
