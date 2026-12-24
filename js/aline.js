/* 医療機器道場 — 動脈ライン（Aライン）モジュール
   回路：橈骨動脈カテーテル → 延長チューブ → 三方活栓 → 圧トランスデューサ（フラッシュ装置）→ 加圧バッグ（ヘパリン加生食）
   表示の圧 ＝ 本当の動脈圧 ＋ ゼロ点のずれ ＋ 高さの誤差（トランスデューサが静脈軸より 1 cm 低いと +0.74 mmHg）
   なまり（オーバーダンピング：気泡・凝血・屈曲・バッグ圧不足）は収縮期↓拡張期↑、平均はほぼ保たれる
   アンダーダンピング（長い・やわらかい回路）は収縮期↑（オーバーシュート）
   いずれも教育用の簡略モデル。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,toast,clamp,mmss}=D;const U=D.ui;

/* ================= 回路のモデル ================= */
function newLine(o={}){return Object.assign({bagP:300,bagV:480,tdH:0,zeroOff:0,zeroed:true,sc:'pt',bubble:false,clot:0,kink:false,under:false,blood:0,flushT:-99,cath:'ok'},o)}
// 回路のなまり具合：-1（アンダー）〜 0（適正）〜 1（強いオーバー）
function dampOf(al){
  if(al.cath==='out')return 1;
  let d=0;if(al.bubble)d+=.55;if(al.kink)d+=.5;d+=al.clot*.9;if(al.bagP<150)d+=Math.min(.4,al.blood*.4);
  if(al.under&&d<.2)return -.7;
  return clamp(d,0,1);
}
function tickLine(al,dt){
  // バッグ圧が足りないと血液が逆流してくる → しばらくすると固まる
  if(al.bagP<150&&al.cath==='ok'){al.blood=Math.min(1,al.blood+dt/90);if(al.blood>=1)al.clot=Math.min(1,al.clot+dt/240)}
  else al.blood=Math.max(0,al.blood-dt/20);
  if(al.bagP>=150&&al.bagV>0&&al.sc==='pt')al.bagV=Math.max(0,al.bagV-3*dt/3600);
  if(al.bagV<=0)al.bagP=Math.min(al.bagP,60);
}
// 表示される値（本当の値 sys/dia から）
function shown(al,p){
  if(al.sc==='air')return{sys:al.zeroOff,dia:al.zeroOff,map:al.zeroOff,flat:true};
  if(al.cath==='out')return{sys:0,dia:0,map:0,flat:true};
  const off=al.zeroOff-al.tdH*.74,d=dampOf(al);
  const s=p.map*1.4,di=p.map*.8,m=(s+2*di)/3;
  let sys=s,dia=di;
  if(d>0){const k=1-.75*d;sys=m+(s-m)*k;dia=m+(di-m)*k}else if(d<0){sys=s+26*(-d);dia=di-6*(-d)}
  return{sys:sys+off,dia:dia+off,map:m+off,flat:false};
}

