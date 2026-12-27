/* 医療機器道場 — 酸素投与デバイス モジュール */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$,$$,fmt,store,toast,clamp}=D;const U=D.ui;

/* ================= モデル ================= */
const DEV={none:'なし（室内気）',nc:'鼻カニュラ',sm:'簡易酸素マスク',rm:'リザーバー付きマスク',vm:'ベンチュリマスク',hf:'高流量鼻カニュラ（HFNC）'};
const DEV_RANGE={nc:'1〜5 L/min',sm:'5〜10 L/min',rm:'10〜15 L/min',vm:'ダイヤルごとの指定流量',hf:'30〜60 L/min（専用装置）'};
const VENT=[[24,2],[28,4],[31,6],[35,8],[40,8],[50,12]];   // 設定濃度(%)と指定酸素流量の例（製品の表示が優先）
const VCOL={24:'#3b82c4',28:'#f2c230',31:'#f2f2f2',35:'#3fa35b',40:'#e98bb4',50:'#f08a24'};
const interp=(t,x)=>{if(x<=t[0][0])return t[0][1];for(let i=1;i<t.length;i++)if(x<=t[i][0]){const[a,b]=t[i-1],[c,d]=t[i];return b+(d-b)*(x-a)/(c-a)}return t[t.length-1][1]};
const vReq=v=>(VENT.find(x=>x[0]===v)||[0,0])[1];

/* st = {device, flow（デバイスに届く酸素流量 L/min）, vSet, hf:{on,flow,fio2,temp,cur,water}} */
function effect(st,pif){
  const f=st.flow,r={fio2:.21,reb:0,peep:0,wash:0,bag:0,total:f};
  switch(st.device){
    case'nc':r.fio2=.21+.04*Math.min(f,6);break;
    case'sm':if(f<5){r.fio2=.21+.03*f;r.reb=(5-f)/5}else r.fio2=interp([[5,.4],[6,.45],[7,.5],[8,.55],[10,.6]],f);break;
    case'rm':r.bag=clamp((f-4)/6,0,1);if(f<6){r.fio2=.21+.04*f;r.reb=(6-f)/6}else r.fio2=interp([[6,.6],[7,.7],[8,.8],[9,.9],[10,.9],[15,.93]],f);r.fio2-=Math.max(0,pif-40)*.006;break;
    case'vm':{const F=st.vSet/100,tot=f*.79/(F-.21);r.total=tot;if(f<=0){r.reb=1;break}r.fio2=tot>=pif?F:(F*tot+.21*(pif-tot))/pif;break}
    case'hf':{const h=st.hf;if(!h.on)break;const F=h.fio2/100;r.total=h.flow;r.fio2=h.flow>=pif?F:(F*h.flow+.21*(pif-h.flow))/pif;r.peep=h.flow/25;r.wash=Math.min(1,h.flow/pif);break}
  }
  r.fio2=clamp(r.fio2,.21,1);return r;
}
function newState(o={}){return Object.assign({device:'none',wall:0,humid:false,vSet:28,source:'wall',flow:0,hf:{on:false,flow:30,fio2:40,temp:37,cur:24,water:false}},o)}
function tickState(st,p,dt,supply){
  st.flow=supply;
  const h=st.hf;
  if(h.on){const tgt=h.temp;h.cur+=(tgt-h.cur)*(1-Math.exp(-dt/50))}else h.cur+=(24-h.cur)*(1-Math.exp(-dt/120));
  const r=effect(st,p.resp.pif);
  p.fio2=r.fio2;p.rebreathe=r.reb;p.peep=r.peep;p.washout=r.wash;st.eff=r;
  return r;
}

/* 加湿瓶が要るか：[状態, 画面の一言]。no=いらない、yes=付ける、alt=加湿瓶ではなく別の方法 */
function humNeed(st){
  const f=st.wall;
  switch(st.device){
    case'nc':return f>3?['yes','付ける（カニュラで 3 L/min を超えた）']:['no','いらない（カニュラは 3 L/min まで不要）'];
    case'sm':return['yes','付ける（マスクは 5 L/min 以上流すので乾く）'];
    case'rm':return['yes','付ける（ほとんど乾いた酸素を吸う）。急ぐときは酸素が先'];
    case'vm':return st.vSet>40?['alt','付けない。加湿アダプタかネブライザー式で']:['no','いらない（ベンチュリは 40% まで不要）'];
    case'hf':return['alt','使わない。HFNC の加温加湿器で加湿する'];
  }
  return null;
}

/* ================= 描画 ================= */
// 壁の酸素流量計（恒圧式フロート型）＋加湿瓶
function renderWall(st,opt={}){
  const u='w'+U.uid();
  const Y=v=>392-v*(272/15);
  let scale='';
  for(let v=0;v<=15;v+=.5){const y=Y(v),major=v%1===0;scale+=`<path d="M106 ${y}h${major?10:6}M134 ${y}h-${major?10:6}" stroke="#3d4a55" stroke-width="${major?1.4:1}"/>`;if(major)scale+=`<text x="97" y="${y+4}" text-anchor="end" font-size="13" font-weight="600" fill="#2c3740">${v}</text>`}
  const n=el(`<div class="dev o2w">
    <div class="dev-cap"><b>酸素流量計</b><span>${esc(opt.sub||'壁の配管・恒圧式')}</span></div>
    <svg class="devsvg" viewBox="0 0 240 540" role="img" aria-label="酸素流量計">
    <defs><radialGradient id="${u}b" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#b8c0c6"/><stop offset="1" stop-color="#58616a"/></radialGradient>
      <linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9aa3aa"/><stop offset=".45" stop-color="#eef1f3"/><stop offset="1" stop-color="#8a939a"/></linearGradient>
      <linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfeef8" stop-opacity=".9"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#c8dceb" stop-opacity=".9"/></linearGradient></defs>
    <rect x="10" y="6" width="220" height="528" rx="16" fill="#dce3e7" stroke="#c2cdd4"/>
    <rect x="15" y="11" width="210" height="66" rx="9" fill="#f8faf9" stroke="#aebac2"/>
    <path d="M26 43h9m170 0h9" stroke="#83949e" stroke-width="3"/>
    <circle cx="120" cy="44" r="31" fill="url(#${u}m)" stroke="#7c8994"/>
    <path d="M124 56V87" stroke="#405965" stroke-width="24" opacity=".2"/>
    <circle cx="120" cy="44" r="27" fill="#2f8f4e" stroke="#1f6b38" stroke-width="3"/><circle cx="120" cy="44" r="12" fill="#d7dcdf" stroke="#8a939a" stroke-width="2"/>
    <text x="164" y="40" font-size="13" font-weight="700" fill="#2f8f4e">酸素</text><text x="164" y="56" font-size="10" fill="#6b7068">O₂</text>
    <rect x="109" y="39" width="22" height="53" rx="5" fill="url(#${u}m)" stroke="#697984"/>
    <rect x="104" y="56" width="32" height="14" rx="3" fill="url(#${u}m)" stroke="#687c85"/>
    <path d="M107 60h26m-26 6h26" stroke="#7e8d93"/>
    <rect x="73" y="88" width="104" height="340" rx="13" fill="#899ba7" opacity=".36"/>
    <rect x="69" y="84" width="102" height="340" rx="12" fill="url(#${u}m)" stroke="#667984"/>
    <rect x="76" y="103" width="88" height="302" rx="8" fill="#f8faf9" stroke="#879aa4"/>
    <rect x="68" y="82" width="104" height="19" rx="5" fill="#29595b"/>
    <path d="M74 86h92" stroke="#5e9491" stroke-width="2"/>
    <text x="120" y="97" text-anchor="middle" font-weight="700" font-size="11" fill="#fff">O₂</text>
    <g class="knob"></g>
    <rect x="102" y="107" width="36" height="296" rx="11" fill="url(#${u}g)" stroke="#738d9e"/>
    <path d="M108 112L111 397H129L132 112" fill="#c7dfec" fill-opacity=".45" stroke="#a9c0cc"/>
    <path d="M105 115V395M135 115V395" stroke="white" stroke-width="2"/>
    ${scale}
    <text x="120" y="420" text-anchor="middle" font-size="11" fill="#2c3740">L/min</text>
    <g class="ball"></g>
    <rect x="110" y="424" width="20" height="16" fill="url(#${u}m)"/>
    <g class="lower"></g>
    </svg>
    <div class="ctl" role="group" aria-label="流量の調節">
      <button class="chip" type="button" data-d="-99">閉める</button><button class="chip" type="button" data-d="-1">−1</button><button class="chip" type="button" data-d="-0.5">−0.5</button>
      <button class="chip" type="button" data-d="0.5">＋0.5</button><button class="chip" type="button" data-d="1">＋1</button>
      ${opt.noHumid?'':'<button class="chip c-hum" type="button"></button>'}</div>
    ${opt.noHumid?'':'<p class="flowtxt humtxt" hidden></p>'}
    <p class="flowtxt">ボールの<b>中心</b>が目盛りに合ったところが流量です。</p></div>`);
  const svg=$('svg',n);
  $('.ctl',n).addEventListener('click',e=>{const b=e.target.closest('[data-d]');if(!b)return;const d=+b.dataset.d;st.wall=d<-50?0:clamp(Math.round((st.wall+d)*2)/2,0,15);opt.onChange&&opt.onChange('wall',st.wall)});
  const hb=$('.c-hum',n);hb&&hb.addEventListener('click',()=>{st.humid=!st.humid;opt.onChange&&opt.onChange('humid',st.humid)});
  const ht=$('.humtxt',n);let hk='';
  let sig='',bub=0;
  function update(rdt){
    const f=st.wall,s=[f,st.humid,f>0].join('|');
    if(s!==sig){sig=s;
      svg.setAttribute('aria-label',`酸素流量計 ${f} L/min`);
      $('.ball',svg).innerHTML=`<circle cx="120" cy="${Y(f)}" r="9" fill="url(#${u}b)" stroke="#314652"/>
        <path d="M103 ${Y(f)}h8m18 0h8" stroke="#066961" stroke-width="1.8"/>`;
      $('.knob',svg).innerHTML=`<rect x="164" y="78" width="32" height="25" rx="4" fill="url(#${u}m)" stroke="#627481"/>
        <circle cx="195" cy="91" r="22" fill="#182732" stroke="#7e919d" stroke-width="2"/>
        <g transform="rotate(${-135+18*f} 195 91)">
          ${Array.from({length:20},(_,i)=>`<path transform="rotate(${i*18} 195 91)" d="M195 71v5" stroke="#7d8d96" stroke-width="2"/>`).join('')}
          <circle cx="195" cy="91" r="15" fill="#3d515e" stroke="#101c24"/>
          <path d="M195 74v10" stroke="#e7faf9" stroke-width="3" stroke-linecap="round"/>
        </g>`;

      $('.lower',svg).innerHTML=st.humid
        ?`<rect x="79" y="443" width="82" height="81" rx="16" fill="url(#${u}g)" stroke="#6e899a" stroke-width="1.6"/>
          <rect x="83" y="474" width="74" height="46" rx="12" fill="#96cdec"/>
          <ellipse cx="120" cy="475" rx="36" ry="3" fill="#ceecfa" stroke="#68a3bf"/>
          <rect x="76" y="436" width="88" height="18" rx="5" fill="#27625e"/>
          <path d="M82 440H158" stroke="#83b5ab" stroke-width="2"/>
          <path d="M120 454V510" stroke="#6e99ae" stroke-width="6"/><path d="M119 454V510" stroke="#ebfaff" stroke-width="2"/>
          <rect x="111" y="505" width="18" height="8" rx="3" fill="#7397a9"/>
          <path d="M88 460V508" stroke="white" stroke-width="3" opacity=".85"/>
          <path d="M160 446h12" stroke="#6e899a" stroke-width="10"/>
          ${f>0?[0,1,2].map(i=>`<circle cx="${111+i*9}" cy="512" r="2.5" fill="#fff"><animate attributeName="cy" values="506;476" dur="${(.48+1/(1+f)+i*.13).toFixed(2)}s" repeatCount="indefinite"/></circle>`).join(''):''}
          <text x="120" y="450" text-anchor="middle" font-size="11" fill="#fff">加湿瓶</text>
          <path d="M171 446H200Q222 446 222 474V532" fill="none" stroke="#8dbf9f" stroke-width="7"/><path d="M171 446H200Q222 446 222 474V532" fill="none" stroke="#d9efe1" stroke-width="4"/>`
        :`<rect x="107" y="436" width="26" height="12" rx="3" fill="url(#${u}m)" stroke="#637988"/>
          <path d="M113 448h14l-3 16h-8z" fill="#97abb5" stroke="#5d7381"/><path d="M113 453h14m-13 5h12" stroke="#e4f1f6" stroke-width="2"/>
          <path d="M120 462V490Q120 506 136 506H206Q222 506 222 522V532" fill="none" stroke="#8dbf9f" stroke-width="7"/><path d="M120 462V490Q120 506 136 506H206Q222 506 222 522V532" fill="none" stroke="#d9efe1" stroke-width="4"/>`;
    }
    if(hb)hb.textContent=st.humid?'加湿瓶：あり（外す）':'加湿瓶：なし（付ける）';
    if(ht){const h=humNeed(st),k=h?h[0]+h[1]+st.humid:'';if(k!==hk){hk=k;ht.hidden=!h;
      if(h){const good=(h[0]==='yes')===!!st.humid;ht.innerHTML=`<b>加湿瓶</b> ${h[1]}${good?' ✓':''}`;ht.style.color=good?'':'#b4531a'}}}
  }
  const vo=D.snd&&D.snd.voice('o2w'+U.uid(),n);
  const up0=update;update=r=>{up0(r);if(vo){const f=st.source&&st.source!=='wall'?st.flow:(st.flow||st.wall)||0;vo.set({hiss:f>0?.004+.016*Math.sqrt(Math.min(f,15)/15):0,freq:4300,q:.5,bub:st.humid&&f>0?2+f*1.1:0,size:.35,bvol:.03})}};
  const vh=D.snd&&D.snd.voice('hf'+U.uid(),n);
  const up1=update;update=r=>{up1(r);const h=st.hf;if(vh)vh.set({hiss:h.on?.006+.028*Math.min(1,h.flow/60):0,freq:650,q:.35})};
  update(0);return{node:n,update};
}

