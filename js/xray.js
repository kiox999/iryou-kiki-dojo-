/* 医療機器道場 — 胸部X線（BodyParts3D の全身ボリュームから DRR を作る）
   救急画像道場と同じボリューム（vol/whole_M.txt）とラベル表（data/xray.json）を使う。
   左肺（ラベル 10 肺・80 肺血管）のボクセルを、状態に合わせて
   「空気（気胸）」「液体（血胸・胸水：仰臥位なので背側から）」に置き換えて投影する。 */
(()=>{
'use strict';
const D=window.Dojo;
let prep=null,loading=null;
function b64(txt){const s=atob(txt.trim());const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u}
async function gunzip(u8){const ds=new DecompressionStream('gzip');return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer())}
async function load(){
  if(prep)return prep;if(loading)return loading;
  loading=(async()=>{
    const meta=await (await fetch('data/xray.json')).json();
    const raw=await gunzip(b64(await (await fetch('vol/whole_M.txt')).text()));
    const [nx,ny,nz]=meta.dims,sp=meta.sp,o=meta.o,hu=meta.hu;
    const m=new Float32Array(256);
    for(let l=0;l<128;l++){const h=hu[l];let u=Math.max(0,1+h/1000);if(h>150)u*=1+(h-150)/1500;m[l]=u;m[l|128]=u}
    const x0=Math.round((-210-o[0])/sp),x1=Math.round((210-o[0])/sp),zt=o[2]+(nz-1)*sp;
    const r0=Math.round((zt-1425)/sp),r1=Math.round((zt-1075)/sp);
    const W=x1-x0,H=r1-r0,mid=Math.round((0-o[0])/sp);
    const base=new Float32Array(W*H);
    const LX=[],LR=[],LY=[],LZ=[],LV=[];
    for(let r=0;r<H;r++){
      const z=nz-1-(r0+r),zo=z*nx*ny;
      for(let y=0;y<ny;y++){const yo=zo+y*nx;
        for(let x=x0;x<x1;x++){const lab=raw[yo+x];
          if(x>mid&&(lab===10||lab===80)){LX.push(x-x0);LR.push(r);LY.push(y);LZ.push(z);LV.push(lab)}
          else base[r*W+x-x0]+=m[lab];}}
    }
    const n=LX.length;
    const lx=Int16Array.from(LX),lr=Int16Array.from(LR),ly=Int16Array.from(LY),lz=Int16Array.from(LZ),lv=Uint8Array.from(LV);
    // 肺門の位置（左肺の内側寄りの重心）
    let sx=0,sy=0,sz=0;const xs=Array.from(lx).sort((a,b)=>a-b),xq=xs[Math.floor(n*.15)];let c=0;
    for(let i=0;i<n;i++){sy+=ly[i];sz+=lz[i];if(lx[i]<=xq){sx+=lx[i];c++}}
    const hx=sx/c,hy=sy/n,hz=sz/n;
    // 液体は背側（y 小）から、空気は肺門から遠い・腹側（y 大）から
    const fo=Array.from({length:n},(_,i)=>i).sort((a,b)=>(ly[a]+((a*2654435761>>>0)%100)/700)-(ly[b]+((b*2654435761>>>0)%100)/700));
    const dist=new Float32Array(n);
    for(let i=0;i<n;i++){const dx=lx[i]-hx,dy=(ly[i]-hy)*.7,dz=(lz[i]-hz)*.8;dist[i]=Math.sqrt(dx*dx+dy*dy+dz*dz)+(ly[i]-hy)*.4}
    const ao=Array.from({length:n},(_,i)=>i).sort((a,b)=>dist[b]-dist[a]);
    // 正常像の濃度範囲（以後この範囲で表示して、変化が比べられるようにする）
    const P0=new Float32Array(base);for(let i=0;i<n;i++)P0[lr[i]*W+lx[i]]+=m[lv[i]];
    for(let i=0;i<P0.length;i++)P0[i]*=sp;
    const smp=[];for(let i=0;i<P0.length;i+=7)if(P0[i]>15)smp.push(P0[i]);smp.sort((a,b)=>a-b);
    prep={W,H,sp,base,n,lx,lr,ly,lv,fo,ao,m,lo:smp[Math.floor(smp.length*.03)],hi:smp[Math.floor(smp.length*.997)],
      tube:{x:Math.round((150-o[0])/sp)-x0,lungTopR:0}};
    return prep;
  })();
  return loading;
}
function boxBlur(A,w,h,r){const T=new Float32Array(w*h),O=new Float32Array(w*h),n=2*r+1,ps=new Float64Array(Math.max(w,h)+1);
  for(let y=0;y<h;y++){const o=y*w;ps[0]=0;for(let x=0;x<w;x++)ps[x+1]=ps[x]+A[o+x];
    for(let x=0;x<w;x++){const a=x-r,b=x+r;let s=ps[Math.min(w,b+1)]-ps[Math.max(0,a)];if(a<0)s+=(-a)*A[o];if(b>=w)s+=(b-w+1)*A[o+w-1];T[o+x]=s/n}}
  for(let x=0;x<w;x++){ps[0]=0;for(let y=0;y<h;y++)ps[y+1]=ps[y]+T[y*w+x];
    for(let y=0;y<h;y++){const a=y-r,b=y+r;let s=ps[Math.min(h,b+1)]-ps[Math.max(0,a)];if(a<0)s+=(-a)*T[x];if(b>=h)s+=(b-h+1)*T[(h-1)*w+x];O[y*w+x]=s/n}}
  return O}
/* st: {col:虚脱率 0〜1, fluid:mL, tube:true/false} */
function project(st){
  const p=prep,{W,H,n,lx,lr,lv,fo,ao,m,sp}=p;
  const P=new Float32Array(p.base);
  const nf=Math.min(Math.round((st.fluid||0)*1000/(sp*sp*sp)),Math.floor(n*.8));
  const kind=new Uint8Array(n);for(let k=0;k<nf;k++)kind[fo[k]]=2;
  const col=Math.max(0,Math.min(.92,st.col||0)),need=Math.round(col*(n-nf)),band=col>.03?Math.round(.02*(n-nf)):0;
  let a=0,b=0;
  for(let k=0;k<n&&(a<need||b<band);k++){const i=ao[k];if(kind[i])continue;if(a<need){kind[i]=1;a++}else{kind[i]=3;b++}}
  const dense=1+2.5*col;
  for(let i=0;i<n;i++){const t=kind[i];const v=t===1?0:t===2?1.05:t===3?.75:(lv[i]===80?m[80]:m[10]*dense);P[lr[i]*W+lx[i]]+=v}
  for(let i=0;i<P.length;i++)P[i]*=sp;
  return P;
}
/* 胸腔ドレーン（24 Fr ＝ 外径 8 mm・内径 6 mm）を投影像そのものに足す。
   単位は投影値（水換算 mm）。壁（シリコン・PVC 約1.2）の弦長、X線不透過ライン（硫酸バリウム入り）、側孔の欠けを計算する。
   左第5肋間・中腋窩線から刺入し、胸壁の内側を上がって先端は鎖骨の下の肺尖（胸腔内）。体外部分は外側下方へ */
function addTube(A,W,H,sp){
  const K=[[1.04,.735],[.955,.65],[.875,.58],[.815,.54],[.77,.475],[.728,.39],[.695,.33],[.668,.288]];
  const pts=[];for(let i=0;i<K.length-1;i++){const p0=K[Math.max(0,i-1)],p1=K[i],p2=K[i+1],p3=K[Math.min(K.length-1,i+2)];
    for(let j=0;j<16;j++){const t=j/16,t2=t*t,t3=t2*t;const q=[0,1].map(k=>.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3));pts.push([q[0]*W,q[1]*H])}}
  pts.push([K[K.length-1][0]*W,K[K.length-1][1]*H]);
  const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])*sp); // mm
  const tot=L[L.length-1],entry=L[48];
  const R=4,r=3,MU=4,ST=34;                 // 外径・内径の半径(mm)、壁の減弱、不透過ラインの減弱（水換算）
  const holes=[[tot-7,tot-4],[tot-19,tot-16],[tot-31,tot-28],[tot-43,tot-40]],sent=[entry+11,entry+15];
  const inG=(l,G)=>G.some(([a,b])=>l>=a&&l<=b);
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;pts.forEach(([x,y])=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)});
  const pad=Math.ceil(R/sp)+2;x0=Math.max(0,Math.floor(x0-pad));x1=Math.min(W-1,Math.ceil(x1+pad));y0=Math.max(0,Math.floor(y0-pad));y1=Math.min(H-1,Math.ceil(y1+pad));
  const SS=3; // 1画素を 3×3 で積分（ぼかしではなく、細い線の部分体積）
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    let acc=0;
    for(let sy=0;sy<SS;sy++)for(let sx=0;sx<SS;sx++){
      const px=x+(sx+.5)/SS,py=y+(sy+.5)/SS;let best=1e9,bl=0,bs=0;
      for(let i=1;i<pts.length;i++){const ax=pts[i-1][0],ay=pts[i-1][1],dx=pts[i][0]-ax,dy=pts[i][1]-ay,ll=dx*dx+dy*dy||1;
        let t=((px-ax)*dx+(py-ay)*dy)/ll;t=t<0?0:t>1?1:t;const qx=ax+t*dx-px,qy=ay+t*dy-py,d=qx*qx+qy*qy;
        if(d<best){best=d;bl=L[i-1]+(L[i]-L[i-1])*t;bs=(dx*(py-ay)-dy*(px-ax))>0?1:-1}}
      const dmm=Math.sqrt(best)*sp;if(dmm>R)continue;
      if(bl>tot+.5)continue;
      // 壁の弦長：外円の弦 − 内腔の弦
      let wall=2*Math.sqrt(R*R-dmm*dmm)-(dmm<r?2*Math.sqrt(r*r-dmm*dmm):0);
      if(inG(bl,holes)&&bs>0)wall*=.45;          // 側孔：片側の壁が抜けている
      let v=MU*wall;
      // X線不透過ライン：管の片側（内腔の縁、幅 1.2 mm）。センチネルアイで途切れる
      const so=bs*dmm;if(so<-2.6&&so>-3.8&&!inG(bl,[sent]))v+=ST;
      acc+=v;
    }
    A[y*W+x]+=acc/(SS*SS);
  }
}
async function render(cv,st){
  await load();const p=prep,{W,H}=p;
  const A=project(st);if(st.tube)addTube(A,W,H,p.sp);const B=boxBlur(A,W,H,10);
  const im=document.createElement('canvas');im.width=W;im.height=H;const ic=im.getContext('2d'),id=ic.createImageData(W,H),d=id.data;
  const rng=p.hi-p.lo;
  for(let i=0;i<W*H;i++){const t=A[i]+.6*(A[i]-B[i]);let g=(t-p.lo)/rng;g=g<0?0:Math.pow(g,1.1)*255;g=g>255?255:g;d[i*4]=d[i*4+1]=d[i*4+2]=g;d[i*4+3]=255}
  ic.putImageData(id,0,0);
  const r=cv.getBoundingClientRect(),dpr=window.devicePixelRatio||1;cv.width=Math.max(1,r.width*dpr);cv.height=Math.max(1,r.height*dpr);
  const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#000';c.fillRect(0,0,r.width,r.height);
  const s=Math.min(r.width/W,r.height/H),ox=(r.width-W*s)/2,oy=(r.height-H*s)/2;
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';c.drawImage(im,ox,oy,W*s,H*s);
  c.fillStyle='rgba(255,255,255,.75)';c.font='12px "Share Tech Mono",monospace';c.fillText('R',8,18);c.fillText('L',r.width-16,18);
  c.fillText('AP 臥位（ポータブル）',8,r.height-8);
}
D.xray={load,render};
})();