/* ================= 描画 ================= */
const HOPT=[[20,'静脈軸より 20 cm 高い'],[10,'静脈軸より 10 cm 高い'],[0,'静脈軸（第4肋間・中腋窩線）'],[-10,'静脈軸より 10 cm 低い'],[-40,'床の近く（40 cm 低い）']];
function renderAline(al,p,opt={}){
  const u='al'+U.uid();
  const n=el(`<div class="dev aln"><div class="dev-cap"><b>動脈ライン</b><span>${esc(opt.label||'右橈骨動脈 22G')}</span></div>
    <svg class="devsvg" viewBox="0 0 520 420" role="group" aria-label="動脈ラインの回路">
      <defs><linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9ca29a"/><stop offset=".4" stop-color="#e2e5df"/><stop offset="1" stop-color="#8d938b"/></linearGradient><linearGradient id="${u}cuff"><stop stop-color="#22567b"/><stop offset=".26" stop-color="#5e9cc0"/><stop offset=".8" stop-color="#38779e"/><stop offset="1" stop-color="#18496c"/></linearGradient></defs>
      <rect x="60" y="0" width="10" height="420" fill="url(#${u}p)"/>
      <g class="a-bag"></g>
      <g class="a-td"></g>
      <g class="a-pt"></g>
      <g class="a-line"></g>
    </svg>
    <div class="a-wave"><div class="a-wh"><span>ART（拡大）</span><b class="a-val">--/--</b><span class="a-map"></span></div><canvas class="a-cv"></canvas></div>
    <div class="ctl">
      <label class="chip">加圧バッグ<select class="c-bp"><option value="300">300 mmHg</option><option value="200">200 mmHg</option><option value="100">100 mmHg</option><option value="0">加圧なし</option></select></label>
      <label class="chip">トランスデューサの高さ<select class="c-h">${HOPT.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label>
      <button class="chip c-sc" type="button"></button>
      <button class="chip c-zero" type="button">ゼロ点校正</button>
      <button class="chip c-flush" type="button">フラッシュ（矩形波テスト）</button>
      <button class="chip c-bub" type="button">回路の気泡を三方活栓から抜く</button>
      <button class="chip c-asp" type="button">逆血を引いてから流す（詰まり）</button>
      <button class="chip c-kink" type="button">ルートをたどる</button>
      <button class="chip c-bag" type="button">加圧バッグを交換する</button>
    </div><p class="flowtxt a-note"></p>
    <div class="warnbar a-warn"></div></div>`);
  const q=s=>$(s,n),ch=(k,v)=>opt.onChange&&opt.onChange(k,v);
  q('.c-bp').addEventListener('change',e=>{al.bagP=+e.target.value;ch('bagP',al.bagP)});
  q('.c-h').addEventListener('change',e=>{al.tdH=+e.target.value;ch('height',al.tdH)});
  q('.c-sc').addEventListener('click',()=>{al.sc=al.sc==='pt'?'air':'pt';ch('sc',al.sc)});
  q('.c-zero').addEventListener('click',()=>{
    if(al.sc!=='air'){toast('三方活栓を大気に開放してから（患者側を閉じてから）押します');ch('zeroNG');return}
    al.zeroOff=0;al.zeroed=true;al.zeroH=al.tdH;toast('ゼロ点校正：0 mmHg');ch('zero',al.tdH)});
  q('.c-flush').addEventListener('click',()=>{if(al.sc!=='pt'){toast('三方活栓が患者側に開いていません');return}
    if(al.bubble){ch('flushBubble')}al.flushT=performance.now();al.blood=0;ch('flush',dampOf(al))});
  q('.c-bub').addEventListener('click',()=>{if(!al.bubble){toast('目に見える気泡はありません');ch('bubNone');return}al.bubble=false;ch('bubble')});
  q('.c-asp').addEventListener('click',()=>{if(al.clot<=0){toast('逆血はスムーズに引けます。詰まりはありません');ch('aspNone');return}
    if(al.clot>=.95){toast('引けない・流れない：カテーテルが詰まっています。入れ替えが必要です');ch('aspFail');return}al.clot=0;al.blood=0;ch('asp')});
  q('.c-kink').addEventListener('click',()=>{const f=[];if(al.kink){al.kink=false;f.push('手首の固定の下で延長チューブが折れていた → 直した')}if(al.bubble)f.push('トランスデューサの近くに気泡がある');if(al.blood>.2)f.push('チューブの中に血液が逆流している');if(al.under)f.push('延長チューブが長く、つなぎ足してある');if(al.cath==='out')f.push('カテーテルが抜けかけて、刺入部から出血している');
    toast(f.length?f.join('／'):'屈曲・気泡・逆流はありません');ch('trace',f)});
  q('.c-bag').addEventListener('click',()=>{al.bagV=500;al.bagP=300;ch('bagNew')});
  // 波形
  const cv=q('.a-cv');let W=0,H=0;const ro=new ResizeObserver(()=>{const r=cv.getBoundingClientRect(),d=window.devicePixelRatio||1;W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;cv.getContext('2d').setTransform(d,0,0,d,0,0)});ro.observe(cv);
  const N=360,buf=new Float32Array(N);let bi=0,ph=0,last=performance.now(),acc=0,sig='',rph=0,y=0,yv=0,init=false,shapeT=0,shp=null;
  /* 1拍の形（0〜1）：急な立ち上がり → 丸い収縮期のピーク → 後半の肩 → 重複切痕 → 重複波 → 拡張期のなだらかな下り */
  function makeShape(T){const M=240,a=new Float32Array(M+1);
    const ts=Math.min(.34,.19+.2*T),d0=ts+.075,tau=.36,eT=Math.exp(-(T-d0)/tau);
    // 立ち上がり〜重複波までは要所の点をなめらかにつなぐ（単調3次補間）
    const K=[[0,0],[.035,.18],[.07,.62],[.1,.93],[.135,1],[.18,.95],[.24,.82],[ts-.025,.66],[ts,.58],[ts+.035,.645],[d0,.62]];
    const X=K.map(k=>k[0]),Y=K.map(k=>k[1]),n=K.length,dl=[],m=[];
    for(let i=0;i<n-1;i++)dl.push((Y[i+1]-Y[i])/(X[i+1]-X[i]));
    m[0]=dl[0];m[n-1]=-.62/tau;for(let i=1;i<n-1;i++)m[i]=dl[i-1]*dl[i]<=0?0:2/(1/dl[i-1]+1/dl[i]);
    for(let i=0;i<=M;i++){const t=T*i/M;let v;
      if(t>=d0)v=.62*(Math.exp(-(t-d0)/tau)-eT)/(1-eT);
      else{let j=0;while(j<n-2&&t>X[j+1])j++;const h=X[j+1]-X[j],u=(t-X[j])/h,h00=2*u*u*u-3*u*u+1,h10=u*u*u-2*u*u+u,h01=-2*u*u*u+3*u*u,h11=u*u*u-u*u;
        v=h00*Y[j]+h10*h*m[j]+h01*Y[j+1]+h11*h*m[j+1]}
      a[i]=v}
    return a}
  function look(f){const M=shp.length-1,x=clamp(f,0,1)*M,i=Math.floor(x),r=x-i;return i>=M?shp[M]:shp[i]*(1-r)+shp[i+1]*r}
  function sample(dt){
    const hr=Math.max(30,p.hr),iv=60/hr;if(!shp||Math.abs(iv-shapeT)>.02){shp=makeShape(iv);shapeT=iv}
    ph+=dt;if(ph>=iv)ph-=iv;const f=ph/iv,dmp=dampOf(al);
    const rr=Math.max(6,p.rr||14),tr=60/rr;rph=(rph+dt/tr)%1;
    const off=al.zeroOff-al.tdH*.74,s0=p.map*1.4,d0=p.map*.8;
    let x;const ft=(performance.now()-al.flushT)/1000;
    if(al.sc==='air')x=al.zeroOff;
    else if(al.cath==='out')x=0;
    else if(ft>=0&&ft<.4)x=Math.min(300,al.bagP||0)+off; // フラッシュを引いている間はバッグの圧がそのままかかる
    else{const pv=al.hypo?.24:.025,rs=Math.sin(2*Math.PI*rph);
      x=d0+off+pv*12*rs+(s0-d0)*(1+pv*rs)*look(f)}
    /* トランスデューサ回路＝2次系。なまり（気泡・屈曲・凝血）で減衰が強く、長い回路で共振する */
    const fn=dmp<0?9:dmp>0?22-12*dmp:24,z=dmp<0?.11:dmp>0?.4+1.8*dmp:.3,w=2*Math.PI*fn;
    if(!init){y=x;yv=0;init=true}
    const n=12,h=dt/n;for(let k=0;k<n;k++){const acc2=w*w*(x-y)-2*z*w*yv;yv+=acc2*h;y+=yv*h}
    buf[bi]=y;bi=(bi+1)%N;
  }
  function draw(){if(!W)return;const c=cv.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,W,H);
    const Y=v=>H-6-clamp(v,-10,310)/310*(H-14);
    c.font='11px "Share Tech Mono",monospace';[0,50,100,150,200,300].forEach(g=>{c.strokeStyle=g?'#1d2426':'#3a4446';c.beginPath();c.moveTo(0,Y(g)+.5);c.lineTo(W,Y(g)+.5);c.stroke();c.fillStyle='#667';c.fillText(String(g),3,Y(g)-2)});
    c.strokeStyle='#ff5b52';c.lineWidth=1.8;c.beginPath();let pen=0;
    for(let i=0;i<N;i++){if((i-bi+N)%N<6){pen=0;continue}const x=W*i/(N-1),y=Y(buf[i]);pen?c.lineTo(x,y):c.moveTo(x,y);pen=1}c.stroke()}
  function paint(){
    const s=shown(al,p),lv=al.tdH;
    const sg=[al.bagP,Math.round(al.bagV/20),lv,al.sc,al.bubble,Math.round(al.blood*5),al.kink,al.cath,Math.round(al.clot*4)].join('|');
    if(sg!==sig){sig=sg;
      const inf=clamp(al.bagP/300,0,1),bv=clamp(al.bagV/500,0,1);
      q('.a-bag').innerHTML=`<path d="M64 14h70" stroke="#9ca29a" stroke-width="6" stroke-linecap="round"/>
        <path d="M110 33L119 14H131L139 33" stroke="#516877" stroke-width="4" fill="none"/>
        <path d="M142 128C244 143 128 189 188 168" stroke="#2c4152" stroke-width="4" fill="none"/>
        <ellipse cx="201" cy="165" rx="16" ry="10" fill="#304459" transform="rotate(-13 201 165)"/>
        <rect x="88" y="26" width="${60+24*inf}" height="${110+10*inf}" rx="${18+10*inf}" fill="url(#${u}cuff)" stroke="#225478" stroke-width="2"/>
        <rect x="${96+4*inf}" y="34" width="${44+16*inf}" height="90" rx="8" fill="#eef4f8" stroke="#c3d2de"/>
        <rect x="${96+4*inf}" y="${34+86*(1-bv)}" width="${44+16*inf}" height="${86*bv+4}" rx="8" fill="#afd8ea"/>
        <text x="${118+12*inf}" y="62" text-anchor="middle" font-size="10" fill="#33506a">ヘパリン加</text><text x="${118+12*inf}" y="76" text-anchor="middle" font-size="10" fill="#33506a">生食 500</text>
        <circle cx="190" cy="70" r="29" fill="#293c4b"/>
        <circle cx="190" cy="70" r="26" fill="#fff" stroke="#55606a" stroke-width="2"/>${Array.from({length:13},(_,i)=>`<path transform="rotate(${i*13.5-117} 190 70)" d="M190 47v${i%3?3:5}" stroke="#253c4c" stroke-width="1.2"/>`).join('')}<circle cx="190" cy="70" r="3" fill="#324959"/><path d="M190 70L${190+20*Math.cos(Math.PI*(1.15-.9*clamp(al.bagP/300,0,1.1)))} ${70-20*Math.sin(Math.PI*(1.15-.9*clamp(al.bagP/300,0,1.1)))}" stroke="${al.bagP>=250?'#18804a':'#e4572e'}" stroke-width="3" stroke-linecap="round"/>
        <path d="M172 82a26 26 0 0 1 0 -24" stroke="#e4572e" stroke-width="4" fill="none"/><path d="M200 46a26 26 0 0 1 14 14" stroke="#18804a" stroke-width="4" fill="none"/>
        <text x="218" y="113" text-anchor="middle" font-size="11" fill="var(--mut)">${al.bagP} mmHg</text>
        <path d="M120 ${135+10*inf}V174" stroke="#688394" stroke-width="6"/><rect x="114" y="147" width="12" height="23" rx="4" fill="#ebf5fa" stroke="#6a8192"/><path d="M116 161h8v6h-8z" fill="#8dc8e5"/>`;
      // 高さ：患者の静脈軸は y=250。1 cm = 2 px
      const ty=250-lv*2.2;
      q('.a-td').innerHTML=`<path d="M120 174V${ty}" stroke="#9fc3e3" stroke-width="4" fill="none"/>
        <rect x="52" y="${ty-10}" width="58" height="20" rx="4" fill="url(#${u}p)" stroke="#697987"/>
        <rect x="99" y="${ty-17}" width="54" height="34" rx="6" fill="#627c8c" stroke="#385465"/>
        <rect x="104" y="${ty-12}" width="70" height="24" rx="6" fill="#f5f6f2" stroke="#55606a" stroke-width="2"/><rect x="140" y="${ty-7}" width="14" height="14" rx="3" fill="#2f6fb3"/>
        <text x="139" y="${ty+34}" text-anchor="middle" font-size="10" fill="var(--mut)">トランスデューサ</text>
        <g transform="translate(176 ${ty})"><circle r="9" fill="#fff" stroke="#55606a" stroke-width="2"/><path d="${al.sc==='pt'?'M-7 0H7':'M0 -7V7'}" stroke="#2a9a58" stroke-width="4"/></g>
        <text x="197" y="${ty>260?218:ty-15}" font-size="10" fill="${al.sc==='air'?'#c2401b':'var(--mut)'}">${al.sc==='air'?'大気に開放（患者側は閉）':'三方活栓：患者側'}</text>
        ${al.bubble?`<circle cx="158" cy="${ty}" r="5" fill="#fff" stroke="#3b7dd8" stroke-width="2"/>`:''}
        <path d="M60 250H493" stroke="#c99b2b" stroke-opacity=".75" stroke-width="1.5" stroke-dasharray="6 5"/><text x="490" y="244" font-size="10" fill="#a8681a" text-anchor="end">静脈軸（第4肋間・中腋窩線）</text>
        ${lv?`<path d="M90 250V${ty}" stroke="#c2401b" stroke-width="2" marker-end=""/><text x="48" y="${(250+ty)/2+4}" text-anchor="end" font-size="11" fill="#c2401b">${lv>0?'+':''}${lv} cm</text>`:''}`;
      q('.a-pt').innerHTML=`<rect x="261" y="268" width="254" height="94" rx="13" fill="#dfeaf1"/>
        <image href="artwork/forearm.webp" transform="translate(264 357) scale(1 -1)" width="251" height="83" preserveAspectRatio="none"/>
        <rect x="375" y="311" width="37" height="27" rx="5" fill="#fff" fill-opacity=".42" stroke="#f8fafb" stroke-width="3"/>
        <circle cx="399" cy="327" r="2.6" fill="#934536"/>
        <text x="389" y="378" text-anchor="middle" font-size="12" fill="var(--mut)">右前腕（橈骨動脈）</text>
        ${al.cath==='out'?'<circle cx="399" cy="327" r="12" fill="#ae2526" opacity=".8"/><text x="399" y="290" stroke="white" stroke-width="3" paint-order="stroke" text-anchor="middle" font-size="12" font-weight="700" fill="#ab2025">出血</text>':''}`;
      const bl=al.blood>.15;
      const hub=al.cath==='out'?350:373;
      const line=`M184 ${ty}C235 ${ty} 230 300 275 300${al.under?' C320 300 257 352 314 344':''}L${hub} 325`;
      q('.a-line').innerHTML=`<path d="${line}" fill="none" stroke="#557789" stroke-width="7"/>
        <path d="${line}" fill="none" stroke="${bl?'#b23a2e':'#b2d9ec'}" stroke-width="5"/>
        <path d="${line}" transform="translate(0 -1.5)" fill="none" stroke="#fff" opacity=".7"/>
        <g transform="translate(${hub} 325) rotate(4)"><path d="M12 0H26" stroke="#a2a5aa" stroke-width="3"/><rect x="-4" y="-5" width="18" height="10" rx="2" fill="#9bd7f6" stroke="#366a8c"/><path d="M0 -4V4M4 -4V4" stroke="#f8ffff" stroke-width="2"/></g>
        ${al.kink?'<path d="M326 313l9 10 -3 -13 10 11" stroke="#e4572e" stroke-width="4" fill="none"/><text x="324" y="286" stroke="white" stroke-width="3" paint-order="stroke" font-size="12" fill="#aa3513" font-weight="700">屈曲</text>':''}`;
      const bs=q('.c-bp');if(+bs.value!==al.bagP)bs.value=String([300,200,100,0].reduce((a,b)=>Math.abs(b-al.bagP)<Math.abs(a-al.bagP)?b:a));
      const hs=q('.c-h');if(+hs.value!==al.tdH)hs.value=String(al.tdH);
      q('.c-sc').textContent=al.sc==='pt'?'三方活栓：患者側（大気に開放する）':'三方活栓：大気に開放中（患者側に戻す）';q('.c-sc').classList.toggle('bad',al.sc==='air');
      const wb=q('.a-warn');const w=al.cath==='out'?'カテーテルが抜けかけて出血しています':al.blood>.5?'回路に血液が逆流しています（加圧が足りない）':'';wb.textContent=w;wb.classList.toggle('show',!!w);
      q('.a-note').textContent=`加圧バッグ ${al.bagP} mmHg・残り約 ${Math.round(al.bagV)} mL／フラッシュ ${al.bagP>=250?'約 3 mL/h':'不十分'}`;
    }
    q('.a-val').textContent=s.flat?`${Math.round(s.sys)}`:`${Math.round(s.sys)}/${Math.round(s.dia)}`;q('.a-map').textContent=s.flat?'（ゼロ点の表示）':`(${Math.round(s.map)})`;
  }
  return{node:n,update(rdt){const now=performance.now(),dt=Math.min(.2,(now-last)/1000);last=now;acc+=dt*120;while(acc>=1){acc-=1;sample(1/120)}draw();paint()}};
}
/* 道場のベッドサイドモニターに、表示される ART を渡す */
function feedMonitor(al,p){const s=shown(al,p);p.ov={hr:Math.round(p.hr),bp:`${Math.round(s.sys)}/${Math.round(s.dia)}`,map:`(${Math.round(s.map)})`,spo2:Math.round(p.spo2),rr:Math.round(p.rr),abp:true};p.ovM=s.map}
const cuff=p=>{const r=()=>Math.round((Math.random()-.5)*6);const s=Math.round(p.sbp)+r(),d=Math.round(p.dbp)+r();return{s,d,m:Math.round((s+2*d)/3)}};