// 患者の顔とデバイス
function renderFace(st,p,opt={}){
  const n=el(`<div class="dev o2p">
    <div class="dev-cap"><b>患者</b><span>${esc(p.label)}</span></div>
    <svg class="devsvg" viewBox="0 0 360 330" role="img" aria-label="患者と酸素デバイス"><g class="face"></g></svg>
    <div class="ctl dv-pick" role="group" aria-label="デバイスを選ぶ">${Object.keys(DEV).filter(k=>!(opt.only&&!opt.only.includes(k))).map(k=>`<button class="chip" type="button" data-dev="${k}">${esc(DEV[k])}</button>`).join('')}</div>
    <div class="ctl vm-row" hidden><label class="chip">ベンチュリの設定<select class="vm-sel">${VENT.map(([v,f])=>`<option value="${v}">${v}%（指定 ${f} L/min）</option>`).join('')}</select></label></div>
    <p class="flowtxt dv-note"></p></div>`);
  const svg=$('svg',n);
  $('.dv-pick',n).addEventListener('click',e=>{const b=e.target.closest('[data-dev]');if(!b)return;const d=b.dataset.dev;if(d===st.device)return;st.device=d;opt.onChange&&opt.onChange('device',d)});
  $('.vm-sel',n).addEventListener('change',e=>{st.vSet=+e.target.value;opt.onChange&&opt.onChange('vset',st.vSet)});
  let sig='';
  const tube=(d,col='#a1d5bd',w=7)=>`<g fill="none" stroke-linecap="round">
    <path d="${d}" stroke="#315f58" stroke-width="${w+1}" opacity=".83"/>
    <path d="${d}" stroke="${col}" stroke-width="${w-1}"/>
    <path d="${d}" transform="translate(0 -1)" stroke="white" stroke-width="1.4" opacity=".78"/></g>`;
  function mask(fogDur){
    return `<path d="M139 170L90 145M221 170L270 145" stroke="#366e70" stroke-width="7"/>
      <path d="M139 169L90 144M221 169L270 144" stroke="#87bfbb" stroke-width="3"/>
      <path d="M180 121Q193 121 199 136L224 168Q231 182 219 200Q211 216 180 219Q149 216 141 200Q129 182 136 168L161 136Q167 121 180 121Z" fill="#b8e9ec" fill-opacity=".39" stroke="#408593" stroke-width="3"/>
      <path d="M169 130Q180 125 191 130M141 174L163 143M197 143L219 174M147 199Q158 214 180 214T213 199" fill="none" stroke="#fff" stroke-width="3" opacity=".84" stroke-linecap="round"/>
      <path d="M161 138Q180 115 199 138" fill="none" stroke="#6e838d" stroke-width="5"/>
      <path d="M161 137Q180 114 199 137" fill="none" stroke="#e0e9eb" stroke-width="2"/>
      <rect x="170" y="202" width="20" height="15" rx="4" fill="#d3e9ef" stroke="#4e8493"/>
      <path d="M173 204V215M187 204V215" stroke="white" stroke-width="2"/>
      ${fogDur?`<ellipse cx="180" cy="190" rx="26" ry="12" fill="#ffffff" opacity="0"><animate attributeName="opacity" values="0;.55;0" dur="${fogDur}s" repeatCount="indefinite"/></ellipse>`:''}`;
  }
  function draw(){
    const d=st.device,e=st.eff||{bag:0},rr=Math.max(8,p.rr),fog=(60/rr).toFixed(2);
    const model=/女性/.test(p.label)?'f':'m';
    let g=`<image href="artwork/face-${model}${p.spo2<88?'-low':''}.webp" width="360" height="360" y="-6"/>`;
    if(d==='nc')g+=tube('M0 300C60 300 96 270 110 230C116 200 104 170 91 144Q108 132 130 150C150 166 160 160 172 158M269 144Q252 132 230 150C210 166 200 160 188 158')+`<rect x="168" y="157" width="24" height="9" rx="4" fill="#cfe9d8" stroke="#7fae8f"/><path d="M172 158v-4M189 158v-4" stroke="#7fae8f" stroke-width="3"/>`;
    if(d==='sm'||d==='rm'||d==='vm')g+=mask(fog);
    if(d==='sm')g+=`<circle cx="160" cy="180" r="3" fill="#8fb0c4"/><circle cx="200" cy="180" r="3" fill="#8fb0c4"/>`+tube('M180 214C180 280 90 300 0 300');
    if(d==='rm'){
      const b=e.bag,w=24+28*b,h=26+44*b;
      g+=`<circle cx="152" cy="178" r="6" fill="#fff" stroke="#8fb0c4"/><circle cx="208" cy="178" r="6" fill="#fff" stroke="#8fb0c4"/><rect x="172" y="212" width="16" height="14" fill="#cfe2ee" stroke="#8fb0c4"/>`+
        `<path d="M${180-w/2} 226h${w}${b>.5?`q8 ${h/2} 0 ${h}`:`l4 ${h*.3} -6 ${h*.3} 4 ${h*.4}`}h-${w}${b>.5?`q-8 -${h/2} 0 -${h}`:`l-4 -${h*.4} 6 -${h*.3} -4 -${h*.3}`}z" fill="#dff0e6" fill-opacity=".85" stroke="#7fae8f" stroke-width="2"/>`+
        `<text paint-order="stroke" stroke="#fff" stroke-width="4" x="${190+w/2}" y="${236+h/2}" font-size="12" fill="${b>.8?'#1d7d46':'#c2401b'}">${b>.8?'バッグが膨らんでいる':b>.3?'バッグが半分しぼむ':'バッグがしぼんでいる'}</text>`+tube('M172 220C120 260 60 300 0 300');
    }
    if(d==='vm'){const c=VCOL[st.vSet]||'#ccc';g+=`<path d="M180 214V262" stroke="#526e80" stroke-width="17"/><path d="M180 214V262" stroke="#b9c7d1" stroke-width="16" stroke-dasharray="3 3"/><rect x="166" y="262" width="28" height="30" rx="5" fill="${c}" stroke="#6b7680"/><text paint-order="stroke" stroke="#fff" stroke-width="4" x="200" y="282" font-size="13" font-weight="700" fill="#2c3740">${st.vSet}%</text>`+tube('M166 280C110 290 60 300 0 300');}
    if(d==='hf')g+=`<path d="M0 304C70 300 100 270 110 232C118 200 108 168 116 152" fill="none" stroke="#8a949c" stroke-width="13" stroke-linecap="round"/><path d="M0 304C70 300 100 270 110 232C118 200 108 168 116 152" fill="none" stroke="#c9d1d7" stroke-width="9" stroke-dasharray="2 3"/>
      <path d="M91 144Q130 150 168 158M269 144Q230 150 192 158" stroke="#aab4bb" stroke-width="5" fill="none"/><rect x="164" y="158" width="32" height="14" rx="6" fill="#e9eef1" stroke="#7d868d"/><path d="M172 159v-5M188 159v-5" stroke="#7d868d" stroke-width="6" stroke-linecap="round"/>`;
    svg.querySelector('.face').innerHTML=g;
  }
  function update(){
    const e=st.eff||{bag:0},s=[st.device,st.vSet,Math.round(e.bag*4),Math.round(p.rr/4),p.spo2<88].join('|');
    if(s!==sig){sig=s;draw()}
    $$('[data-dev]',n).forEach(b=>b.setAttribute('aria-pressed',b.dataset.dev===st.device));
    $('.vm-row',n).hidden=st.device!=='vm';const vs=$('.vm-sel',n);if(+vs.value!==st.vSet)vs.value=String(st.vSet);
    const d=st.device;
    $('.dv-note',n).textContent=d==='none'?'酸素デバイスは付いていません。':d==='hf'?'HFNC は専用装置から供給します（壁の流量計は使いません）。':
      `${DEV[d]}（目安 ${DEV_RANGE[d]}）。${opt.sourceText?opt.sourceText():'壁の流量計'}から ${fmt(st.flow,1)} L/min`+(opt.showFi&&st.eff?`／推定 FiO₂ ${Math.round(st.eff.fio2*100)}%`:'');
  }
  update();return{node:n,update};
}

