/* 医療機器道場 — 機器の音（Web Audio で合成）
   ・アラーム：IEC 60601-1-8 の考え方に近い「高・中・低」の3段階。倍音を含む音色で、パルスの数と間隔で緊急度を分ける
       高（止まるアラーム：閉塞・空・押子外れ・ドア開・気泡）：ピピピ・ピピ を 2.5 秒ごと
       中（完了・残量少・開始忘れ）：ピピピ を 7 秒ごと
       低：ポーン ポーン を 15 秒ごと
   ・キー操作のピッ、開始・停止の2音、ナースコールのピンポーン
   ・流れの音：酸素流量計のシュー、加湿瓶・水封室・吸引圧制御室のポコポコ、HFNC の送風、吸引のズズズ
   ・シナリオの開始前・一時停止中・終了後は鳴らさない（setHold）。音のボタン（アラーム音：オフ）で全部止まる */
(()=>{
'use strict';
const D=window.Dojo;
let hold=false,master=null,noiseBuf=null,wave=null,waveSoft=null;
const A=()=>{const a=D.audio&&D.audio();if(!a||a.state!=='running')return null;if(!master){
    const comp=a.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=4;comp.attack.value=.003;comp.release.value=.2;
    master=a.createGain();master.gain.value=.9;master.connect(comp);comp.connect(a.destination);
    const n=a.sampleRate*2;noiseBuf=a.createBuffer(1,n,a.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;
    const harm=(hs)=>{const re=new Float32Array(hs.length+1),im=new Float32Array(hs.length+1);hs.forEach((h,i)=>im[i+1]=h);return a.createPeriodicWave(re,im)};
    wave=harm([1,.55,.42,.3,.2,.12,.08]);waveSoft=harm([1,.3,.12,.05]);}
  return a};
const on=()=>D.sndOn&&D.sndOn();
const live=()=>on()&&!hold;

/* ---------- 1音 ---------- */
function tone(f,t0,len,vol,{w='hard',att=.008,rel=.03,glide=0}={}){
  const a=A();if(!a)return;const o=a.createOscillator(),g=a.createGain();o.setPeriodicWave(w==='hard'?wave:waveSoft);
  o.frequency.setValueAtTime(f,t0);if(glide)o.frequency.linearRampToValueAtTime(f*glide,t0+len);
  g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(vol,t0+att);g.gain.setValueAtTime(vol,t0+len-rel);g.gain.linearRampToValueAtTime(0,t0+len);
  o.connect(g);g.connect(master);o.start(t0);o.stop(t0+len+.02);
}
function bell(f,t0,vol,dur=1.1){const a=A();if(!a)return;[[1,1],[2.01,.35],[3.02,.12],[4.1,.06]].forEach(([m,v])=>{const o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=f*m;
  g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(vol*v,t0+.006);g.gain.exponentialRampToValueAtTime(.0001,t0+dur*(m>1?.5:1));o.connect(g);g.connect(master);o.start(t0);o.stop(t0+dur+.05)})}
function click(t0,vol=.05){const a=A();if(!a)return;const s=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();s.buffer=noiseBuf;f.type='highpass';f.frequency.value=2500;
  g.gain.setValueAtTime(vol,t0);g.gain.exponentialRampToValueAtTime(.0001,t0+.012);s.connect(f);f.connect(g);g.connect(master);s.start(t0,Math.random());s.stop(t0+.02)}
// 水の中の泡（周波数が上がりながら減衰する正弦波）
function pop(t0,size,vol){const a=A();if(!a)return;const o=a.createOscillator(),g=a.createGain(),lp=a.createBiquadFilter();
  const f0=(260+(1-size)*900)*(.8+Math.random()*.45),dur=.025+size*.06;o.type='sine';o.frequency.setValueAtTime(f0,t0);o.frequency.exponentialRampToValueAtTime(f0*(1.6+Math.random()*.6),t0+dur);
  lp.type='lowpass';lp.frequency.value=2600;g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(vol*(.6+Math.random()*.6),t0+.003);g.gain.exponentialRampToValueAtTime(.0001,t0+dur*1.6);
  o.connect(g);g.connect(lp);lp.connect(master);o.start(t0);o.stop(t0+dur*1.7)}

/* ---------- 単発 ---------- */
const S={
  setHold(b){hold=!!b;if(hold)Object.values(V).forEach(v=>v.quiet())},
  key(){if(!on())return;const a=A();if(!a)return;const t=a.currentTime;click(t,.03);tone(2350,t,.045,.028,{w:'soft',att:.002,rel:.01})},
  start(){if(!on())return;const a=A();if(!a)return;const t=a.currentTime;tone(1568,t,.07,.03,{w:'soft'});tone(2093,t+.09,.09,.03,{w:'soft'})},
  stop(){if(!on())return;const a=A();if(!a)return;const t=a.currentTime;tone(2093,t,.07,.03,{w:'soft'});tone(1568,t+.09,.09,.03,{w:'soft'})},
  chime(){if(!on())return;const a=A();if(!a)return;const t=a.currentTime;bell(659.3,t,.05);bell(523.3,t+.38,.05,1.3)},
  warn(){if(!on())return;const a=A();if(!a)return;const t=a.currentTime;tone(233,t,.16,.03,{w:'soft'});tone(196,t+.17,.2,.03,{w:'soft'})},
  // NIBP：カフに空気を送るポンプの音（約2秒）と、少しずつ抜ける音
  nibp(){if(!live())return;const a=A();if(!a)return;const t=a.currentTime;
    const o=a.createOscillator(),lp=a.createBiquadFilter(),g=a.createGain();o.type='sawtooth';o.frequency.setValueAtTime(92,t);o.frequency.linearRampToValueAtTime(78,t+2.2);
    lp.type='lowpass';lp.frequency.value=520;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.022,t+.08);g.gain.setValueAtTime(.022,t+2.1);g.gain.linearRampToValueAtTime(0,t+2.25);
    o.connect(lp);lp.connect(g);g.connect(master);o.start(t);o.stop(t+2.3);
    const s=a.createBufferSource(),bp=a.createBiquadFilter(),g2=a.createGain();s.buffer=noiseBuf;bp.type='bandpass';bp.frequency.value=2200;bp.Q.value=1.2;
    g2.gain.setValueAtTime(0,t+2.3);g2.gain.linearRampToValueAtTime(.008,t+2.4);g2.gain.linearRampToValueAtTime(0,t+3.9);s.connect(bp);bp.connect(g2);g2.connect(master);s.start(t+2.3,Math.random());s.stop(t+4)},
  /* アラーム：毎フレーム呼ぶ。prio 0＝なし、1 低、2 中、3 高。base は機器ごとの基本の高さ */
  alarm(id,prio,base=880){
    const st=AL[id]||(AL[id]={p:0,next:0});const a=A();if(!a){st.p=prio;return}const now=a.currentTime;
    if(!live()||!prio){st.p=prio;return}
    if(prio!==st.p){st.p=prio;st.next=now+.05}
    if(now<st.next)return;
    if(prio===3){[0,.16,.32,.6,.76].forEach((d,i)=>tone(base*(i<3?1:1.122),now+d,.12,.06));st.next=now+2.5}
    else if(prio===2){[0,.25,.5].forEach(d=>tone(base*.84,now+d,.17,.045));st.next=now+7}
    else{tone(base*.67,now,.3,.035,{w:'soft'});tone(base*.67,now+.5,.3,.035,{w:'soft'});st.next=now+15}
  }
};
const AL={};

/* ---------- 続く音（流れ・泡）：機器ごとに1つ。DOM から外れたら自動で止める ---------- */
const V={};
function voice(id,node){
  if(V[id])return V[id];
  let src=null,bp=null,g=null,last=performance.now(),acc=0;
  const ensure=()=>{const a=A();if(!a)return null;if(!src){src=a.createBufferSource();src.buffer=noiseBuf;src.loop=true;bp=a.createBiquadFilter();bp.type='bandpass';bp.frequency.value=3000;bp.Q.value=.7;g=a.createGain();g.gain.value=0;src.connect(bp);bp.connect(g);g.connect(master);src.start(0,Math.random()*1.5)}return a};
  const v=V[id]={node,
    /* hiss：0〜1 程度の大きさ、freq：中心周波数、q：鋭さ。bub：泡の数（毎秒）、size：泡の大きさ 0〜1、bvol：泡の音量 */
    set({hiss=0,freq=3000,q=.7,bub=0,size=.5,bvol=.05}={}){
      const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;
      if(!live()){v.quiet();return}
      const a=ensure();if(!a)return;const t=a.currentTime;
      g.gain.setTargetAtTime(hiss,t,.08);bp.frequency.setTargetAtTime(freq,t,.1);bp.Q.setTargetAtTime(q,t,.1);
      acc+=bub*dt;while(acc>=1){acc-=1;pop(t+Math.random()*dt,size*(.7+Math.random()*.6),bvol)}
      if(acc>0&&Math.random()<acc*.02)acc=0;
    },
    quiet(){if(g&&D.audio&&D.audio())g.gain.setTargetAtTime(0,D.audio().currentTime,.05);acc=0},
    kill(){try{src&&src.stop();src&&src.disconnect();g&&g.disconnect()}catch(e){}src=null;delete V[id]}
  };
  return v;
}
S.voice=voice;
setInterval(()=>{Object.values(V).forEach(v=>{if(v.node&&!v.node.isConnected)v.kill()});if(!on())Object.values(V).forEach(v=>v.quiet())},800);
window.addEventListener('dojo:leave',()=>{Object.values(V).forEach(v=>v.kill());Object.keys(AL).forEach(k=>delete AL[k]);hold=false});
window.addEventListener('dojo:sound',()=>{if(!on())Object.values(V).forEach(v=>v.quiet())});
D.snd=S;
})();