/* ================= 講義 ================= */
const LECTURE=[
{id:'a-sys',title:'Aラインのしくみ',part:'基礎',try:'a0',point:'回路は<b>カテーテル → 延長チューブ → 三方活栓 → トランスデューサ → 加圧バッグ</b>。<br>加圧バッグは <b>300 mmHg</b>。これでフラッシュ装置から約 3 mL/h が流れ、血液が逆流しない。',html:`
  <p>動脈ラインは、動脈に入れたカテーテルの圧を、液体で満たした回路を通してトランスデューサ（圧センサー）に伝え、モニターに波形として出します。1拍ごとの血圧と、動脈血の採血ができます。</p>
  <div class="key"><b>加圧バッグ</b>ヘパリン加生理食塩液（施設によって生食のみ）を 300 mmHg で加圧します。動脈圧より高いので、フラッシュ装置から少しずつ（約 3 mL/h）流れ続け、血液が回路に逆流しません。</div>
  <div class="key"><b>フラッシュ装置</b>トランスデューサについているタブ（またはつまみ）を引くと、バッグの圧がそのまま回路にかかり、勢いよく流れます。回路をきれいにするときと、矩形波テストに使います。</div>
  <p>回路の中は<b>空気ゼロ</b>が原則。気泡は波形をなまらせ、患者に入れば空気塞栓の危険があります。</p>`,
 quiz:[{q:'加圧バッグの圧はどれくらいにする？',o:['50 mmHg','150 mmHg','300 mmHg','加圧しない'],a:2,ex:'動脈圧より十分高い 300 mmHg で、逆流を防ぎつつ持続的に少量流します。'}]},
{id:'a-zero',title:'ゼロ点と高さ',part:'基礎',try:'a1',point:'ゼロ点は<b>三方活栓を大気に開放</b>してモニターを 0 に。<br>高さは<b>静脈軸（第4肋間・中腋窩線）</b>。トランスデューサが 10 cm 低いと約 <b>7 mmHg 高く</b>出る。',html:`
  <p>トランスデューサは、大気圧を 0 として圧を測ります。そのための操作が<b>ゼロ点校正</b>です。</p>
  <ol><li>トランスデューサを静脈軸（第4肋間と中腋窩線の交わるところ）の高さに合わせる</li><li>三方活栓を回して、患者側を閉じ、トランスデューサを大気に開放する</li><li>モニターの「ゼロ点」を押し、0 mmHg になったのを確かめる</li><li>三方活栓を患者側に戻し、波形が戻ったのを確かめる</li></ol>
  <div class="formula">1 cm の高さの差 ≒ 0.74 mmHg（10 cm で約 7〜8 mmHg）</div>
  <p>トランスデューサが<b>低いと高く</b>、<b>高いと低く</b>出ます。ベッドの高さを変えたとき、体位変換、トランスデューサが外れて落ちたときに起こります。数字がおかしいとき、治療を変える前に、まず高さとゼロ点を確認します。</p>`,
 quiz:[{q:'トランスデューサがベッドから落ちて、静脈軸より 40 cm 低くなった。表示はどうなる？',o:['約 30 mmHg 低く出る','約 30 mmHg 高く出る','変わらない','波形が消える'],a:1,ex:'40 × 0.74 ≒ 30 mmHg 高く出ます。降圧薬を始める前に高さを確認。'}]},
{id:'a-damp',title:'波形となまり（矩形波テスト）',part:'波形',try:'a2',point:'フラッシュを引いて離したとき、<b>1.5〜2回の振動</b>で戻れば適正。<br>振動しない＝<b>オーバーダンピング</b>（気泡・凝血・屈曲）、何度も振動＝<b>アンダーダンピング</b>。平均血圧は比較的保たれる。',html:`
  <p>回路の性質は、<b>矩形波テスト（フラッシュテスト）</b>で確かめます。フラッシュを引くと圧が 300 付近に張り付き、離した瞬間に下がって振動し、元の波形に戻ります。</p>
  <table><thead><tr><th>振動</th><th>状態</th><th>波形と数字</th><th>主な原因</th></tr></thead><tbody>
  <tr><td>1.5〜2回</td><td>適正</td><td>重複切痕（ノッチ）が見える</td><td>—</td></tr>
  <tr><td>ほとんどない</td><td>オーバーダンピング（なまり）</td><td>丸くなまる。収縮期が<b>低く</b>、拡張期が<b>高く</b>出る</td><td>気泡、凝血、屈曲、加圧不足、やわらかすぎる回路</td></tr>
  <tr><td>何度も</td><td>アンダーダンピング</td><td>とがって跳ねる。収縮期が<b>高く</b>出る</td><td>長すぎる・つなぎ足した延長チューブ、頻脈</td></tr></tbody></table>
  <p>どちらでも<b>平均血圧（MAP）</b>は比較的正確です。昇圧薬・降圧薬の判断は MAP と、カフ血圧（NIBP）との比較で行います。</p>`,
 quiz:[{q:'フラッシュテストでほとんど振動せず、ゆっくり戻った。いちばん考えるべきことは？',o:['昇圧薬を増やす','回路の気泡や凝血を探す','延長チューブを足す','ゼロ点を変えずに経過観察'],a:1,ex:'オーバーダンピング。収縮期が低く見えているだけかもしれません。'}]},
{id:'a-trouble',title:'トラブルと対応',part:'波形',try:'a3',point:'数字がおかしいとき：<b>患者（カフ血圧・脈）→ 高さ → ゼロ点 → 波形（フラッシュテスト）→ 回路</b>の順。<br>回路に血液が逆流していたら<b>加圧バッグ</b>を確認。',html:`
  <ul><li><b>気泡</b>：三方活栓から抜く。フラッシュで患者側に押し込まない。</li>
  <li><b>凝血・詰まり</b>：まず逆血を引いて、引けたらフラッシュ。引けなければ入れ替え。</li>
  <li><b>屈曲</b>：手首の固定・体位で折れやすい。シーネで固定する。</li>
  <li><b>加圧バッグの圧が下がった・空になった</b>：血液が逆流し、固まってラインがだめになる。すぐに 300 mmHg に戻し、回路をフラッシュ。</li>
  <li><b>抜去・接続外れ</b>：動脈なので<b>大量に出血</b>します。刺入部を圧迫し、すぐに人を呼ぶ。接続部はロック式でしっかり。</li></ul>
  <p>カフ血圧と大きく違うときは、どちらが正しいかを決めつけず、上の順で確かめます。</p>`,
 quiz:[{q:'回路の中に血液が上がってきている。最初に確認するのは？',o:['ゼロ点','加圧バッグの圧','モニターのアラーム設定','延長チューブの長さ'],a:1,ex:'加圧が足りないと逆流します。300 mmHg に戻して回路を流します。'}]},
{id:'a-draw',title:'採血のしかた',part:'運用',point:'デッドスペースを<b>捨て血</b>してから採血、終わったら回路を<b>フラッシュ</b>して波形を確認。<br>空気を入れない・三方活栓を戻し忘れない。',html:`
  <ol><li>手指衛生・手袋。三方活栓のキャップを外し、消毒</li><li>回路内の生食を含む血液（デッドスペースの2〜3倍）を引いて捨てる（閉鎖式回路では戻す）</li><li>必要な量を採血。血ガスはヘパリン入りシリンジで空気を抜く</li><li>三方活栓を戻し、フラッシュで回路をきれいにする（患者側へ、採血口からは押し出して捨てる）</li><li>波形が戻ったか、矩形波テストで確認</li></ol>
  <p>捨て血が足りないと、生食で薄まった値（Hb・電解質）が出ます。採血のたびに数 mL ずつ失血することも忘れずに（小児では特に）。</p>`,
 quiz:[{q:'Aラインからの採血のあと、最後にやることは？',o:['加圧バッグを外す','フラッシュして波形を確かめる','ゼロ点の高さを変える','三方活栓を大気に開放したままにする'],a:1,ex:'回路に血液を残すと固まってなまりの原因になります。'}]}
];