// HFNC 装置（ブレンダー一体型を想定）
function renderHF(st,opt={}){
  const h=st.hf,u='h'+U.uid();
  const n=el(`<div class="dev o2h">
    <div class="dev-cap"><b>HFNC 装置</b><span>流量・FiO₂・温度を設定（ブレンダー一体型）</span></div>
    <svg class="devsvg" viewBox="0 0 320 400" role="group" aria-label="HFNC装置">
    <defs><linearGradient id="${u}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfbf8"/><stop offset="1" stop-color="#d6d9d1"/></linearGradient></defs>
    <rect x="20" y="16" width="280" height="300" rx="24" fill="#a9ada4"/><rect x="20" y="12" width="280" height="300" rx="24" fill="url(#${u}b)" stroke="#b7bbb2"/>
    <rect x="38" y="30" width="244" height="126" rx="10" fill="#101820" stroke="#05090c" stroke-width="2"/>
    <g font-family="'Share Tech Mono',monospace" fill="#e6f2ff">
      <text class="h-st" x="50" y="50" font-size="13" fill="#9fd3ff"></text>
      <text x="50" y="76" font-size="12" font-family="'Zen Kaku Gothic New',sans-serif" fill="#9fb3c4">流量</text><text class="h-fl" x="150" y="108" text-anchor="end" font-size="40"></text><text x="154" y="108" font-size="12" fill="#9fb3c4">L/min</text>
      <text x="196" y="76" font-size="12" font-family="'Zen Kaku Gothic New',sans-serif" fill="#9fb3c4">FiO₂</text><text class="h-fi" x="256" y="108" text-anchor="end" font-size="40"></text><text x="260" y="108" font-size="12" fill="#9fb3c4">%</text>
      <text class="h-t" x="50" y="142" font-size="14"></text>
    </g>
    ${U.lamp('h-run',256,50,'')}
    ${U.key('fu','流量を上げる',38,170,56,38,'w','流量','▲')}${U.key('fd','流量を下げる',100,170,56,38,'w','流量','▼')}
    ${U.key('iu','FiO2を上げる',164,170,56,38,'w','FiO₂','▲')}${U.key('id','FiO2を下げる',226,170,56,38,'w','FiO₂','▼')}
    ${U.key('tp','温度を切り替える',38,220,90,36,'w','温度')}
    ${U.key('run','開始・停止',138,220,144,36,'g','開始 / 停止')}
    <rect x="40" y="265" width="108" height="44" rx="10" fill="#506476"/>
    <rect x="44" y="268" width="100" height="37" rx="8" fill="#edf6fb" stroke="#9eafbb"/>
    <g class="h-wat"></g><path d="M52 273V300M56 273V296" stroke="white" stroke-width="2" opacity=".85"/>
    <path d="M128 276h10m-6 6h6m-10 6h10" stroke="#546f80" stroke-width="1.5"/>
    <rect x="272" y="269" width="31" height="22" rx="5" fill="#597787" stroke="#334b58"/>
    <path d="M280 271v18m5 -18v18m5 -18v18" stroke="#aac3cc" stroke-width="2"/>
    <text x="94" y="330" text-anchor="middle" font-size="11" fill="#6b7068">加温加湿チャンバー</text>
    <g class="h-bag"></g>
    <path d="M297 280C319 289 323 367 280 390H0" fill="none" stroke="#8a949c" stroke-width="12"/><path d="M297 280C319 289 323 367 280 390H0" fill="none" stroke="#c9d1d7" stroke-width="8" stroke-dasharray="2 3"/>
    </svg>
    <div class="ctl"><button class="chip c-w" type="button"></button></div></div>`);
  const svg=$('svg',n);
  U.wireSvg(svg,{
    fu:()=>{h.flow=clamp(h.flow+5,10,60);opt.onChange&&opt.onChange('hflow',h.flow)},fd:()=>{h.flow=clamp(h.flow-5,10,60);opt.onChange&&opt.onChange('hflow',h.flow)},
    iu:()=>{h.fio2=clamp(h.fio2+5,21,100);opt.onChange&&opt.onChange('hfio2',h.fio2)},id:()=>{h.fio2=clamp(h.fio2-5,21,100);if(h.fio2===26)h.fio2=21;opt.onChange&&opt.onChange('hfio2',h.fio2)},
    tp:()=>{h.temp=h.temp===37?31:h.temp===31?34:37;opt.onChange&&opt.onChange('htemp',h.temp)},
    run:()=>{h.on=!h.on;opt.onChange&&opt.onChange('hrun',h.on)}
  });
  $('.c-w',n).addEventListener('click',()=>{h.water=!h.water;opt.onChange&&opt.onChange('water',h.water)});
  let blink=0,lastWater;
  function update(rdt){
    blink=(blink+(rdt||0))%1;
    const ready=h.on&&h.cur>=h.temp-1;
    $('.h-st',svg).textContent=!h.on?'停止中':!h.water?'給水なし':ready?'準備完了':'加温中';
    $('.h-fl',svg).textContent=h.flow;$('.h-fi',svg).textContent=h.fio2;
    $('.h-t',svg).textContent=`温度 ${fmt(h.cur,1)}℃ → 設定 ${h.temp}℃`;
    $('.h-run',svg).setAttribute('fill',h.on?(blink<.5?'#4dfa8a':'#2f9c57'):'#5e635c');
    if(lastWater!==h.water){
      lastWater=h.water;
      $('.h-wat',svg).innerHTML=h.water?`<rect x="47" y="284" width="94" height="18" rx="5" fill="#8dc9e6"/><ellipse cx="94" cy="285" rx="46" ry="2.6" fill="#c8e9fa" stroke="#5e9cba"/>`:`<text x="94" y="292" text-anchor="middle" font-size="11" fill="#a0351f">水なし</text>`;
      $('.h-bag',svg).innerHTML=h.water?`<path d="M206 350C206 380 160 379 160 343V294Q160 287 145 287" fill="none" stroke="#66889e" stroke-width="5"/>
        <path d="M206 350C206 380 160 379 160 343V294Q160 287 145 287" fill="none" stroke="#d7eff9" stroke-width="2"/>
        <rect x="201" y="344" width="10" height="13" rx="2" fill="#61859b"/>
        <path d="M199 269v-5h14v5" fill="none" stroke="#798f9d" stroke-width="2"/>
        <rect x="176" y="269" width="60" height="80" rx="10" fill="#eef6fb" stroke="#819bab" stroke-width="2"/>
        <rect x="180" y="301" width="52" height="44" rx="8" fill="#abd7f1"/>
        <path d="M182 277V334M181 302H231" stroke="white" stroke-width="2"/>
        <text x="206" y="294" text-anchor="middle" font-size="12" fill="#294358">滅菌水</text>`:'';
      $('.c-w',n).textContent=h.water?'滅菌蒸留水：接続済み（外す）':'滅菌蒸留水をつなぐ';
    }
  }
  update(0);return{node:n,update};
}

// 血液ガス
function abgCard(p,onDo){
  const n=el(`<div class="tray"><h3>検査</h3><p>動脈血液ガスを採取します（結果はすぐに出ます）。</p><button class="btn b-abg" type="button">血液ガスを測る</button><div class="abg-out note" style="margin-top:8px"></div></div>`);
  $('.b-abg',n).addEventListener('click',()=>{
    const g=p.bloodGas();
    const txt=`pH ${g.ph.toFixed(2)}　PaO₂ ${Math.round(g.pao2)}　PaCO₂ ${Math.round(g.paco2)}　HCO₃⁻ ${Math.round(g.hco3)}`;
    $('.abg-out',n).textContent=txt;onDo&&onDo(g,txt);
  });
  return n;
}

// 酸素ボンベ（搬送用カート・2本）
function renderCart(cyl,st,opt={}){
  const uid="cyl"+U.uid();
  const n=el(`<div class="dev o2c">
    <div class="dev-cap"><b>酸素ボンベ</b><span>内容積 3.4 L（満充填 14.7 MPa ≒ 500 L）</span></div>
    <svg class="devsvg" viewBox="0 0 380 440" role="img" aria-label="酸素ボンベ2本"><g class="cy"></g></svg>
    <div class="cy-ctl"></div></div>`);
  const svg=$('svg',n),cc=$('.cy-ctl',n);
  const FL=[0,.5,1,2,3,4,5,6,7,8,10,12,15];
  cc.innerHTML=cyl.map((c,i)=>`<div class="ctl" data-i="${i}"><b style="align-self:center">ボンベ${c.name}</b>
    <button class="chip" type="button" data-a="v"></button><button class="chip" type="button" data-a="fd">流量 −</button><button class="chip" type="button" data-a="fu">流量 ＋</button>
    <button class="chip" type="button" data-a="c"></button></div>`).join('')+`<div class="ctl"><button class="chip" type="button" data-a="w">患者のチューブを壁の流量計につなぐ</button></div>`;
  cc.addEventListener('click',e=>{
    const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
    if(a==='w'){st.source='wall';opt.onChange&&opt.onChange('source','wall');return}
    const i=+b.closest('[data-i]').dataset.i,c=cyl[i];
    if(a==='v'){c.open=!c.open;opt.onChange&&opt.onChange(c.open?'open':'close',c)}
    if(a==='fu'||a==='fd'){let k=FL.indexOf(c.flow);k=clamp(k+(a==='fu'?1:-1),0,FL.length-1);c.flow=FL[k];opt.onChange&&opt.onChange('cflow',c)}
    if(a==='c'){st.source=c.name;opt.onChange&&opt.onChange('source',c.name)}
  });
  let sig='';
  function draw(){
    let g=`<defs><linearGradient id="${uid}body"><stop stop-color="#121619"/><stop offset=".24" stop-color="#565e64"/><stop offset=".48" stop-color="#292f34"/><stop offset="1" stop-color="#101316"/></linearGradient></defs><path d="M30 150H350V400M30 251H350M30 359H350" stroke="#818f99" stroke-width="7" fill="none"/><rect x="20" y="400" width="340" height="16" rx="6" fill="#6f757b"/><circle cx="60" cy="424" r="12" fill="#3d4248"/><circle cx="320" cy="424" r="12" fill="#3d4248"/><path d="M30 400V150" stroke="#8a9198" stroke-width="6"/>`;
    cyl.forEach((c,i)=>{
      const x=i?270:110,P=c.open?c.p:0,ang=-120+P/20*240,sel=st.source===c.name;
      g+=`<path d="M${x-34} 391V209Q${x-34} 184 ${x-13} 175V167h26v8Q${x+34} 184 ${x+34} 209V391q0 8 -8 8h-52q-8 0 -8 -8Z" fill="url(#${uid}body)" stroke="#101419" stroke-width="2"/>
        <path d="M${x-37} 251H${x+37}M${x-37} 359H${x+37}" stroke="#596978" stroke-width="14"/>
        <path d="M${x-37} 246H${x+37}M${x-37} 354H${x+37}" stroke="#9caeb8" stroke-width="2"/>
        <rect x="${x-9}" y="116" width="18" height="36" rx="3" fill="#b18a50" stroke="#6a543e"/>
        <path d="M${x} 121H${x+40}" stroke="#9a855e" stroke-width="10"/>
        <circle cx="${x}" cy="84" r="39" fill="#34404a"/>
        <text x="${x}" y="300" text-anchor="middle" font-size="22" font-weight="700" fill="#f2f2f2">O₂</text><text x="${x}" y="326" text-anchor="middle" font-size="13" fill="#d8d8d8">酸素</text>
        <rect x="${x-10}" y="140" width="20" height="32" fill="#9aa1a8"/>
        <g transform="rotate(${c.open?60:0} ${x} 132)"><rect x="${x-26}" y="126" width="52" height="12" rx="5" fill="${c.open?'#2a9a58':'#5c6268'}"/></g>
        <circle cx="${x}" cy="84" r="34" fill="#f7f7f5" stroke="#7d868d" stroke-width="4"/>`;
      for(let v=1;v<20;v++)if(v%5)g+=`<path d="M${x} 54v3.5" transform="rotate(${-120+12*v} ${x} 84)" stroke="#455866" stroke-width="1.2"/>`;
      for(let v=0;v<=20;v+=5){const a=(-120+v/20*240)*Math.PI/180;g+=`<path d="M${x+Math.sin(a)*24} ${84-Math.cos(a)*24}L${x+Math.sin(a)*30} ${84-Math.cos(a)*30}" stroke="#2c3740" stroke-width="2"/><text x="${x+Math.sin(a)*17}" y="${88-Math.cos(a)*17}" text-anchor="middle" font-size="8" fill="#2c3740">${v}</text>`}
      const a0=-120*Math.PI/180,a1=(-120+2/20*240)*Math.PI/180;
      g+=`<path d="M${x+Math.sin(a0)*30} ${84-Math.cos(a0)*30}A30 30 0 0 1 ${x+Math.sin(a1)*30} ${84-Math.cos(a1)*30}" fill="none" stroke="#e4572e" stroke-width="4"/>
        <g transform="rotate(${ang} ${x} 84)"><path d="M${x} 84V58" stroke="#c2401b" stroke-width="2.5"/></g><circle cx="${x}" cy="84" r="4" fill="#333"/>
        <text x="${x}" y="108" text-anchor="middle" font-size="8" fill="#6b7068">MPa</text>
        <rect x="${x+30}" y="104" width="42" height="24" rx="4" fill="#16221b"/><text x="${x+51}" y="121" text-anchor="middle" font-size="14" font-family="'Share Tech Mono',monospace" fill="#bdf0c9">${c.flow}</text>
        <text x="${x+51}" y="142" text-anchor="middle" font-size="11" fill="var(--mut)">L/min</text>
        <rect x="${x-46}" y="196" width="26" height="34" rx="3" fill="#f6e7a8" stroke="#b5a35a"/><text x="${x-33}" y="219" text-anchor="middle" font-size="16" font-weight="700" fill="#5a4a10">${c.name}</text>
        ${sel?`<path d="M${x+72} 116C${x+110} 116 ${i?370:200} 150 ${i?376:240} 0" fill="none" stroke="#8dbf9f" stroke-width="6"/><text x="${x}" y="20" text-anchor="middle" font-size="12" font-weight="700" fill="#1d7d46">患者につながっている</text>`:''}`;
    });
    $('.cy',svg).innerHTML=g;
  }
  function update(){
    const s=cyl.map(c=>[c.open,c.flow,Math.round(c.p*10)].join(',')).join('|')+st.source;
    if(s!==sig){sig=s;draw()}
    cyl.forEach((c,i)=>{const r=cc.querySelector(`[data-i="${i}"]`);
      r.querySelector('[data-a="v"]').textContent=c.open?'元栓：開（閉める）':'元栓：閉（開ける）';
      const cb=r.querySelector('[data-a="c"]');cb.textContent=st.source===c.name?'患者のチューブ：接続中':'患者のチューブをつなぐ';cb.setAttribute('aria-pressed',st.source===c.name)});
    cc.querySelector('[data-a="w"]').setAttribute('aria-pressed',st.source==='wall');
  }
  update();return{node:n,update};
}