/* ================= シナリオ ================= */
const hold=(ctx,dt,k,c,sec)=>{ctx.s['h_'+k]=c?(ctx.s['h_'+k]||0)+dt:0;return ctx.s['h_'+k]>=sec};
const AACT={
  cuff:{l:'カフ（NIBP）で測る',f:ctx=>{const c=cuff(ctx.patient),s=shown(ctx.s.al,ctx.patient);ctx.s.cuffT=ctx.t;ctx.log(`カフ血圧 ${c.s}/${c.d}（${c.m}）／Aライン ${Math.round(s.sys)}/${Math.round(s.dia)}（${Math.round(s.map)}）`,'info');ctx.s.cuffN=(ctx.s.cuffN||0)+1}},
  pulse:{l:'脈を触れる・患者を見る',f:ctx=>{const p=ctx.patient,m=p.map;ctx.log(`橈骨動脈はしっかり触れる。${m<65?'手足が冷たく、ぼんやりしている':'顔色はよく、会話できる'}。脈拍 ${Math.round(p.hr)}。${ctx.s.al.cath==='out'?'刺入部から出血している。':''}`,'info');ctx.s.looked=true}},
  pressor:{l:'昇圧薬を増やす',f:ctx=>{ctx.s.pressor=1;ctx.log('ノルアドレナリンを増量した','');ctx.sc.onPressor&&ctx.sc.onPressor(ctx)}},
  anti:{l:'降圧薬を始める',f:ctx=>{ctx.s.anti=1;ctx.log('ニカルジピンを開始した','');ctx.sc.onAnti&&ctx.sc.onAnti(ctx)}},
  call:{l:'上級医に報告する',f:ctx=>{const s=shown(ctx.s.al,ctx.patient);ctx.log(ctx.sc.callReply?ctx.sc.callReply(ctx):`上級医「Aラインで ${Math.round(s.sys)}/${Math.round(s.dia)}（${Math.round(s.map)}）ね。カフと比べた？ 高さとゼロ点、波形も見てから教えて」`,'call')}}
};
const aActs=ks=>ks.map(k=>AACT[k]);
const PTA=o=>Object.assign({label:'患者',weight:60,baseMap:85,baseHr:88,spo2:97},o);
function build(ctx,al,opt={}){
  const p=ctx.patient;ctx.s.al=al;
  const v=renderAline(al,p,{onChange:(k,x)=>{const f=ctx.sc.onLine;f&&f(ctx,k,x);
    if(k==='zero')ctx.log(`ゼロ点校正（トランスデューサは${x===0?'静脈軸':x>0?`静脈軸より ${x} cm 高い`:`静脈軸より ${-x} cm 低い`}）`,'');
    if(k==='zeroNG')ctx.log('大気に開放していないのにゼロ点を押した','');
    if(k==='flush'){const d=x;ctx.log(`矩形波テスト：${d>.25?'振動せずゆっくり戻る（オーバーダンピング）':d<-.2?'何度も振動して戻る（アンダーダンピング）':'1〜2回振動して戻る（適正）'}`,'info');ctx.s.flushes=(ctx.s.flushes||0)+1;ctx.s.lastFlushD=d}
    if(k==='flushBubble'&&ctx.s.bubSeen)ctx.deduct('flushbub',15,'気泡を見つけたのに、抜かずにフラッシュした（患者側へ押し込む危険）');
    if(k==='sc')ctx.log(x==='air'?'三方活栓を大気に開放':'三方活栓を患者側に戻した','');
    if(k==='height')ctx.log('トランスデューサの高さ：'+HOPT.find(h=>h[0]===x)[1],'');
    if(k==='bagP')ctx.log(`加圧バッグ ${x} mmHg`,'');
    if(k==='bubble')ctx.log('三方活栓から気泡を抜いた','ok');
    if(k==='asp')ctx.log('逆血を引いて詰まりをとり、フラッシュした','ok');
    if(k==='trace'){ctx.s.traced=ctx.t;if(x.some(t=>/気泡/.test(t)))ctx.s.bubSeen=1}
  }});
  const tray=opt.tray?el(`<div class="tray">${opt.tray}</div>`):null;
  return{nodes:[v.node,...(tray?[tray]:[])],tick:dt=>{tickLine(al,dt);opt.tick&&opt.tick(dt);if(ctx.s.sc0===undefined)ctx.s.sc0=al.sc;if(al.sc==='air')ctx.s.airT=(ctx.s.airT||0)+dt;else ctx.s.airT=0;feedMonitor(al,p)},update:r=>v.update(r)};
}
const SCN=[
{id:'a0',title:'操作練習：Aラインの準備と確認',tag:'基本操作',lv:'入門',summary:'はじめての人向け。加圧・高さ・ゼロ点・矩形波テスト・カフとの比較を順に。',
 speed:2,timeout:1800,patient:PTA({label:'65歳 男性',dx:'術後（安定）'}),monitor:{abp:true},
 lead:`<p>操作の練習用シナリオです。術後の患者さんに、右橈骨動脈から Aライン が入ったところです。回路はつながっていますが、まだ準備の途中です。</p>`,
 order:`<div class="rx">動脈ライン：圧モニタリング</div>`,
 steps:[['bag','① 加圧バッグを 300 mmHg にする'],['level','② トランスデューサを静脈軸の高さに合わせる'],['air','③ 三方活栓を大気に開放する'],['zero','④ ゼロ点校正をする'],['back','⑤ 三方活栓を患者側に戻す'],['flush','⑥ 矩形波テストをする'],['cuff','⑦ カフ血圧と比べる']],
 tips:['① 「加圧バッグ」を 300 mmHg に。ゲージの針が緑の範囲に入る。','② 「トランスデューサの高さ」を「静脈軸（第4肋間・中腋窩線）」に。','③ 「三方活栓：患者側（大気に開放する）」を押す。モニターの ART が平らになる。','④ 「ゼロ点校正」を押す。0 mmHg になったのを確認。','⑤ もう一度三方活栓のボタンで患者側に戻す。波形が戻る。','⑥ 「フラッシュ（矩形波テスト）」。拡大波形で、1〜2回振動して戻れば適正。','⑦ 右の「カフ（NIBP）で測る」。Aラインと大きく違わないか確かめる。'],
 acts:aActs(['cuff','pulse']),
 build(ctx){return build(ctx,newLine({bagP:100,tdH:-10,zeroOff:6,zeroed:false}))},
 onLine(ctx,k,x){const al=ctx.s.al;if(k==='sc'&&x==='air'&&al.tdH===0)ctx.mark('air');if(k==='zero'&&x===0)ctx.mark('zero');if(k==='sc'&&x==='pt'&&ctx.marks.has('zero'))ctx.mark('back');if(k==='flush'&&ctx.marks.has('back')&&Math.abs(x)<.25)ctx.mark('flush')},
 check(ctx){const al=ctx.s.al;if(al.bagP>=300)ctx.mark('bag');if(al.tdH===0)ctx.mark('level');if(ctx.s.cuffT!=null&&ctx.marks.has('back'))ctx.mark('cuff');
   if(ctx.marks.size>=7&&!ctx.s.fin){ctx.s.fin=1;ctx.log('すべての課題を達成しました。「終了して評価」で結果を確認できます。','ok')}},
 debrief:`<ul><li>準備は「<b>加圧 300 → 高さ → 大気に開放 → ゼロ点 → 患者側へ → 矩形波テスト → カフと比較</b>」。</li><li>ゼロ点を押しても、三方活栓を戻し忘れると波形は出ません。</li><li>数字が出たら、一度はカフ血圧と比べる習慣を。</li></ul>`},
{id:'a1',title:'血圧 170？ まず高さを見る',tag:'高さ',lv:'基本',summary:'トランスデューサが落ちて高く出ている。降圧薬の前に確認する。',
 speed:2,timeout:1200,patient:PTA({label:'72歳 女性',dx:'大腸術後',baseMap:84}),monitor:{abp:true},
 lead:`<p>72歳女性、大腸の術後1日目。Aラインで血圧 120/68 前後で安定していました。</p><p>清拭のあと、看護師から連絡が入ります。</p>`,
 order:`<div class="rx">収縮期血圧 160 以上が続けば ニカルジピン開始（上級医に確認）</div>`,
 steps:[['cuff','カフ血圧と比べる'],['level','トランスデューサを静脈軸に戻す'],['ok','Aラインとカフが合っていることを確かめる']],
 ev:[{c:c=>c.s.fell,msg:'看護師「先生、Aラインの血圧が 170 あります！ 降圧薬、始めますか？」'}],acts:aActs(['cuff','pulse','anti','call']),
 hint:`<p>急に数字が変わったときは、治療の前に<b>測り方</b>を疑います。カフで測ってみる、トランスデューサの高さを見る。</p>`,
 build(ctx){const al=newLine();return build(ctx,al,{tick:()=>{if(!ctx.s.fell&&ctx.t>=20){ctx.s.fell=ctx.t;al.tdH=-40;ctx.log('清拭のときにトランスデューサのホルダーが外れ、ベッドの下に落ちた','info')}}})},
 onAnti(ctx){if(ctx.s.al.tdH!==0)ctx.finish(false,'トランスデューサの位置のずれによる見かけの高血圧に、降圧薬を始めてしまいました。');else ctx.deduct('anti',20,'血圧は正常なのに降圧薬を始めた')},
 callReply:ctx=>ctx.s.al.tdH!==0?'上級医「急に 170？ カフと比べた？ トランスデューサの高さ、見てきて」':'上級医「カフと合ってるなら大丈夫。降圧薬はいらないね」',
 check(ctx,dt){const al=ctx.s.al;if(!ctx.s.fell)return;
   if(ctx.s.cuffT>ctx.s.fell)ctx.mark('cuff');if(al.tdH===0)ctx.mark('level');
   if(ctx.marks.has('level')&&ctx.s.cuffT!=null&&ctx.s.cuffT>ctx.s.levT){ctx.mark('ok');ctx.finish(true,'見かけの高血圧に気づき、高さを直して確認できました。')}
   if(al.tdH===0&&ctx.s.levT==null)ctx.s.levT=ctx.t;},
 debrief:`<ul><li>トランスデューサが 40 cm 下に落ちると、表示は約 30 mmHg 高くなります。</li><li>数字が急に変わったら、<b>カフ血圧・脈・患者の様子</b>と比べ、<b>高さとゼロ点</b>を確認してから治療を決めます。</li><li>トランスデューサはベッドではなく、点滴棒やベッド柵の専用ホルダーに。ベッドの高さを変えたら合わせ直します。</li></ul>`},
{id:'a2',title:'血圧が下がった？ 波形がなまっている',tag:'なまり',lv:'応用',summary:'気泡によるオーバーダンピング。矩形波テストで見抜き、気泡を抜く。',
 speed:2,timeout:1200,patient:PTA({label:'68歳 男性',dx:'敗血症（回復期）',baseMap:80,baseHr:92}),monitor:{abp:true},
 lead:`<p>68歳男性、敗血症の回復期で、ノルアドレナリンは少量です。さっき回路を交換しました。</p><p>交換のあとから、Aラインの収縮期血圧が低めに出ています。</p>`,
 order:`<div class="rx">MAP 65 以上を目標。下回ればノルアドレナリンを増量</div>`,
 steps:[['flush','矩形波テストでなまりを確かめる'],['bubble','回路をたどり、気泡を三方活栓から抜く'],['flush2','もう一度矩形波テストで適正を確かめる'],['cuff','カフ血圧と比べる']],
 ev:[{t:3,msg:'看護師「Aラインで 92/70 です。収縮期が下がってきてるので、ノルアド増やしますか？」'}],acts:aActs(['cuff','pulse','pressor','call']),
 hint:`<p>収縮期だけ低く、拡張期は高め、平均は保たれている……は<b>なまり</b>のサイン。フラッシュを引いて離して、振動のしかたを見ます。</p><p>気泡は<b>三方活栓から抜く</b>。フラッシュで患者に押し込まないこと。</p>`,
 build(ctx){return build(ctx,newLine({bubble:true}))},
 onPressor(ctx){ctx.deduct('pressor',20,'MAP は保たれているのに、なまった収縮期を見て昇圧薬を増やした')},
 onLine(ctx,k,x){if(k==='flush'){if(x>.25)ctx.mark('flush');else if(ctx.marks.has('bubble'))ctx.mark('flush2')}if(k==='bubble'){ctx.mark('bubble');if(!ctx.marks.has('flush'))ctx.log('先に矩形波テストで確かめると、原因がはっきりします','info')}},
 check(ctx){if(ctx.s.cuffT!=null)ctx.mark('cuff');if(['bubble','flush2','cuff'].every(k=>ctx.marks.has(k)))ctx.finish(true,'なまりの原因を取り除き、正しい波形に戻せました。')},
 debrief:`<ul><li>オーバーダンピングでは<b>収縮期が低く、拡張期が高く</b>出て、<b>平均はほぼ保たれます</b>。</li><li>原因は気泡・凝血・屈曲・加圧不足。<b>矩形波テスト</b>で見抜けます。</li><li>収縮期の数字だけで昇圧薬を増やさない。MAP とカフ血圧で判断します。</li></ul>`},
{id:'a3',title:'回路に血が上がってくる',tag:'加圧バッグ',lv:'応用',summary:'加圧バッグの圧が抜けている。固まる前に 300 mmHg に戻して流す。',
 speed:2,timeout:1200,patient:PTA({label:'55歳 女性',dx:'くも膜下出血術後',baseMap:88}),monitor:{abp:true},
 lead:`<p>55歳女性、くも膜下出血の術後。厳密な血圧管理のため Aライン が入っています。</p><p>夜間の巡回で、ベッドサイドに来ました。</p>`,
 order:`<div class="rx">収縮期 140 未満で管理（Aライン）</div>`,
 steps:[['notice','回路への血液の逆流に気づく'],['bag','加圧バッグを 300 mmHg に戻す'],['clear','逆血を引いて流し、回路をきれいにする'],['flush','矩形波テストで適正を確かめる']],
 ev:[{t:3,msg:'看護師「さっきからAラインの波形が少し丸い気がするんです」'}],acts:aActs(['cuff','pulse','call']),
 hint:`<p>加圧バッグのゲージを見てください。圧が足りないと動脈血が回路に上がってきて、そのうち固まります。</p>`,
 build(ctx){return build(ctx,newLine({bagP:60,blood:.6,bagV:300}))},
 onLine(ctx,k,x){if(k==='trace'&&x.some(t=>/逆流/.test(t)))ctx.mark('notice');if(k==='bagP'&&x>=300)ctx.mark('notice');if(k==='asp'||(k==='flush'&&ctx.s.al.bagP>=300&&ctx.s.al.clot<.05))ctx.mark('clear');if(k==='flush'&&ctx.marks.has('bag')&&Math.abs(x)<.25)ctx.mark('flush');if(k==='aspFail')ctx.finish(false,'固まってしまい、Aラインを入れ替えることになりました。')},
 check(ctx){const al=ctx.s.al;if(al.bagP>=300)ctx.mark('bag');if(al.clot>=.95&&!ctx.s.lost){ctx.s.lost=1;ctx.finish(false,'回路が固まり、Aラインが使えなくなりました。');return}
   if(['bag','clear','flush'].every(k=>ctx.marks.has(k)))ctx.finish(true,'固まる前に加圧を戻し、回路を回復できました。')},
 debrief:`<ul><li>加圧バッグは<b>空になる・圧が抜ける</b>とすぐに血液が逆流し、数分で固まり始めます。</li><li>巡回では<b>バッグの圧と残量</b>も見ます。残りが少なければ早めに交換。</li><li>固まりかけたら、まず逆血を引く。引けなければ無理にフラッシュせず、入れ替えを相談します。</li></ul>`},
{id:'a4',title:'カフと合わない（ゼロ点のずれ）',tag:'ゼロ点',lv:'応用',summary:'ケーブルをつなぎ直したあと、ずっと高めに出ている。ゼロ点をとり直す。',
 speed:2,timeout:1200,patient:PTA({label:'80歳 男性',dx:'心不全',baseMap:76,baseHr:84}),monitor:{abp:true},
 lead:`<p>80歳男性、心不全で ICU 管理中。CT から戻り、Aラインのケーブルをモニターにつなぎ直しました。</p><p>その後、Aラインの値がカフよりいつも高めです。</p>`,
 order:`<div class="rx">MAP 65〜80 で管理。80 を超えれば利尿・血管拡張を検討（上級医）</div>`,
 steps:[['cuff','カフ血圧と比べる'],['level','トランスデューサが静脈軸にあることを確かめる'],['zero','大気に開放してゼロ点をとり直す'],['back','三方活栓を患者側に戻す'],['ok','カフと合うことを確かめる']],
 ev:[{t:3,msg:'看護師「Aラインで MAP 92 です。カフだと 76 なんですけど、どっちを信じれば……」'}],acts:aActs(['cuff','pulse','anti','call']),
 hint:`<p>高さが正しいのに、いつも一定の差がある → <b>ゼロ点のずれ</b>を疑います。移動やケーブルのつなぎ直しのあとはゼロ点をとり直します。</p>`,
 build(ctx){return build(ctx,newLine({zeroOff:16,zeroed:false}))},
 onAnti(ctx){ctx.deduct('anti',20,'ずれた値をもとに血管拡張薬を始めた')},
 onLine(ctx,k,x){const al=ctx.s.al;if(k==='sc'&&x==='air'&&al.tdH===0)ctx.mark('level');if(k==='zero'){if(x===0)ctx.mark('zero');else ctx.deduct('zeroH',10,'静脈軸からずれた高さでゼロ点をとった')}if(k==='sc'&&x==='pt'&&ctx.marks.has('zero'))ctx.mark('back')},
 check(ctx,dt){if(ctx.s.cuffT!=null)ctx.mark('cuff');if(ctx.marks.has('back')&&ctx.s.cuffT>(ctx.s.zt??1e9)){ctx.mark('ok');ctx.finish(true,'ゼロ点をとり直し、カフと合う値に戻せました。')}if(ctx.marks.has('back')&&ctx.s.zt==null)ctx.s.zt=ctx.t;
   if(hold(ctx,dt,'air',ctx.s.al.sc==='air',120))ctx.deduct('airlong',10,'大気に開放したまま2分以上（波形が見えない）')},
 debrief:`<ul><li>高さが合っていて、<b>一定の差</b>がずっと続くならゼロ点のずれ。</li><li>ゼロ点は<b>勤務の始め・移動のあと・ケーブルのつなぎ直しのあと</b>にとり直します。</li><li>大気に開放している間は波形が見えません。終わったらすぐ患者側に戻します。</li></ul>`},
{id:'a5',title:'刺入部から出血している',tag:'トラブル',lv:'総合',summary:'カテーテルが抜けかけ。まず圧迫、人を呼ぶ。波形の消失に気づく。',
 speed:1,timeout:600,patient:PTA({label:'45歳 男性',dx:'せん妄・術後',baseMap:86,baseHr:104}),monitor:{abp:true},
 lead:`<p>45歳男性、術後せん妄で落ち着かず、手を何度も動かしています。右橈骨動脈に Aライン。</p>`,
 order:`<div class="rx">動脈ライン：圧モニタリング</div>`,
 steps:[['see','波形の消失と出血に気づく'],['press','刺入部を圧迫する'],['help','人を呼んで上級医に報告する'],['cuff','カフ血圧に切り替えて測る']],
 ev:[{c:c=>c.s.out,msg:'モニター「ART 波形が平坦です」　看護師「先生、シーツが赤い……！」'}],
 acts:[AACT.pulse,{l:'刺入部を圧迫する',f:ctx=>{if(ctx.s.al.cath!=='out'){toast('出血はありません');return}ctx.s.pressT=ctx.t;ctx.mark('press');ctx.log('刺入部の中枢側をガーゼで強く圧迫した','ok')}},
   {l:'人を呼ぶ・上級医に報告',f:ctx=>{if(!ctx.s.out){ctx.log('上級医「了解。せん妄が強ければ抑制ではなく鎮静を相談しよう」','call');return}ctx.log('上級医「すぐ行く！ 圧迫を続けて。カフで血圧を測っておいて」','call');ctx.mark('help')}},AACT.cuff],
 hint:`<p>Aラインは動脈です。抜けると短時間で大量に出血します。波形が消えたら、まず患者の手元を見ます。</p>`,
 build(ctx){const al=newLine();return build(ctx,al,{tick:dt=>{if(!ctx.s.out&&ctx.t>=25){ctx.s.out=ctx.t;al.cath='out';ctx.log('患者が右手を大きく動かした','info')}if(ctx.s.out&&!ctx.s.pressT){ctx.s.loss=(ctx.s.loss||0)+dt*2.5}}})},
 check(ctx,dt){if(!ctx.s.out)return;if(ctx.s.looked&&!ctx.marks.has('see'))ctx.mark('see');if(ctx.marks.has('press'))ctx.mark('see');
   if(ctx.s.pressT&&ctx.s.pressT-ctx.s.out>30&&!ctx.s.dd){ctx.s.dd=1;ctx.deduct('slow',15,'圧迫まで30秒以上かかった')}
   if((ctx.s.loss||0)>200){ctx.finish(false,'圧迫が遅れ、出血が 200 mL を超えました。');return}
   if(ctx.s.cuffT>ctx.s.out)ctx.mark('cuff');
   if(['press','help','cuff'].every(k=>ctx.marks.has(k)))ctx.finish(true,`すぐに圧迫し、出血は約 ${Math.round(ctx.s.loss||0)} mL で止まりました。`)},
 debrief:`<ul><li>波形が急に平坦になったら、<b>機械より先に患者の手元</b>。抜去・接続外れでは動脈性に出血します。</li><li>まず<b>圧迫</b>、それから人を呼ぶ。血圧はカフに切り替えます。</li><li>せん妄の患者では、シーネ固定・ルートの見えにくい配置・鎮静の調整で予防します。</li></ul>`}
];