/* ================= 講義 ================= */
const FIG_FM=`<svg class="fig" viewBox="0 0 590 220" role="img" aria-label="流量計のボールの読み方：ボールの中心で読む">
  <rect x="200" y="10" width="44" height="200" rx="12" fill="#dfeef8" stroke="#8fa3b3"/>
  ${[1,2,3,4,5].map(v=>`<path d="M200 ${200-v*36}h12M244 ${200-v*36}h-12" stroke="#3d4a55" stroke-width="1.5"/><text x="192" y="${204-v*36}" text-anchor="end" font-size="13" fill="var(--ink)">${v}</text>`).join('')}
  <circle cx="222" cy="${200-3*36}" r="13" fill="#b8c0c6" stroke="#4a535b"/>
  <path d="M238 ${200-3*36}H330" stroke="var(--ok)" stroke-width="2"/><text x="336" y="${204-3*36}" font-size="14" fill="var(--ok)">ボールの中心 → 3 L/min（正しい）</text>
  <path d="M238 ${187-3*36}H330" stroke="var(--alarm)" stroke-width="2" stroke-dasharray="4 4"/><text x="336" y="${180-3*36}" font-size="13" fill="var(--alarm)">上端で読む → 誤り</text>
  <text x="20" y="40" font-size="13" fill="var(--mut)">恒圧式（日本の病院で一般的）</text></svg>`;
const LECTURE=[
{id:'o-goal',title:'酸素療法の目標',html:`
  <p>酸素は薬です。<b>足りなくても多すぎても害</b>があります。まず目標 SpO₂ を決めてから、デバイスと流量を選びます。</p>
  <div class="key"><b>目標 SpO₂ の目安</b>多くの急性疾患：おおむね 92〜96%（英国 BTS の指針では 94〜98%）。<br>CO₂ が貯留しやすい患者（COPD、肥満低換気、神経筋疾患など）：<b>88〜92%</b>。</div>
  <ul><li>目標は施設のプロトコルと主治医の指示が優先です。指示に「SpO₂ ○〜○%」と範囲で書くのが望ましい形です。</li>
  <li>高すぎる SpO₂（98〜100%）が続くときは、酸素を減らせないか考えます。</li>
  <li>SpO₂ は酸素化の指標で、<b>換気（CO₂）はわかりません</b>。CO₂ が心配なら血液ガスで確認します。</li></ul>`,
 quiz:[{q:'COPD 急性増悪の患者で、一般的な目標 SpO₂ は？',o:['80〜84%','88〜92%','94〜98%','100%'],a:1,ex:'CO₂ 貯留のリスクがある患者では 88〜92% を目安にします。'}]},
{id:'o-flow',title:'低流量と高流量の違い',html:`
  <p>安静時でも、人は吸気のときに <b>毎分30 L 前後</b>の速さで息を吸います。呼吸が苦しいと 60 L/min を超えます。</p>
  <div class="key"><b>低流量システム</b>鼻カニュラ・簡易酸素マスク・リザーバー付きマスク。供給量が吸気流量より少ないので、足りない分は室内気で薄まります。<b>同じ流量でも、呼吸パターンで FiO₂ が変わります。</b></div>
  <div class="key"><b>高流量システム</b>ベンチュリマスク・ネブライザー式酸素吸入・HFNC。吸気流量を上回るガスを流すので、<b>設定した濃度がほぼそのまま届きます</b>。</div>
  <p>呼吸が速く深い患者ほど、低流量デバイスの FiO₂ は表の値より下がります。</p>`,
 quiz:[{q:'呼吸が速く苦しそうな患者で、鼻カニュラ 4 L/min の実際の FiO₂ は表の値と比べて？',o:['高くなる','低くなる','変わらない','100%になる'],a:1,ex:'吸気流量が増えるほど室内気で薄まり、FiO₂ は下がります。'}]},
{id:'o-dev',title:'デバイス別の流量と FiO₂',html:`
  <table class="stack"><thead><tr><th>デバイス</th><th>流量の目安</th><th>FiO₂ の目安</th><th>注意</th></tr></thead><tbody>
  <tr><td>鼻カニュラ</td><td>1〜5 L/min</td><td>流量1 L 増えるごとに約4%（24〜40%）</td><td>6 L/min 以上は不快なだけで、ほとんど上がらない</td></tr>
  <tr><td>簡易酸素マスク</td><td>5〜10 L/min</td><td>40〜60%</td><td><b>5 L/min 未満は禁止</b>（マスク内の呼気を再呼吸する）</td></tr>
  <tr><td>リザーバー付きマスク</td><td>10〜15 L/min</td><td>60〜90%</td><td><b>バッグが膨らんでいること</b>を確認。しぼむなら流量不足</td></tr>
  <tr><td>ベンチュリマスク</td><td>ダイヤルごとの指定流量</td><td>24〜50%（設定どおり）</td><td>指定流量を守る。製品ごとに表示が違う</td></tr>
  <tr><td>HFNC</td><td>30〜60 L/min</td><td>21〜100%（設定どおり）</td><td>専用装置。加温加湿が必須</td></tr></tbody></table>
  <p class="note">数値は代表的な目安です。製品の添付文書や施設の基準を確認してください。</p>`,
 quiz:[{q:'簡易酸素マスクを 3 L/min で使うと何が問題？',o:['FiO₂ が高すぎる','マスク内の呼気を再呼吸し、CO₂ がたまる','加湿が必要になる','問題はない'],a:1,ex:'流量が少ないと、マスク内の呼気が洗い流されません。少ない酸素で足りるなら鼻カニュラにします。'}]},
{id:'o-meter',title:'流量計の読み方と加湿',html:`
  <p>病院の壁の流量計は多くが<b>恒圧式（フロート式）</b>です。ボールの<b>中心</b>が目盛りに合ったところが流量です。</p>${FIG_FM}
  <h3>加湿瓶はいつ付ける？</h3>
  <p>目安は<b>鼻カニュラで 3 L/min を超えるとき</b>と、<b>簡易マスク・リザーバーマスクに替えたとき</b>です。少ない流量なら、吸う空気のほとんどは部屋の空気で、鼻も加湿してくれるので付けません。</p>
  <table class="stack"><thead><tr><th>デバイス</th><th style="white-space:nowrap">加湿瓶</th><th>ポイント</th></tr></thead><tbody>
  <tr><td>鼻カニュラ 3 L/min まで</td><td style="white-space:nowrap"><b>いらない</b></td><td>4 L/min に上げるときに付ける</td></tr>
  <tr><td>簡易酸素マスク</td><td style="white-space:nowrap"><b>付ける</b></td><td>5 L/min 以上流すので乾きやすい</td></tr>
  <tr><td>リザーバーマスク</td><td style="white-space:nowrap"><b>付ける</b></td><td>ほとんど乾いた酸素を吸う。急ぐときは酸素が先、加湿はあと</td></tr>
  <tr><td>ベンチュリ 40% まで</td><td style="white-space:nowrap"><b>いらない</b></td><td>部屋の空気をたくさん混ぜるため</td></tr>
  <tr><td>ベンチュリ 50%</td><td style="white-space:nowrap"><b>付けない</b></td><td>加湿瓶をつなぐと圧がかかり、流れが変わることがある。加湿アダプタかネブライザー式で</td></tr>
  <tr><td>HFNC</td><td style="white-space:nowrap"><b>使わない</b></td><td>専用の加温加湿器が必須</td></tr></tbody></table>
  <div class="key"><b>例外と注意</b>気管切開・気管挿管では鼻を通らないので、流量に関係なく加湿します（人工鼻か加温加湿器）。口が渇くときは、脱水や薬の影響も確かめます。加湿瓶は感染源やもれの原因にもなるので、いらなくなったら外します。マスクの扱いは施設で違うことがあります。</div>
  <p class="note">カニュラ 3 L/min・ベンチュリ 40% までの目安は「酸素療法マニュアル」（日本呼吸ケア・リハビリテーション学会、日本呼吸器学会）によります。</p>
  <ul><li>流量計は垂直に取り付けます。傾くと正しく読めません。</li><li>酸素のアウトレットは<b>緑色</b>（吸引は黒、空気は黄）。差し間違いに注意します。</li></ul>`,
 quiz:[{q:'恒圧式流量計の正しい読み方は？',o:['ボールの上端','ボールの中心','ボールの下端','いちばん近い大きい目盛り'],a:1,ex:'恒圧式はボールの中心で読みます（機種の表示に従ってください）。'},
  {q:'加湿瓶を付けるのはどのとき？',o:['鼻カニュラ 2 L/min で始めるとき','鼻カニュラを 3 L/min から 4 L/min に上げるとき','ベンチュリマスク 28% に替えるとき','HFNC を始めるとき'],a:1,ex:'カニュラは 3 L/min を超えるときが目安です。ベンチュリは 40% まで不要、HFNC は加湿瓶ではなく専用の加温加湿器を使います。'}]},
{id:'o-co2',title:'CO₂ ナルコーシス',html:`
  <p>慢性的に CO₂ がたまっている患者に高濃度の酸素を投与すると、PaCO₂ がさらに上がって意識が低下することがあります。これを <b>CO₂ ナルコーシス</b>といいます。</p>
  <div class="key"><b>なぜ起こる？</b>主な機序は、低酸素性肺血管収縮が解除されて換気血流比が悪化すること、ホールデン効果、換気量の低下などです。「低酸素で呼吸が保たれていたのに、それが外れる」という説明は一部にすぎません。</div>
  <ul><li><b>酸素を止めてはいけません。</b>低酸素のほうが危険です。目標を 88〜92% にして、少しずつ投与します。</li>
  <li>ベンチュリマスク 24〜28%、または鼻カニュラ 0.5〜1 L/min から始め、<b>30〜60分後に血液ガス</b>で PaCO₂ と pH を確認します。</li>
  <li>意識低下や呼吸性アシドーシスが進むなら、NPPV を検討します。</li></ul>`,
 quiz:[{q:'COPD 患者がリザーバーマスク 10 L/min で SpO₂ 99%、うとうとしている。まずすべきことは？',o:['酸素を完全に止める','目標 88〜92% に向けて酸素を減らし、血液ガスを確認する','流量を 15 L/min に上げる','様子を見る'],a:1,ex:'止めると低酸素になります。調節できるデバイスに替えて減らし、CO₂ を確認します。'}]},
{id:'o-hfnc',title:'HFNC（高流量鼻カニュラ）',html:`
  <p>加温加湿した高流量のガス（30〜60 L/min）を、太めの鼻カニュラから流します。</p>
  <div class="key"><b>効果</b>① 設定どおりの FiO₂ が届く　② 鼻咽頭の死腔を洗い流す（CO₂ 排出を助け、呼吸仕事量が減る）　③ 口を閉じていれば軽い PEEP 様の効果（流量に比例し、おおむね数 cmH₂O）　④ 十分な加温加湿で、痰が出しやすく快適</div>
  <ul><li>設定するのは<b>流量・FiO₂・温度</b>の3つ。流量は患者の吸気流量を上回るように（多くは 40〜60 L/min）。</li>
  <li><b>加温加湿器には滅菌蒸留水が必須</b>。乾いた高流量ガスは粘膜を傷めます。</li>
  <li>カニュラは鼻孔の約半分を占めるサイズを選びます。</li>
  <li>開始後に改善しないのに続けると、<b>挿管が遅れる</b>危険があります。ROX 指数 =（SpO₂/FiO₂）÷ 呼吸数 などで経過を評価します（開始 2・6・12 時間で 4.88 以上なら成功しやすい。逆に 2 時間で 2.85 未満、6 時間で 3.47 未満、12 時間で 3.85 未満は失敗しやすいとされます。あいだの値は 1〜2 時間後に再評価）。</li></ul>`,
 quiz:[{q:'HFNC の効果として正しくないものは？',o:['死腔の洗い出し','軽い PEEP 様効果','設定どおりの FiO₂','人工呼吸と同じだけの換気補助'],a:3,ex:'HFNC は換気を直接補助しません。換気不全が強ければ NPPV や挿管を考えます。'}]},
{id:'o-cyl',title:'酸素ボンベの残量計算',html:`
  <div class="formula">残量(L) ＝ 内容積(L) × 圧力(MPa) × 10</div>
  <div class="formula" style="margin-top:8px">使える時間(分) ＝ 残量 × 0.8 ÷ 流量(L/min)</div>
  <div class="key"><b>例：内容積 3.4 L、5 MPa、5 L/min</b>3.4 × 5 × 10 ＝ 170 L。170 × 0.8 ÷ 5 ＝ <b>約27分</b>。0.8 は安全係数です。満充填（約 14.7 MPa）なら約 500 L です。</div>
  <ul><li>圧力計は、<b>元栓を開けないと圧力を示しません</b>。</li>
  <li>元栓はゆっくり開けます（急に開けると断熱圧縮で発火の危険）。使い終わったら閉め、流量計のダイヤルも0に戻します。</li>
  <li>日本の医療用酸素ボンベは<b>黒色</b>です。転倒防止、火気厳禁。<b>MRI 室には持ち込みません</b>。</li>
  <li>CT や検査への搬送では、<b>検査の待ち時間</b>も含めて見積もります。</li></ul>`,
 quiz:[{q:'内容積 3.4 L、圧力 10 MPa のボンベを 4 L/min で使うと、使える時間の目安（安全係数 0.8）は？',o:['約34分','約68分','約85分','約136分'],a:1,ex:'3.4 × 10 × 10 ＝ 340 L。340 × 0.8 ÷ 4 ＝ 68分。'}]},
{id:'o-wean',title:'酸素の減らし方',html:`
  <p>酸素は始めるより<b>やめるほうが忘れられがち</b>です。SpO₂ が目標の上限を超えて続くなら、減らせないか考えます。</p>
  <ul><li>一度に大きく下げず、<b>1段階ずつ</b>（例：マスク 5 L → 鼻カニュラ 3 L → 2 L → 1 L → 室内気）。</li>
  <li>変更したら、SpO₂ が落ち着くまで数分待ってから次の段階へ。</li>
  <li>簡易酸素マスクのまま 5 L/min 未満に下げない（再呼吸）。少なくてよいなら鼻カニュラに替えます。</li>
  <li>室内気にしたあとも、安静時だけでなく<b>歩行時・食事時</b>の SpO₂ を確認します。</li></ul>`,
 quiz:[{q:'簡易酸素マスク 5 L/min で SpO₂ 99%。次の一手は？',o:['簡易酸素マスク 3 L/min にする','鼻カニュラ 2〜3 L/min に替える','いきなり室内気にする','そのまま続ける'],a:1,ex:'マスクは 5 L/min 未満にしません。少ない酸素で足りるなら鼻カニュラへ。'}]},
{id:'o-nppv',title:'NPPV の基本',html:`
  <p>NPPV（非侵襲的陽圧換気）は、マスクで陽圧をかけて換気を助けます。<b>換気（CO₂）を補助できる</b>点が HFNC と違います。</p>
  <div class="key"><b>よい適応</b>COPD 急性増悪（呼吸性アシドーシス）、心原性肺水腫。</div>
  <div class="key"><b>主な設定</b>IPAP（吸気の圧）と EPAP（呼気の圧）。差（IPAP − EPAP）が換気を助け、EPAP が PEEP の役目。COPD 増悪なら IPAP 8〜10・EPAP 4 くらいから始め、IPAP を上げていきます。</div>
  <ul><li>自発呼吸が止まっている、マスクが当てられないときは使えません。嘔吐、大量の痰、ショックでは慎重に。</li>
  <li>意識障害はふつう適応外ですが、<b>CO₂ ナルコーシスは例外</b>です。すぐ挿管できる態勢で試し、反応を見ます。</li>
  <li>30分〜1時間で血液ガスを再検し、良くならなければ挿管を考えます。</li></ul>
  <p><a class="btn" href="#nppv" style="text-decoration:none;display:inline-flex;align-items:center">NPPV の練習へ</a></p>`,
 quiz:[{q:'NPPV と HFNC の大きな違いは？',o:['NPPV は換気を補助できる','HFNC のほうが高い圧をかけられる','NPPV は酸素を使わない','違いはない'],a:0,ex:'NPPV は IPAP と EPAP の差で換気を補助します。HFNC は換気を直接は補助しません。'}]}
];
/* ================= シナリオ ================= */
// 条件が sec 秒続いたら true（操作途中の一瞬は減点しない）
const hold=(ctx,dt,k,cond,sec)=>{ctx.s['h_'+k]=cond?(ctx.s['h_'+k]||0)+dt:0;return ctx.s['h_'+k]>=sec};
/* 処置・評価（人工呼吸器道場と同じ役割） */
const breathTxt=ctx=>{const p=ctx.patient,st=ctx.s.st,rr=Math.round(p.rr),a=[];
  a.push(rr>=30?`呼吸数 ${rr}、肩で息をしている。呼吸補助筋（胸鎖乳突筋）を使っている`:rr>=22?`呼吸数 ${rr}、やや速い`:`呼吸数 ${rr}、落ち着いている`);
  a.push(p.resp&&p.resp.copd?'両側で呼気延長と wheeze。口すぼめ呼吸':'右下肺野で coarse crackles');
  if(st){if(st.device==='rm'&&st.flow<10)a.push('リザーバーバッグが吸気ごとにしぼむ（流量不足）');
    if(st.device==='sm'&&st.flow<5)a.push('マスクの中が呼気で曇ったまま（再呼吸）');
    if(st.device==='hf'&&st.hf&&!st.hf.water)a.push('加温加湿器の水がない。口が乾くと訴える');
    if(st.device==='none')a.push('酸素はつながっていない')}
  return a.join('。')+'。'};