/* ---- 追加シナリオ（a6〜a11） ---- */
SCN.push(
{id:'a6',title:'採血のあと、波形が丸くなった',tag:'採血',lv:'基本',summary:'回路に残った血液が固まりかけている。逆血を引いてから流す。',
 speed:2,timeout:1200,patient:PTA({label:'70歳 男性',dx:'肺炎・敗血症',baseMap:78,baseHr:96}),monitor:{abp:true},
 lead:`<p>70歳男性、敗血症で ICU 管理中。30分前に Aライン から血ガスを採りました。</p><p>そのあとから、波形が少し丸く見えます。</p>`,
 order:`<div class="rx">MAP 65 以上を目標</div>`,
 steps:[['trace','回路をたどって残った血液に気づく'],['asp','逆血を引いてから流す'],['flush','矩形波テストで適正を確かめる'],['cuff','カフ血圧と比べる']],
 ev:[{t:3,msg:'看護師「採血のあと、フラッシュが少なかったかもしれません……」'}],acts:aActs(['cuff','pulse','pressor','call']),
 hint:`<p>採血のあとは回路をフラッシュして、血液を残さないのが基本。残ると固まり、なまりの原因になります。</p><p>固まりかけたら、いきなり流さず<b>まず逆血を引く</b>。</p>`,
 build(ctx){return build(ctx,newLine({clot:.45,blood:.4}))},
 onPressor(ctx){ctx.deduct('pressor',15,'なまった波形を見て昇圧薬を増やした')},
 onLine(ctx,k,x){if(k==='trace'&&x.some(t=>/逆流|血液/.test(t)))ctx.mark('trace');if(k==='trace'&&ctx.s.al.clot>0)ctx.mark('trace');if(k==='asp')ctx.mark('asp');
   if(k==='flush'&&ctx.s.al.clot>.1&&!ctx.marks.has('asp')&&!ctx.s.fw){ctx.s.fw=1;ctx.log('固まりかけた血液を、引かずに押し流すと血栓を飛ばすおそれがあります','info')}
   if(k==='flush'&&ctx.marks.has('asp')&&Math.abs(x)<.25)ctx.mark('flush')},
 check(ctx){if(ctx.s.cuffT!=null)ctx.mark('cuff');if(['asp','flush','cuff'].every(k=>ctx.marks.has(k)))ctx.finish(true,'回路をきれいにして、正しい波形に戻せました。')},
 debrief:`<ul><li>採血のあとは<b>回路を十分にフラッシュ</b>し、血液を残さない。</li><li>固まりかけたら、まず逆血を引く。引けたら流す。引けなければ入れ替えを相談。</li><li>押し流すと、末梢の動脈に血栓を飛ばすことがあります（橈骨動脈なら手指の虚血）。</li></ul>`},

{id:'a7',title:'収縮期 160、でも平均は正常',tag:'アンダーダンピング',lv:'応用',summary:'長い延長チューブで収縮期だけ跳ねる。MAP とカフで判断し、回路を短くする。',
 speed:2,timeout:1200,patient:PTA({label:'58歳 女性',dx:'くも膜下出血の術後',baseMap:86,baseHr:104}),monitor:{abp:true},
 lead:`<p>58歳女性、くも膜下出血の術後。収縮期 140 未満で管理しています。</p><p>CT から戻ったあと、Aラインの収縮期が高く出ています。延長チューブが継ぎ足されているようです。</p>`,
 order:`<div class="rx">収縮期 140 以上が続けば ニカルジピン開始（上級医に確認）</div>`,
 steps:[['flush','矩形波テストで振動のしかたを見る'],['cuff','カフ血圧と比べる'],['fix','余分な延長チューブを外して回路を短くする'],['flush2','もう一度矩形波テストで適正を確かめる']],
 ev:[{t:3,msg:'看護師「Aラインで収縮期 160 です。降圧薬、始めますか？」'}],
 acts:[AACT.cuff,AACT.pulse,{l:'余分な延長チューブを外す',f:ctx=>{const al=ctx.s.al;if(!al.under){toast('延長チューブはもう短くなっています');return}if(!ctx.s.traced){ctx.log('先に回路をたどって確かめましょう','info');return}al.under=false;ctx.mark('fix');ctx.log('継ぎ足した延長チューブを外し、回路を短くした（外す前後は空気を入れないように）','ok')}},AACT.anti,AACT.call],
 hint:`<p>何度も振動して戻る → アンダーダンピング。収縮期は<b>高く</b>見えますが、平均（MAP）はほぼ正しい。カフと比べ、MAP で判断します。</p>`,
 build(ctx){return build(ctx,newLine({under:true}))},
 onAnti(ctx){if(ctx.s.al.under)ctx.deduct('anti',20,'アンダーダンピングで高く見えている収縮期に、降圧薬を始めた');else ctx.deduct('anti2',10,'正しい血圧なのに降圧薬を始めた')},
 callReply:ctx=>ctx.s.al.under?'上級医「MAP はいくつ？ カフと合ってる？ 波形が跳ねてるなら回路を見て」':'上級医「回路を短くして合ったなら、降圧薬は要らないね」',
 onLine(ctx,k,x){if(k==='flush'){if(x<-.2)ctx.mark('flush');else if(ctx.marks.has('fix')&&Math.abs(x)<.25)ctx.mark('flush2')}},
 check(ctx){if(ctx.s.cuffT!=null)ctx.mark('cuff');if(['fix','flush2','cuff'].every(k=>ctx.marks.has(k)))ctx.finish(true,'見かけの高血圧に気づき、回路を直せました。')},
 debrief:`<ul><li>アンダーダンピングでは<b>収縮期が高く</b>（オーバーシュート）、拡張期はやや低く出ます。<b>MAP は比較的正確</b>。</li><li>原因は長すぎる・継ぎ足した延長チューブ、やわらかい回路、頻脈。回路はできるだけ短く、硬いチューブで。</li><li>降圧の判断は、MAP とカフ血圧で行います。</li></ul>`},

{id:'a8',title:'本当に下がっている',tag:'ショック',lv:'応用',summary:'Aラインは正しい。回路を疑いすぎず、確かめたらすぐ動く。',
 speed:2,timeout:1200,patient:PTA({label:'75歳 男性',dx:'消化管出血',baseMap:56,baseHr:118}),monitor:{abp:true},
 lead:`<p>75歳男性、消化管出血で入院中。夕方から血圧が下がってきたと看護師から連絡がありました。</p>`,
 order:`<div class="rx">MAP 65 未満なら上級医に報告。輸液・輸血の準備</div>`,
 steps:[['cuff','カフ血圧と比べる'],['line','高さと波形を確かめる（矩形波テスト）'],['act','回路の問題でないとわかったら、すぐ報告する'],['up','MAP 65 以上に戻るのを見届ける']],
 ev:[{t:3,msg:'看護師「Aラインで 78/46 です。さっきまで 110 あったんですけど、Aラインがおかしいんでしょうか？」'}],
 acts:[AACT.cuff,AACT.pulse,{l:'上級医に報告する（輸液・輸血）',f:ctx=>{if(ctx.s.called)return;ctx.s.called=ctx.t;ctx.log('上級医「すぐ行く。輸液全開で、輸血の準備を。カフでも同じなら本物だね」','call');ctx.mark('act')}}],
 hint:`<p>カフと合っていて、高さ・波形も正しいなら、<b>本当の低血圧</b>です。回路を何度もいじって時間を使わない。</p>`,
 build(ctx){const p=ctx.patient;return build(ctx,newLine(),{tick:dt=>{if(ctx.s.called&&ctx.t-ctx.s.called>20)p.baseMap=Math.min(76,p.baseMap+dt*.08)}})},
 onLine(ctx,k,x){if(k==='flush'&&Math.abs(x)<.25&&ctx.s.al.tdH===0)ctx.mark('line')},
 check(ctx,dt){const p=ctx.patient;if(ctx.s.cuffT!=null)ctx.mark('cuff');
   if(!ctx.s.called&&hold(ctx,dt,'wait',true,240))ctx.deduct('late',20,'本当の低血圧なのに、報告まで4分以上かかった');
   if((ctx.s.flushes||0)>4&&!ctx.s.fl){ctx.s.fl=1;ctx.deduct('fiddle',5,'正しい回路を何度も確かめて時間を使った')}
   if(ctx.marks.has('act')&&p.map>=65){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=60){ctx.mark('up');ctx.finish(true,'本当の低血圧と見きわめ、すぐに動けました。')}}},
 debrief:`<ul><li>数字を疑うのは大事ですが、<b>カフ・脈・患者の様子</b>がそろって低ければ本物です。</li><li>高さ・ゼロ点・波形は1〜2分で確かめられます。確かめたら、すぐ報告と治療へ。</li><li>Aラインの価値は「急な変化をすぐ見つけられる」こと。疑いすぎて遅れては本末転倒です。</li></ul>`},

{id:'a9',title:'MAP 58、昇圧薬を増やす？',tag:'高さ',lv:'基本',summary:'ベッドを下げたらトランスデューサが高い位置に。見かけの低血圧。',
 speed:2,timeout:1200,patient:PTA({label:'66歳 女性',dx:'敗血症（回復期）',baseMap:76,baseHr:90}),monitor:{abp:true},
 lead:`<p>66歳女性、敗血症の回復期。ノルアドレナリンは少量で、MAP 75 前後でした。</p><p>処置のためにベッドの高さを変えたあと、看護師から連絡です。</p>`,
 order:`<div class="rx">MAP 65 未満ならノルアドレナリン増量</div>`,
 steps:[['cuff','カフ血圧と比べる'],['level','トランスデューサを静脈軸に戻す'],['ok','合っていることを確かめる']],
 ev:[{c:c=>c.s.up,msg:'看護師「Aラインで MAP 58 です。ノルアド増やしますか？」'}],acts:aActs(['cuff','pulse','pressor','call']),
 hint:`<p>ベッドを下げると、点滴棒に付けたトランスデューサは<b>患者より高く</b>なります。高いと低く出ます。</p>`,
 build(ctx){const al=newLine();return build(ctx,al,{tick:()=>{if(!ctx.s.up&&ctx.t>=15){ctx.s.up=ctx.t;al.tdH=20;ctx.log('処置のためにベッドを下げた（トランスデューサは点滴棒に付いたまま）','info')}}})},
 onPressor(ctx){if(ctx.s.al.tdH!==0)ctx.finish(false,'トランスデューサの高さのずれによる見かけの低血圧に、昇圧薬を増やしてしまいました。');else ctx.deduct('pressor',15,'正しい血圧なのに昇圧薬を増やした')},
 check(ctx){const al=ctx.s.al;if(!ctx.s.up)return;if(ctx.s.cuffT>ctx.s.up)ctx.mark('cuff');if(al.tdH===0){ctx.mark('level');if(ctx.s.levT==null)ctx.s.levT=ctx.t}
   if(ctx.marks.has('level')&&ctx.s.cuffT>ctx.s.levT){ctx.mark('ok');ctx.finish(true,'見かけの低血圧に気づき、高さを直せました。')}},
 debrief:`<ul><li>トランスデューサが 20 cm 高いと、約 15 mmHg <b>低く</b>出ます。</li><li>ベッドの高さを変えたら、<b>必ずトランスデューサを静脈軸に合わせ直す</b>。ベッドに固定するタイプならずれにくい。</li><li>昇圧薬を増やす前に、カフと高さを確認。</li></ul>`},