const OACT={
  look:{l:'視診・聴診する',f:ctx=>{ctx.log('呼吸：'+breathTxt(ctx),'info');ctx.s.looked=true}},
  jcs:{l:'意識を確認する',f:ctx=>{const j=ctx.patient.jcs;ctx.log('意識：'+(j==='0'?'清明。会話できる':j.startsWith('I')?`JCS ${j}。ぼんやりしているが呼びかけには答える`:`JCS ${j}。呼びかけや痛み刺激でやっと開眼する`),'info')}},
  call:{l:'上級医に報告する',f:ctx=>{const p=ctx.patient,sp=Math.round(p.spo2),co2=Math.round(p.co2||40),copd=p.resp&&p.resp.copd;
    ctx.log(copd&&co2>60?`上級医「PaCO₂ ${co2} か。酸素は止めないで、SpO₂ 88〜92% でいこう。意識が悪くなるなら NPPV を考える」`:
      sp<90?`上級医「SpO₂ ${sp} ね。デバイスを上げて。それで足りなければ HFNC を考えよう」`:
      sp>97?`上級医「SpO₂ ${sp} なら下げられそうだね。1段階ずつ減らしてみて」`:`上級医「了解。そのまま見ていて。変化があったら教えて」`,'call')}}
};
const oActs=ks=>ks.map(k=>OACT[k]);
const LEC_META_O={
 'o-goal':{part:'基礎',try:'o1',point:'まず<b>目標 SpO₂</b> を決める。多くは 92〜96%、CO₂ がたまりやすい人は <b>88〜92%</b>。<br>SpO₂ では CO₂ はわからない。'},
 'o-flow':{part:'基礎',try:'o1',point:'<b>低流量</b>（鼻カニュラ・マスク・リザーバー）は呼吸パターンで FiO₂ が変わる。<br><b>高流量</b>（ベンチュリ・HFNC）は設定どおりの濃度が届く。'},
 'o-dev':{part:'基礎',try:'o1',point:'鼻カニュラ 1〜5 L、簡易マスク <b>5 L 以上</b>、リザーバー 10〜15 L（バッグの膨らみを確認）。<br>ベンチュリは指定流量を守る。'},
 'o-meter':{part:'基礎',point:'恒圧式流量計は<b>ボールの中心</b>で読む。<br>加湿瓶は<b>カニュラで 3 L/min を超えるとき</b>と、<b>簡易マスク・リザーバー</b>のときに付ける。'},
 'o-co2':{part:'病態とデバイス',try:'o2',point:'CO₂ 貯留のある患者でも<b>酸素は止めない</b>。88〜92% を目標に、ベンチュリか鼻カニュラ低流量へ。<br>変更後は血液ガスで確かめる。'},
 'o-hfnc':{part:'病態とデバイス',try:'o3',point:'HFNC は流量・FiO₂・温度の3つを設定。流量は吸気流量を上回るように（40〜60 L/min）。<br>加温加湿器には<b>滅菌蒸留水</b>。改善しなければ挿管を遅らせない（ROX 指数）。'},
 'o-nppv':{part:'病態とデバイス',point:'NPPV は<b>換気（CO₂）</b>を助けられる。COPD 増悪と心原性肺水腫がよい適応。<br>CO₂ ナルコーシスでは、挿管の準備をしたうえで試す。'},
 'o-cyl':{part:'運用',try:'o4',point:'残量 ＝ 内容積 × 圧力 × 10、使える時間 ＝ 残量 × <b>0.8</b> ÷ 流量。<br>元栓はゆっくり開け、使い終わったら閉める。'},
 'o-wean':{part:'運用',try:'o5',point:'SpO₂ が目標上限を超えて続けば減らす。<b>1段階ずつ</b>、数分待って確認。<br>簡易マスクを 5 L 未満にしない。'}
};
LECTURE.forEach(c=>Object.assign(c,LEC_META_O[c.id]||{}));
const SCN=[
{id:'o0',title:'操作練習：酸素デバイスの使い方',tag:'デバイス',lv:'入門',summary:'はじめての人向け。流量計の合わせ方、デバイスの付け替え、血液ガス、診察のしかたを順に練習する。',
 speed:2,timeout:1800,patient:{label:'60歳 女性',weight:52,dx:'肺炎（軽症）',baseMap:84,baseHr:92,resp:{shunt:.1,grad:30,pif:30,rrBase:20,sv:.65}},
 monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>操作の練習用シナリオです。患者さんは軽い肺炎で、室内気で SpO₂ 91〜92% です。課題を左から順にやってみましょう。わからなければ「ヒントを見る」を押してください。</p>`,
 order:`<div class="rx">目標 SpO₂ 92〜96%</div><p>CO₂ 貯留のリスク：なし</p>`,
 steps:[['nc','① 鼻カニュラを付けて 2 L/min'],['sm','② 簡易酸素マスクに替えて 5 L/min 以上'],['rm','③ リザーバー付きマスクで 10 L/min 以上'],['vm','④ ベンチュリマスク 28% を指定流量で'],['back','⑤ 鼻カニュラ 2 L/min に戻す'],['abg','⑥ 血液ガスを測る'],['look','⑦ 視診・聴診をする'],['band','⑧ SpO₂ 92〜96% を1分保つ']],
 tips:['① 患者の下の「鼻カニュラ」を選ぶ → 流量計の「＋1」を2回で 2 L/min。流量計はボールの中心で読む。',
  '② 「簡易酸素マスク」を選び、流量計を 5 L/min 以上に。5 L/min 未満だとマスクの中の呼気を吸い直してしまう。',
  '③ 「リザーバー付きマスク」を選び、10 L/min 以上に。リザーバーバッグが吸気でしぼまないことを確かめる。',
  '④ 「ベンチュリマスク」を選び、「ベンチュリの設定」で 28% → 表示された指定流量（4 L/min）に流量計を合わせる。',
  '⑤ 「鼻カニュラ」に戻し、流量計を 2 L/min に。デバイスを替えたら、流量もそのデバイスに合わせ直す。',
  '⑥ 「検査」の「血液ガスを測る」。PaO₂・PaCO₂ が記録に出る。',
  '⑦ 右の「処置・評価」の「視診・聴診する」。呼吸の様子やマスクの状態が記録に出る。',
  '⑧ SpO₂ が 92〜96% に入っていれば、そのまま1分待つ。'],
 acts:oActs(['look','jcs','call']),
 debrief:`<ul><li>流量計はボールの中心で読む。デバイスを替えたら流量も合わせ直す。</li><li>簡易マスクは 5 L/min 以上、リザーバーは 10 L/min 以上（バッグの膨らみを確認）、ベンチュリは指定流量。</li><li>酸素を変えたら、SpO₂ と呼吸の様子、必要なら血液ガスで確かめる。</li></ul>`,
 build(ctx){
   const p=ctx.patient,st=newState();ctx.s.st=st;
   const on=(k,v)=>{if(k==='device')ctx.log(`デバイス：${DEV[v]}`);if(k==='wall')ctx.log(`流量 ${v} L/min`);if(k==='vset')ctx.log(`ベンチュリ ${v}%（指定 ${vReq(v)} L/min）`)};
   const w=renderWall(st,{onChange:on}),f=renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   const a=abgCard(p,(g,txt)=>{ctx.log('血ガス：'+txt,'info');ctx.mark('abg')});
   return{nodes:[f.node,w.node,a],tick:dt=>tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}};
 },
 check(ctx,dt){const st=ctx.s.st,p=ctx.patient,m=ctx.marks;
   if(st.device==='nc'&&st.wall===2&&!m.has('rm'))ctx.mark('nc');
   if(st.device==='sm'&&st.wall>=5)ctx.mark('sm');
   if(st.device==='rm'&&st.wall>=10)ctx.mark('rm');
   if(st.device==='vm'&&st.vSet===28&&st.wall>=vReq(28))ctx.mark('vm');
   if(m.has('rm')&&st.device==='nc'&&st.wall===2)ctx.mark('back');
   if(ctx.s.looked)ctx.mark('look');
   if(m.has('back')&&hold(ctx,dt,'band',p.spo2>=92&&p.spo2<=96.4,60))ctx.mark('band');
   if(m.size>=8&&!ctx.s.fin){ctx.s.fin=1;ctx.log('すべての課題を達成しました。「終了して評価」で結果を確認できます。','ok')}
 }},
{id:'o1',title:'肺炎の患者に酸素を始める',tag:'低流量',lv:'基本',summary:'目標 SpO₂ を決めて、デバイスと流量を選ぶ。流量計の読み方。',
 speed:5,timeout:1500,patient:{label:'78歳 女性',weight:48,dx:'市中肺炎',baseMap:82,baseHr:104,resp:{shunt:.12,grad:40,pif:30,rrBase:24,sv:.65}},
 monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>78歳女性、市中肺炎で入院しました。室内気で SpO₂ 87〜88%、呼吸数 24 回/分。CO₂ 貯留のリスクはありません。</p><p>壁の酸素流量計と各種デバイスが準備されています。指示どおりに酸素を始めてください。</p><p class="note">時間は5倍速です。</p>`,
 order:`<div class="rx">酸素投与　SpO₂ 92〜96% を目標に調整</div><p>CO₂ 貯留リスク：なし</p>`,
 steps:[['dev','適切なデバイス（鼻カニュラ）を選ぶ'],['flow','流量を調整し SpO₂ 92〜96% に'],['keep','目標範囲を3分間保つ']],
 ev:[{t:2,msg:'看護師「SpO₂ 87% です。酸素、どうしますか」'}],acts:oActs(['look', 'jcs', 'call']),
 hint:`<p>軽い低酸素なので、まずは鼻カニュラで十分です。流量1 L/min ごとに FiO₂ は約4%上がります。</p><p>流量計はボールの<b>中心</b>で読みます。SpO₂ が落ち着くまで、変更後に少し待ちましょう。</p>`,
 build(ctx){
   const st=newState();ctx.s.st=st;
   const on=(k,v)=>{
     if(k==='device'){ctx.log(`デバイス：${DEV[v]}`,'info');if(v==='rm'||v==='hf')ctx.deduct('over',10,`${DEV[v]}は、この程度の低酸素には過剰`);if(v==='nc')ctx.mark('dev')}
     if(k==='wall')ctx.log(`流量 ${v} L/min`);
     if(k==='humid')ctx.log(v?'加湿瓶を付けた':'加湿瓶を外した','info');
   };
   const w=renderWall(st,{onChange:on}),f=renderFace(st,ctx.patient,{onChange:on,only:['none','nc','sm','rm','vm']});
   return{nodes:[w.node,f.node],tick:dt=>tickState(st,ctx.patient,dt,st.wall),update:r=>{w.update(r);f.update(r)}};
 },
 check(ctx,dt){
   const st=ctx.s.st,p=ctx.patient;
   if(hold(ctx,dt,'sm',st.device==='sm'&&st.wall<5,20))ctx.deduct('smlow',15,'簡易酸素マスクを 5 L/min 未満で使った（再呼吸）');
   if(hold(ctx,dt,'nc',st.device==='nc'&&st.wall>5,20))ctx.deduct('nchigh',5,'鼻カニュラを 6 L/min 以上にした（効果が少なく不快）');
   if(p.spo2<85&&ctx.t>120)ctx.deduct('low',10,'SpO₂ 85% 未満が続いた');
   const ok=p.spo2>=92&&p.spo2<=96.4&&st.device!=='none';
   if(ok){ctx.mark('flow');ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('keep');ctx.finish(true,`${DEV[st.device]} ${st.wall} L/min で目標範囲を保てました。`)}}else ctx.s.k=0;
 },
 debrief:`<ul><li>軽い低酸素には<b>鼻カニュラ 1〜3 L/min</b>。この患者では 1〜2 L/min で目標に入ります。</li>
  <li>いきなりリザーバーマスクを使うと、必要以上の酸素になり、悪化に気づくのも遅れます。</li>
  <li>簡易酸素マスクを使うなら 5 L/min 以上。少ない流量で足りるならカニュラにします。</li>
  <li>流量計は<b>ボールの中心</b>で読みます。</li></ul>`},