{id:'a10',title:'加圧バッグがもうすぐ空',tag:'加圧バッグ',lv:'基本',summary:'残りが少ない。空になって逆流する前に交換する。',
 speed:5,timeout:1500,patient:PTA({label:'62歳 男性',dx:'心臓外科術後',baseMap:80,baseHr:86}),monitor:{abp:true},
 lead:`<p>62歳男性、心臓外科の術後1日目。夜勤の巡回で Aライン を見ています。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">動脈ライン：圧モニタリング（ヘパリン加生食 500 mL・300 mmHg）</div>`,
 steps:[['notice','加圧バッグの残りが少ないことに気づく'],['swap','逆流が起きる前にバッグを交換する'],['flush','矩形波テストで適正を確かめる']],
 acts:aActs(['cuff','pulse','call']),
 hint:`<p>加圧バッグの残りが少ないと、空になった瞬間に圧が抜けて血液が逆流します。巡回では<b>圧と残量</b>の両方を見ます。</p>`,
 build(ctx){const al=newLine({bagV:14});return build(ctx,al,{tick:dt=>{al.bagV=Math.max(0,al.bagV-dt*.02);if(al.bagV<=0&&!ctx.s.empty){ctx.s.empty=ctx.t;ctx.log('加圧バッグが空になり、圧が抜けた','bad')}}})},
 onLine(ctx,k,x){if(k==='trace'||k==='bagNew')ctx.mark('notice');if(k==='bagNew'){if(ctx.s.empty)ctx.deduct('late',10,'空になってから交換した（逆流が起きた）');ctx.mark('swap');ctx.s.swT=ctx.t}if(k==='flush'&&ctx.marks.has('swap')&&Math.abs(x)<.25)ctx.mark('flush')},
 check(ctx){const al=ctx.s.al;if(al.clot>=.9){ctx.finish(false,'空のまま放置し、回路が固まりました。');return}if(['swap','flush'].every(k=>ctx.marks.has(k)))ctx.finish(true,'空になる前に交換できました。')},
 debrief:`<ul><li>加圧バッグは<b>残量と圧</b>を両方見る。残り 100 mL を切ったら交換の準備。</li><li>交換するときは、新しいバッグの空気を抜いてから回路をつなぎ、300 mmHg に加圧します。</li><li>交換後は矩形波テストと、必要ならゼロ点を確認。</li></ul>`},

{id:'a11',title:'術後の長い夜（Aライン）',tag:'総合',lv:'総合',summary:'ゼロ点のずれ → 採血後の気泡 → 本物の低血圧。見かけと本物を見分け続ける。',
 speed:2,timeout:2400,patient:PTA({label:'68歳 男性',dx:'腹部大動脈瘤の術後',baseMap:84,baseHr:88}),monitor:{abp:true},
 lead:`<p>68歳男性、腹部大動脈瘤の術後。ICU に帰室したところです。夜のあいだ、Aライン の数字が何度か変わります。</p>`,
 order:`<div class="rx">MAP 65〜90。逸脱時は上級医に報告</div>`,
 steps:[['zero','帰室後のゼロ点のずれを直す'],['bubble','採血後の気泡を抜く'],['real','本物の低血圧を見分けて報告する']],
 ev:[{t:3,msg:'看護師「帰室しました。Aラインで MAP 98 です。カフだと 84 なんですけど」'},{c:c=>c.s.ph===2&&!c.s.n2,f:c=>{c.s.n2=1},msg:'看護師「血ガス採りました。……なんだか波形が丸いです」'},{c:c=>c.s.ph===3&&!c.s.n3,f:c=>{c.s.n3=1},msg:'看護師「先生、血圧が下がってきました！ ドレーンからの排液も増えてます」'}],
 acts:[AACT.cuff,AACT.pulse,{l:'上級医に報告する',f:ctx=>{if(ctx.s.ph===3){if(ctx.s.cuffT>ctx.s.p3T){ctx.log('上級医「カフでも低いなら出血だね。すぐ行く、輸血の準備を」','call');ctx.mark('real')}else ctx.log('上級医「カフでも同じ？ 確かめてから教えて」','call')}else ctx.log('上級医「了解。数字がおかしいなら、高さとゼロ点と波形を見て」','call')}}],
 hint:`<p>毎回「カフ → 高さ → ゼロ点 → 波形」。見かけなら直す、本物なら動く。</p>`,
 build(ctx){const al=newLine({zeroOff:14,zeroed:false});ctx.s.ph=1;const p=ctx.patient;
   return build(ctx,al,{tick:dt=>{const s=ctx.s;
     if(s.ph===1&&ctx.marks.has('zero')&&al.sc==='pt'){s.ph=2;s.p2T=ctx.t+60}
     if(s.ph===2&&ctx.t>=s.p2T&&!s.bubSet){s.bubSet=1;al.bubble=true;ctx.log('看護師が Aライン から血ガスを採った','info')}
     if(s.ph===2&&s.bubSet&&!al.bubble){ctx.mark('bubble');s.ph=3;s.p3T=ctx.t+60}
     if(s.ph===3&&ctx.t>=s.p3T){p.baseMap=Math.max(52,p.baseMap-dt*.12);p.baseHr=Math.min(122,p.baseHr+dt*.1)}}})},
 onLine(ctx,k,x){if(k==='zero'&&x===0&&ctx.s.ph===1)ctx.mark('zero')},
 check(ctx,dt){const p=ctx.patient;if(ctx.s.ph===3&&p.map<55&&!ctx.marks.has('real')){ctx.finish(false,'本物の低血圧への対応が遅れました。');return}
   if(['zero','bubble','real'].every(k=>ctx.marks.has(k)))ctx.finish(true,'見かけの変化と本物の変化を見分けて、それぞれに対応できました。')},
 debrief:`<ul><li>Aライン の数字が変わったら、毎回<b>同じ順番</b>で確かめる習慣を。</li><li>見かけ（高さ・ゼロ点・なまり）なら回路を直す。本物ならすぐ報告と治療。</li><li>術後の低血圧＋ドレーン排液の増加は出血を考えます。</li></ul>`}
);

/* ================= 画面 ================= */
const TABS=[['lecture','講義'],['scenario','シナリオ演習'],['free','フリー操作']];
function progressText(){const lec=LECTURE.filter(c=>store.get('lec:'+c.id,false)).length,sc=SCN.filter(s=>store.get('best:'+s.id,null)!=null).length;return `講義 ${lec}/${LECTURE.length}・シナリオ ${sc}/${SCN.length} クリア`}
function freeView(body){
  const sim=new D.Sim();let P,al,v,mon;
  const n=el(`<div class="free"><aside class="play-side"><div class="mon-slot"></div>
    <div class="card"><h3>練習の条件</h3><div class="form"><label>患者の平均血圧<select class="f-m"><option value="65">65（低め）</option><option value="85" selected>85（ふつう）</option><option value="105">105（高め）</option></select></label></div>
      <h3 style="margin:12px 0 6px;font-size:13px;color:var(--mut)">トラブルを起こす</h3>
      <div class="ctl" style="margin:0"><button class="chip bad" data-t="bubble" type="button" aria-pressed="false">気泡</button><button class="chip bad" data-t="kink" type="button" aria-pressed="false">屈曲</button><button class="chip bad" data-t="under" type="button" aria-pressed="false">長い延長チューブ</button><button class="chip bad" data-t="zero" type="button" aria-pressed="false">ゼロ点のずれ</button><button class="chip bad" data-t="bag" type="button" aria-pressed="false">加圧が抜ける</button><button class="chip bad" data-t="drop" type="button" aria-pressed="false">トランスデューサ落下</button><button class="chip bad" data-t="hypo" type="button" aria-pressed="false">循環血液量が少ない</button></div>
      <div class="row" style="margin-top:12px"><button class="btn b-cuff" type="button">カフで測る</button><button class="btn b-reset" type="button">リセット</button></div>
      <p class="note">押したトラブルは色がつき、もう一度押すと戻ります。</p></div>
    <div class="card"><h3>記録</h3><ul class="log"></ul></div></aside><div class="devs dv"></div></div>`);
  body.appendChild(n);D.mod.freeLayout(n);const mk=D.mobileKit(n,()=>P,[['dev','機器'],['side','モニター・記録']],{sim});
  const log=(m,c='')=>$('.log',n).prepend(el(`<li><time>${mmss(sim.t)}</time><span class="${c}">${esc(m)}</span></li>`));
  function setup(){sim.t=0;$('.log',n).innerHTML='';P=new D.Patient({label:'練習用患者',weight:60,baseMap:+$('.f-m',n).value,baseHr:84,spo2:97});al=newLine();
    v=renderAline(al,P,{onChange:(k,x)=>{if(k==='flush')log(`矩形波テスト：${x>.25?'オーバーダンピング':x<-.2?'アンダーダンピング':'適正'}`,'info');if(k==='zero')log('ゼロ点校正');if(k==='bubble')log('気泡を抜いた','ok');if(k==='asp')log('詰まりをとった','ok')}});
    $('.dv',n).innerHTML='';$('.dv',n).appendChild(v.node);const ms=$('.mon-slot',n);ms.innerHTML='';mon=D.monitor(P,{sim,abp:true});ms.appendChild(mon.node);mon.update(1)}
  const TON={bubble:()=>al.bubble,kink:()=>al.kink,under:()=>al.under,zero:()=>al.zeroOff!==0,bag:()=>al.bagP<150,drop:()=>al.tdH<=-40,hypo:()=>!!al.hypo};
  const syncT=()=>$$('[data-t]',n).forEach(b=>{const on=!!(TON[b.dataset.t]&&TON[b.dataset.t]());if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',on)});
  n.addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(!b)return;const t=b.dataset.t,was=TON[t]();
    if(t==='bubble')al.bubble=!was;if(t==='kink')al.kink=!was;if(t==='under')al.under=!was;if(t==='zero')al.zeroOff=was?0:14;if(t==='bag')al.bagP=was?300:60;if(t==='drop')al.tdH=was?0:-40;if(t==='hypo')al.hypo=!was;
    log((was?'もとに戻した：':'トラブル：')+b.textContent,was?'ok':'bad');syncT()});
  $('.b-cuff',n).addEventListener('click',()=>{const c=cuff(P),s=shown(al,P);log(`カフ ${c.s}/${c.d}（${c.m}）／Aライン ${Math.round(s.sys)}/${Math.round(s.dia)}（${Math.round(s.map)}）`,'info')});
  $('.b-reset',n).addEventListener('click',setup);
  sim.on(dt=>{tickLine(al,dt);P.tick(dt);feedMonitor(al,P)});sim.onRender((t,r)=>{mk.update(r);v.update(r);mon.update(r);syncT()});setup();sim.start();
  return{leave(){sim.stop()}};
}
const M={id:'aline',title:'動脈ライン（Aライン）',progress:progressText,tabs:TABS};
D.register({id:'aline',name:'動脈ライン',progress:progressText,
  enter(app,sub){
    if(sub.startsWith('play-')){const sc=SCN.find(x=>x.id===sub.slice(5));if(sc){let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#aline'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}}}}
    const tab=TABS.some(t=>t[0]===sub)?sub:'scenario';const body=D.mod.frame(app,tab,M);
    if(tab==='lecture')D.mod.lectureView(body,LECTURE,'aline');else if(tab==='free')return freeView(body);else D.mod.scenarioList(body,SCN,'aline');return null}});
D.aline={SCN,LECTURE,newLine,shown,dampOf,tickLine,AACT};
})();