{id:'o2',title:'COPD 増悪とリザーバーマスク',tag:'CO₂',lv:'応用',summary:'高濃度酸素で CO₂ がたまっている。止めずに、調節できるデバイスへ。',
 speed:10,timeout:2700,patient:{label:'72歳 男性',weight:55,dx:'COPD 急性増悪',baseMap:88,baseHr:108,resp:{shunt:.1,grad:30,pif:30,rrBase:26,copd:4.5,co2Base:58,hco3:34,sv:.6}},
 monitor:{trend:'spo2',band:[88,92]},
 lead:`<p>72歳男性、COPD（在宅酸素なし）の急性増悪。救急隊がリザーバー付きマスク 10 L/min で搬送してきました。</p><p>SpO₂ は 99% ですが、来院後しだいに<b>うとうと</b>しています。</p><p class="note">時間は10倍速です。</p>`,
 order:`<div class="rx">目標 SpO₂ 88〜92%</div><p>CO₂ 貯留リスク：<b>あり</b>（COPD）</p>`,
 steps:[['abg1','血液ガスで CO₂ を確認する'],['dev','調節できるデバイス（ベンチュリ 24〜28%／鼻カニュラ）に替える'],['band','SpO₂ 88〜92% に合わせる'],['abg2','変更後に血液ガスを再検する'],['goal','PaCO₂ が下がり、意識が改善する']],
 ev:[{t:2,msg:'救急隊「リザーバーで 10 L 流してきました。来たときより眠そうです」'}],acts:oActs(['look', 'jcs', 'call']),
 hint:`<p>酸素を<b>止めてはいけません</b>。まずベンチュリマスク 24%（指定流量を守る）か、鼻カニュラ 0.5〜1 L/min に替えて、SpO₂ 88〜92% を目指します。</p><p>変更して数分たったら、血液ガスで PaCO₂ を確認しましょう。</p>`,
 build(ctx){
   const p=ctx.patient;p.co2=74;
   const st=newState({device:'rm',wall:10});ctx.s.st=st;
   p.fio2=.9;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=(k,v)=>{
     if(k==='device'){ctx.log(`デバイス：${DEV[v]}`,'info');if(v==='none')ctx.deduct('stop',20,'酸素を完全に止めた（低酸素の危険）');if(v==='vm'||v==='nc'){ctx.mark('dev');ctx.s.changed=ctx.t}}
     if(k==='wall')ctx.log(`流量 ${v} L/min`);
     if(k==='vset')ctx.log(`ベンチュリ ${v}%（指定 ${vReq(v)} L/min）`);
   };
   const w=renderWall(st,{onChange:on}),f=renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   const a=abgCard(p,(g,txt)=>{ctx.log('血ガス：'+txt,'info');if(!ctx.s.changed)ctx.mark('abg1');else if(ctx.t-ctx.s.changed>=120)ctx.mark('abg2');else ctx.log('変更直後です。数分待ってから再検しましょう','info')});
   return{nodes:[w.node,f.node,a],tick:dt=>tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r)}};
 },
 check(ctx,dt){
   const st=ctx.s.st,p=ctx.patient;
   if(hold(ctx,dt,'vm',st.device==='vm'&&st.wall<vReq(st.vSet),30))ctx.deduct('vflow',5,'ベンチュリマスクの指定流量より少ない流量で使った');
   if(hold(ctx,dt,'sm',st.device==='sm'&&st.wall<5,30))ctx.deduct('smlow',10,'簡易酸素マスク 5 L/min 未満（再呼吸）');
   if(p.spo2<84)ctx.s.lo=(ctx.s.lo||0)+dt;else ctx.s.lo=0;
   if(ctx.s.lo>60)ctx.deduct('hypox',15,'SpO₂ 84% 未満が1分以上続いた（下げすぎ）');
   if(p.co2>=82)ctx.deduct('nar',10,'PaCO₂ がさらに上がり、意識障害が進んだ（JCS II）');
   if(p.co2>=105){ctx.finish(false,'PaCO₂ が 100 mmHg を超え、昏睡になりました（JCS III）。高濃度酸素を続けた結果です。');return}
   if(ctx.s.lo>300){ctx.finish(false,'低酸素が長く続きました。');return}
   const inb=p.spo2>=87.5&&p.spo2<=92.5;
   if(inb&&ctx.s.changed)ctx.mark('band');
   if(inb&&p.co2<66){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=120){ctx.mark('goal');ctx.finish(true,`PaCO₂ ${Math.round(p.co2)} まで下がり、意識が戻りました。`)}}else ctx.s.g=0;
 },
 debrief:`<ul><li>SpO₂ 99% でも、<b>意識低下は CO₂ 貯留のサイン</b>かもしれません。SpO₂ では CO₂ はわかりません。</li>
  <li><b>酸素は止めずに、減らす</b>。ベンチュリ 24〜28% は FiO₂ が安定していて、COPD に使いやすいデバイスです。</li>
  <li>リザーバーマスクの 10 L/min を単に減らすと、バッグがしぼんで再呼吸になります。デバイスごと替えます。</li>
  <li>変更後 30〜60 分で血液ガスを再検します。改善しなければ NPPV を検討します。</li></ul>`},

{id:'o3',title:'重症肺炎で HFNC を始める',tag:'HFNC',lv:'応用',summary:'低流量デバイスの限界。HFNC の準備と設定、ROX 指数。',
 speed:5,timeout:1800,patient:{label:'64歳 男性',weight:70,dx:'重症肺炎',baseMap:84,baseHr:112,resp:{shunt:.25,grad:45,pif:60,rrBase:36,wob:9,sv:.6}},
 monitor:{trend:'spo2',band:[92,96],extra:'<span>ROX <b class="m-rox">--</b></span>'},
 lead:`<p>64歳男性、重症肺炎。鼻カニュラ 5 L/min で SpO₂ 89〜90%、呼吸数 36 回/分。努力呼吸です。CO₂ 貯留のリスクはありません。</p><p>上級医から「HFNC を始めて」と指示がありました。HFNC 装置はベッドサイドに届いています。</p>`,
 order:`<div class="rx">HFNC 開始<br>流量 40〜60 L/min、FiO₂ は SpO₂ 92〜96% になるよう調整</div>`,
 steps:[['water','加温加湿器に滅菌蒸留水をつなぐ'],['hf','HFNC カニュラに替えて装置を開始'],['flow','流量 40 L/min 以上'],['sp','SpO₂ 92% 以上'],['goal','SpO₂ 92% 以上・呼吸数 28 以下を3分保つ']],
 ev:[{t:2,msg:'看護師「鼻カニュラ 5 L でも 90% を切ります。呼吸がかなり速いです」'}],acts:oActs(['look', 'jcs', 'call']),
 hint:`<p>開始の順序：滅菌水をつなぐ → 流量と FiO₂ を設定 → 開始 → カニュラを装着。</p><p>呼吸が苦しい患者の吸気流量は 60 L/min 近くあります。流量が足りないと室内気で薄まり、死腔の洗い出しも不十分です。</p><p>鼻カニュラやマスクの流量をいくら上げても、呼吸数は下がりません。</p>`,
 build(ctx){
   const p=ctx.patient,st=newState({device:'nc',wall:5});ctx.s.st=st;
   p.fio2=.41;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=(k,v)=>{
     if(k==='device'){ctx.log(`デバイス：${DEV[v]}`,'info');if(v==='none')ctx.deduct('stop',15,'酸素を外した')}
     if(k==='hrun'){ctx.log(v?'HFNC 開始':'HFNC 停止','info');if(v&&!st.hf.water)ctx.deduct('dry',10,'滅菌水をつながずに HFNC を開始した（乾いた高流量ガス）')}
     if(k==='water'&&v)ctx.mark('water');
     if(k==='hflow')ctx.log(`HFNC 流量 ${v} L/min`);if(k==='hfio2')ctx.log(`HFNC FiO₂ ${v}%`);
     if(k==='wall')ctx.log(`流量 ${v} L/min`);
   };
   const w=renderWall(st,{onChange:on}),f=renderFace(st,p,{onChange:on}),h=renderHF(st,{onChange:on});
   return{nodes:[f.node,h.node,w.node],tick:dt=>tickState(st,p,dt,st.wall),update:r=>{w.update(r);f.update(r);h.update(r);
     const rx=document.querySelector('.m-rox');if(rx){const fi=st.device==='hf'&&st.hf.on?st.hf.fio2/100:(st.eff?st.eff.fio2:.21);rx.textContent=fmt(p.spo2/fi/p.rr,2)}}};
 },
 check(ctx,dt){
   const st=ctx.s.st,p=ctx.patient,h=st.hf;
   if(st.device==='hf'&&h.on)ctx.mark('hf');
   if(st.device==='hf'&&h.on&&h.flow>=40)ctx.mark('flow');
   if(st.device==='hf'&&!h.on)ctx.s.off=(ctx.s.off||0)+dt;else ctx.s.off=0;
   if(ctx.s.off>45)ctx.deduct('nooff',10,'HFNC カニュラを付けたのに装置が動いておらず、酸素が届いていない');
   if(st.device==='hf'&&h.on&&h.fio2>=90&&p.spo2>97)ctx.deduct('hifi',5,'FiO₂ を下げられるのに高いまま');
   if(p.spo2<85)ctx.s.lo=(ctx.s.lo||0)+dt;else ctx.s.lo=0;
   if(ctx.s.lo>90){ctx.finish(false,'SpO₂ 85% 未満が続きました。');return}
   if(p.spo2>=92)ctx.mark('sp');
   if(p.spo2>=92&&p.rr<=28.4){ctx.s.g=(ctx.s.g||0)+dt;if(ctx.s.g>=180){ctx.mark('goal');ctx.finish(true,`HFNC ${h.flow} L/min・FiO₂ ${h.fio2}% で安定しました。`)}}else ctx.s.g=0;
 },
 debrief:`<ul><li>呼吸が苦しい患者の吸気流量は 60 L/min 近くあります。低流量デバイスは室内気で薄まり、<b>呼吸仕事量も減らせません</b>。</li>
  <li>HFNC は<b>十分な流量（40〜60 L/min）</b>で、死腔の洗い出しと PEEP 様の効果が出ます。</li>
  <li>加温加湿器には必ず滅菌蒸留水をつなぎ、温度が上がってから装着すると快適です。</li>
  <li>開始後も改善しなければ、挿管が遅れないよう早めに上級医と相談します（ROX 指数などで評価）。</li></ul>`},

{id:'o4',title:'酸素ボンベで CT へ',tag:'ボンベ',lv:'応用',summary:'残量計算、ボンベの選択、元栓と流量、帰室後の片付け。',
 speed:2,timeout:4800,patient:{label:'70歳 男性',weight:62,dx:'肺炎疑い',baseMap:84,baseHr:96,resp:{shunt:.15,grad:40,pif:30,rrBase:22,sv:.62}},
 monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>70歳男性。簡易酸素マスク 5 L/min（壁の配管）で SpO₂ 94% です。胸部 CT に行きます。往復と検査の待ち時間を合わせて<b>約40分</b>かかる見込みです。</p><p>搬送用カートには酸素ボンベが2本あります。</p>`,
 order:`<div class="rx">簡易酸素マスク 5 L/min を継続したまま CT へ搬送</div><p>所要時間 約40分</p>`,
 steps:[['read','ボンベAの元栓を開けて圧力を読む'],['calc','ボンベAの使える時間を計算する'],['pick','40分もつボンベにつなぎ替える'],['flow','ボンベの流量を 5 L/min に'],['go','搬送を終える'],['close','帰室後、壁に戻してボンベの元栓を閉める']],
 ev:[{t:2,msg:'放射線科「CT の準備ができました。下りてきてください」'}],acts:oActs(['look', 'call']),
 hint:`<p>残量(L) ＝ 3.4 × 圧力(MPa) × 10。使える時間 ＝ 残量 × 0.8 ÷ 流量。</p><p>圧力計は元栓を開けないと動きません。</p><p>つなぎ替えは、ボンベの元栓を開けて流量を合わせてから。</p>`,
 build(ctx){
   const p=ctx.patient,st=newState({device:'sm',wall:5,source:'wall'});ctx.s.st=st;
   const cyl=[{name:'A',p:5.0,open:false,flow:0},{name:'B',p:14.7,open:false,flow:0}];ctx.s.cyl=cyl;
   p.fio2=.4;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=(k,v)=>{
     if(k==='open'){ctx.log(`ボンベ${v.name}の元栓を開けた（${fmt(v.p,1)} MPa）`,'info');if(v.name==='A')ctx.mark('read')}
     if(k==='close')ctx.log(`ボンベ${v.name}の元栓を閉めた`);
     if(k==='cflow')ctx.log(`ボンベ${v.name}の流量 ${v.flow} L/min`);
     if(k==='source'){ctx.log(v==='wall'?'壁の流量計につないだ':`ボンベ${v}につないだ`,'info')}
     if(k==='wall')ctx.log(`壁の流量 ${v} L/min`);
   };
   const w=renderWall(st,{onChange:on,noHumid:true,sub:'病室の壁'}),cart=renderCart(cyl,st,{onChange:on});
   const f=renderFace(st,p,{onChange:on,only:['sm'],sourceText:()=>st.source==='wall'?'壁の流量計':`ボンベ${st.source}`});
   const calc=el(`<div class="tray"><h3>残量の計算</h3><p>ボンベA（内容積 3.4 L）は、5 L/min で何分使えますか（安全係数 0.8）。</p>
     <div class="row"><input class="ans" type="number" inputmode="decimal" style="font-size:16px;min-height:44px;width:110px;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"> 分 <button class="btn b-ans" type="button">答える</button></div>
     <h3 style="margin-top:16px">搬送</h3><p class="tr-st">病室にいます。</p><button class="btn pri b-go" type="button">CT へ出発する</button></div>`);
   $('.b-ans',calc).addEventListener('click',()=>{
     const v=parseFloat($('.ans',calc).value);if(!(v>0)){toast('数字を入れてください');return}
     if(v>=25&&v<=29.5){ctx.mark('calc');ctx.log(`正解：3.4×5×10＝170 L、×0.8÷5 ≒ 27分`,'ok')}
     else if(v>=32&&v<=36){ctx.mark('calc');ctx.deduct('sf',5,'安全係数 0.8 を入れずに計算した（約34分）')}
     else{ctx.deduct('calcng',10,`計算ちがい（${v}分）。正しくは約27分`);ctx.mark('calc')}
     $('.b-ans',calc).disabled=true;
   });
   $('.b-go',calc).addEventListener('click',()=>{
     if(ctx.s.phase)return;
     if(st.source==='wall'){toast('患者のチューブが壁の流量計につながったままです');return}
     const c=cyl.find(x=>x.name===st.source);
     if(!c.open||c.flow<=0){toast(`ボンベ${c.name}から酸素が出ていません`);return}
     if(c.flow!==5)ctx.deduct('cflow',10,`ボンベの流量が指示と違う（${c.flow} L/min）`);else ctx.mark('flow');
     if(c.name==='B')ctx.mark('pick');
     ctx.s.phase='go';ctx.s.goT=ctx.t;ctx.s.speed0=ctx.sim.speed;ctx.sim.speed=60;
     $('.b-go',calc).disabled=true;ctx.log(`ボンベ${c.name}で CT へ出発（60倍速）`,'info');
   });
   ctx.s.calc=calc;
   return{nodes:[f.node,cart.node,calc,w.node],tick:dt=>{
       let sup=0;
       cyl.forEach(c=>{if(c.open&&c.flow>0&&c.p>0){c.p=Math.max(0,c.p-c.flow*dt/60/34);if(st.source===c.name)sup=c.flow}});
       if(st.source==='wall')sup=ctx.s.phase==='go'?0:st.wall;
       tickState(st,p,dt,sup);
     },update:r=>{w.update(r);cart.update(r);f.update(r);
       if(ctx.s.phase==='go'){$('.tr-st',calc).textContent=`搬送中…… ${Math.floor((ctx.t-ctx.s.goT)/60)}分 / 40分`}
       if(ctx.s.phase==='back')$('.tr-st',calc).textContent='病室に戻りました。';}};
 },
 check(ctx,dt){
   const st=ctx.s.st,p=ctx.patient,cyl=ctx.s.cyl;
   if(ctx.s.phase==='go'){
     const c=cyl.find(x=>x.name===st.source);
     if(c&&c.p<=0){ctx.finish(false,`搬送開始から ${Math.round((ctx.t-ctx.s.goT)/60)} 分でボンベ${c.name}が空になりました。マスク内で再呼吸が起こり、SpO₂ が下がります。`);return}
     if(ctx.t-ctx.s.goT>=2400){ctx.s.phase='back';ctx.sim.speed=ctx.s.speed0||2;ctx.mark('go');ctx.log('CT から帰室しました。壁の配管に戻して片付けを','info')}
   }
   if(ctx.s.phase==='back'&&st.source==='wall'&&st.wall===5&&cyl.every(c=>!c.open)){ctx.mark('close');ctx.finish(true,'安全に搬送し、片付けまでできました。')}
   if(ctx.s.phase!=='go'&&st.source!=='wall'){const c=cyl.find(x=>x.name===st.source);if(!c.open||c.flow===0){ctx.s.gap=(ctx.s.gap||0)+dt;if(ctx.s.gap>30)ctx.deduct('gap',10,'つなぎ替えたのに酸素が出ていない時間があった')}}
 },
 debrief:`<ul><li>ボンベA：3.4 × 5 × 10 ＝ 170 L、× 0.8 ÷ 5 ＝ <b>約27分</b>。40分の搬送には足りません。</li>
  <li>ボンベB：満充填で約 500 L、× 0.8 ÷ 5 ＝ 約80分。</li>
  <li>圧力計は<b>元栓を開けてはじめて</b>圧力を示します。出発前に必ず開けて確認します。</li>
  <li>簡易酸素マスクで酸素が止まると、マスク内の再呼吸で急速に悪化します。</li>
  <li>帰室後は壁の配管に戻し、ボンベの<b>元栓を閉め、流量を0に</b>。空に近いボンベは交換に出します。</li></ul>`},
{id:'o5',title:'よくなってきた患者の酸素を減らす',tag:'減量',lv:'基本',summary:'過剰な酸素に気づき、1段階ずつ減らして室内気へ。',
 speed:10,timeout:3600,patient:{label:'66歳 男性',weight:60,dx:'肺炎（改善中）',baseMap:84,baseHr:96,resp:{shunt:.12,grad:25,pif:30,rrBase:22,sv:.68}},
 monitor:{trend:'spo2',band:[92,96]},
 lead:`<p>66歳男性、肺炎で入院4日目。抗菌薬が効いて、解熱し、呼吸も楽になってきました。</p><p>入院時の指示のまま、<b>簡易酸素マスク 6 L/min</b> が続いています。</p><p class="note">時間は10倍速です。肺炎は時間とともに改善していきます。</p>`,
 order:`<div class="rx">酸素投与　SpO₂ 92〜96% を目標に調整（可能なら中止）</div>`,
 steps:[['nc','マスクから鼻カニュラへ替える'],['down','流量を1段階ずつ下げる'],['ra','室内気にする'],['keep','室内気で SpO₂ 92% 以上を3分保つ']],
 ev:[{t:2,msg:'看護師「SpO₂ 99% がずっと続いています。酸素はこのままでいいですか」'}],acts:oActs(['look', 'jcs', 'call']),
 hint:`<p>SpO₂ が目標の上限を超えています。マスク → 鼻カニュラ（2〜3 L）→ 1 L → 室内気（デバイス「なし」）と、1段階ずつ。</p><p>変えるたびに、SpO₂ が落ち着くまで待ちましょう。</p>`,
 build(ctx){
   const p=ctx.patient,st=newState({device:'sm',wall:6});ctx.s.st=st;p.fio2=.45;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];ctx.s.last=6;
   const on=(k,v)=>{
     if(k==='device'){ctx.log(`デバイス：${DEV[v]}`,'info');if(v==='nc')ctx.mark('nc');if(v==='rm'||v==='hf')ctx.deduct('up',10,'改善しているのに酸素を強めた')}
     if(k==='wall'){ctx.log(`流量 ${v} L/min`);if(v<ctx.s.last&&st.device==='nc')ctx.mark('down');if(ctx.s.last-v>=3&&st.device==='nc'&&v>0)ctx.deduct('jump',5,'一度に大きく下げた');ctx.s.last=v}
   };
   const w=renderWall(st,{onChange:on}),f=renderFace(st,p,{onChange:on,only:['none','nc','sm','rm','vm']});
   return{nodes:[f.node,w.node],tick:dt=>{p.resp.shunt=Math.max(.02,p.resp.shunt-dt*.00006);tickState(st,p,dt,st.wall)},update:r=>{w.update(r);f.update(r)}};
 },
 check(ctx,dt){
   const st=ctx.s.st,p=ctx.patient;
   if(hold(ctx,dt,'hi',p.spo2>=98&&st.device!=='none',600))ctx.deduct('hi',10,'SpO₂ 98% 以上のまま10分以上、酸素を減らさなかった');
   if(hold(ctx,dt,'sm',st.device==='sm'&&st.wall<5,20))ctx.deduct('smlow',10,'簡易酸素マスクを 5 L/min 未満にした（再呼吸）');
   if(hold(ctx,dt,'lo',p.spo2<90,60))ctx.deduct('lo',10,'減らしすぎて SpO₂ 90% 未満が続いた');
   const ra=st.device==='none'||(st.device==='nc'&&st.wall===0);
   if(ra&&ctx.marks.has('nc'))ctx.mark('ra');
   if(ra&&p.spo2>=92){ctx.s.k=(ctx.s.k||0)+dt;if(ctx.s.k>=180){ctx.mark('keep');ctx.finish(true,'室内気で安定しました。酸素を終了できます。')}}else ctx.s.k=0;
 },
 debrief:`<ul><li>改善している患者の<b>過剰な酸素</b>に気づくのも大切な仕事です。</li>
  <li>マスクは 5 L/min 未満にせず、鼻カニュラに替えてから下げます。</li>
  <li>1段階ずつ下げて、SpO₂ が落ち着くのを待ちます。</li>
  <li>室内気にしたら、動いたときの SpO₂ も確認しましょう。</li></ul>`},

{id:'o6',title:'HFNC で改善しない',tag:'HFNC',lv:'上級',summary:'設定を最大近くまで上げても悪化する。挿管が遅れないよう、根拠を持って相談する。',
 speed:10,timeout:4200,patient:{label:'71歳 男性',weight:65,dx:'重症肺炎（ARDS 疑い）',baseMap:82,baseHr:110,resp:{shunt:.24,grad:45,pif:60,rrBase:34,wob:9,sv:.6}},
 monitor:{trend:'spo2',band:[92,96],extra:'<span>ROX <b class="m-rox">--</b></span>'},
 lead:`<p>71歳男性、重症肺炎。2時間前から HFNC 50 L/min・FiO₂ 50% で管理しています。</p><p>上級医からは「SpO₂ 92% 以上を目標に調整して。だめそうなら早めに呼んで」と言われています。</p><p class="note">時間は10倍速です。病状は少しずつ進行します。</p>`,
 order:`<div class="rx">HFNC　SpO₂ 92〜96% を目標に流量・FiO₂ を調整<br>改善しなければ上級医に連絡（挿管の検討）</div>`,
 steps:[['adj','流量・FiO₂ を上げて対応する'],['rox','ROX 指数を確認する'],['call','根拠を持って上級医に挿管を相談する']],
 ev:[{t:2,msg:'看護師「HFNC を始めて2時間です。まだ呼吸が速いです」'}],acts:oActs(['look', 'jcs']),
 hint:`<p>ROX 指数 ＝（SpO₂ ÷ FiO₂）÷ 呼吸数。4.88 以上なら成功しやすいとされます。失敗（挿管）しやすい目安は時間で変わり、2 時間で 2.85 未満、6 時間で 3.47 未満、12 時間で 3.85 未満です。4.88 に届かず下がっていくなら、早めに相談します。</p><p>FiO₂ を 80% 以上にしても SpO₂ が保てない、呼吸数が下がらない、は挿管を考えるサインです。</p>`,
 build(ctx){
   const p=ctx.patient,st=newState({device:'hf',hf:{on:true,flow:50,fio2:50,temp:37,cur:37,water:true}});ctx.s.st=st;
   p.fio2=.47;p.peep=2;p.washout=.83;p.respCalc();p.spo2=p.spTarget;p.histS=[p.spo2];
   const on=(k,v)=>{if(k==='hflow'||k==='hfio2'){ctx.log(`HFNC ${st.hf.flow} L/min・FiO₂ ${st.hf.fio2}%`);if((k==='hflow'&&v>50)||(k==='hfio2'&&v>50))ctx.mark('adj')}
     if(k==='hrun'&&!v)ctx.deduct('stop',15,'HFNC を止めた');if(k==='device'&&v!=='hf')ctx.deduct('dev',15,'HFNC から低流量デバイスへ替えた（悪化する）')};
   const f=renderFace(st,p,{onChange:on,only:['hf','rm']}),h=renderHF(st,{onChange:on});
   const call=el(`<div class="tray"><h3>上級医に連絡</h3><p>根拠を選んで連絡します。</p><button class="btn b-rox" type="button">ROX 指数を計算する</button> <button class="btn pri b-call" type="button">挿管を相談する</button><p class="note rox-out" style="margin-top:8px"></p></div>`);
   const rox=()=>{const fi=st.hf.on?st.hf.fio2/100:.21;return p.spo2/fi/p.rr};
   $('.b-rox',call).addEventListener('click',()=>{const r=rox();$('.rox-out',call).textContent=`ROX ＝ (${Math.round(p.spo2)} ÷ ${(st.hf.fio2/100).toFixed(2)}) ÷ ${Math.round(p.rr)} ＝ ${fmt(r,2)}`;ctx.mark('rox');ctx.log(`ROX ${fmt(r,2)}`,'info')});
   $('.b-call',call).addEventListener('click',async()=>{
     const was=ctx.sim.paused;ctx.sim.paused=true;
     const r=await D.modal({title:'相談の根拠',html:'<p>いまの状態で、いちばん適切な根拠を選んでください。</p>',actions:[{label:'FiO₂ を上げても SpO₂ が保てず、ROX が 4.88 に届かない',value:'fail',primary:true},{label:'SpO₂ が 96% を超えている',value:'hi'},{label:'なんとなく不安',value:'vague'}]});
     ctx.sim.paused=was;if(!r)return;
     const R=rox(),bad=(st.hf.fio2>=80&&p.spo2<92)||(R<4.88&&st.hf.fio2>=60);
     if(r==='fail'&&bad){ctx.mark('call');ctx.finish(true,`ROX ${fmt(R,2)}、FiO₂ ${st.hf.fio2}% で SpO₂ ${Math.round(p.spo2)}%。適切なタイミングで相談できました。`)}
     else if(r==='fail'){ctx.deduct('early',5,`まだ調整の余地がある（ROX ${fmt(R,2)}・FiO₂ ${st.hf.fio2}%）`)}
     else ctx.log('根拠を数字で伝えましょう','info');
   });
   return{nodes:[f.node,h.node,call],tick:dt=>{p.resp.shunt=Math.min(.5,p.resp.shunt+dt*.00004);tickState(st,p,dt,0)},update:r=>{f.update(r);h.update(r);const rx=document.querySelector('.m-rox');if(rx)rx.textContent=fmt(rox(),2)}};
 },
 check(ctx,dt){
   const p=ctx.patient;
   if(hold(ctx,dt,'lo',p.spo2<85,180)){ctx.finish(false,'SpO₂ 85% 未満が3分以上続きました。挿管の相談が遅れています。');return}
 },
 debrief:`<ul><li>HFNC は「時間を稼ぐ」治療です。改善しないまま続けると、<b>挿管が遅れて</b>予後が悪くなります。</li>
  <li>FiO₂ を 80〜100% に上げても SpO₂ が保てない、呼吸数が下がらない、ROX が 4.88 に届かず下がっていく、は挿管を考えるサイン（失敗しやすい目安：2 時間で 2.85 未満、6 時間で 3.47 未満、12 時間で 3.85 未満）。</li>
  <li>相談は「HFNC ○ L/min・FiO₂ ○% で SpO₂ ○%、呼吸数 ○、ROX ○」と<b>数字で</b>伝えます。</li></ul>`}
];
/* ================= 画面 ================= */
const TABS=[['lecture','講義'],['scenario','シナリオ演習'],['free','フリー操作']];
function progressText(){
  const lec=LECTURE.filter(c=>store.get('lec:'+c.id,false)).length;
  const sc=SCN.filter(s=>store.get('best:'+s.id,null)!=null).length;
  return `講義 ${lec}/${LECTURE.length}・シナリオ ${sc}/${SCN.length} クリア`;
}
const PRESET={
  mild:{label:'軽症肺炎',weight:50,dx:'肺炎（軽症）',baseMap:82,baseHr:100,resp:{shunt:.12,grad:40,pif:30,rrBase:24,sv:.65}},
  copd:{label:'COPD 増悪',weight:55,dx:'COPD 急性増悪',baseMap:88,baseHr:106,resp:{shunt:.1,grad:30,pif:30,rrBase:26,copd:4.5,co2Base:58,hco3:34,sv:.6}},
  severe:{label:'重症肺炎',weight:70,dx:'重症肺炎',baseMap:84,baseHr:112,resp:{shunt:.25,grad:45,pif:60,rrBase:36,wob:9,sv:.6}}
};
function freeView(body){
  const sim=new D.Sim();let P,st,w,f,h,mon;
  const n=el(`<div class="free"><aside class="play-side"><div class="mon-slot"></div>
    <div class="card"><h3>練習の条件</h3><div class="form"><label>患者<select class="f-p"><option value="mild">軽症肺炎</option><option value="copd">COPD 増悪（CO₂ 貯留あり）</option><option value="severe">重症肺炎（努力呼吸）</option></select></label></div>
      <div class="row" style="margin-top:12px"><div class="spd" role="group" aria-label="時間の速さ">${[1,5,10].map(v=>`<button type="button" data-s="${v}" aria-pressed="${v===5}">×${v}</button>`).join('')}</div><button class="btn b-reset" type="button">リセット</button></div>
      <p class="note">フリー操作では、推定 FiO₂ を表示します（実際のベッドサイドでは見えません）。</p></div>
    <div class="abg-slot"></div></aside><div class="devs dv"></div></div>`);
  body.appendChild(n);D.mod.freeLayout(n);const mk=D.mobileKit(n,()=>P,[['dev','機器'],['side','モニター・記録']],{sim});sim.speed=5;
  function setup(){
    P=new D.Patient(PRESET[$('.f-p',n).value]);st=newState();
    const dv=$('.dv',n);dv.innerHTML='';
    w=renderWall(st);f=renderFace(st,P,{showFi:true});h=renderHF(st);
    dv.appendChild(f.node);dv.appendChild(w.node);dv.appendChild(h.node);
    const ms=$('.mon-slot',n);ms.innerHTML='';mon=D.monitor(P,{sim,trend:'spo2',band:P.resp.copd?[88,92]:[92,96]});ms.appendChild(mon.node);mon.update(1);
    const as=$('.abg-slot',n);as.innerHTML='';as.appendChild(abgCard(P));
  }
  sim.on(dt=>{tickState(st,P,dt,st.wall);P.tick(dt)});
  sim.onRender((t,r)=>{mk.update(r);w.update(r);f.update(r);h.update(r);mon.update(r)});
  $('.spd',n).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;sim.speed=+b.dataset.s;$$('.spd button',n).forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $('.b-reset',n).addEventListener('click',setup);$('.f-p',n).addEventListener('change',setup);
  setup();sim.start();
  return{leave(){sim.stop()}};
}

const M={id:'oxygen',title:'酸素投与デバイス',progress:progressText,tabs:TABS};
D.register({id:'oxygen',name:'酸素投与デバイス',progress:progressText,
  enter(app,sub){
    if(sub.startsWith('play-')){
      const sc=SCN.find(x=>x.id===sub.slice(5));
      if(sc){let r;const run=()=>{app.innerHTML='';r=D.runScenario(app,sc,{onExit:()=>{location.hash='#oxygen'},onRetry:()=>{r.leave();run()}})};run();return{leave(){r&&r.leave()}}}
    }
    const tab=TABS.some(t=>t[0]===sub)?sub:'scenario';
    const body=D.mod.frame(app,tab,M);
    if(tab==='lecture')D.mod.lectureView(body,LECTURE,'oxygen');
    else if(tab==='free')return freeView(body);
    else D.mod.scenarioList(body,SCN,'oxygen');
    return null;
  }
});
D.oxygen={OACT,hold,breathTxt,effect,SCN,LECTURE,renderCart,VENT,vReq,renderWall,renderFace,renderHF,abgCard,newState,tickState,DEV};
})();
