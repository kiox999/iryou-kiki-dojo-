/* 医療機器道場 — 自動テスト（#selftest）
   すべてのシナリオと段位を「何も操作しない」で早送りし、次を確かめる。
   1. エラーが出ずに最後まで動く
   2. 放置すると合格点（60点）に届かない（＝採点が甘すぎない）
   人工呼吸器・除細動器を組み込む段（iframe）は、読み込みと数秒の動作だけ確かめる。
   作り直しのたびにここを開いて、全部が「OK」なら公開してよい。 */
(()=>{
'use strict';
const D=window.Dojo;const {esc,el,$}=D;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function list(){
  const L=[];
  [['pump','ポンプ',D.pump],['oxygen','酸素',D.oxygen],['nppv','NPPV',D.nppv],['drain','ドレーン',D.drain],['aline','Aライン',D.aline],['suction','吸引',D.suction]].forEach(([m,n,M])=>(M&&M.SCN||[]).forEach(sc=>L.push({grp:n,sc})));
  (D.danList||[]).forEach(d=>{const sc=D.danScOf(d);if(sc)L.push({grp:'段位',sc,rank:d.rank})});
  return L;
}
async function closeModals(){for(let i=0;i<6;i++){const b=document.querySelector('.ov .btn.pri')||document.querySelector('.ov .btn');if(!b)return;b.click();await wait(30)}}
async function runOne(box,item){
  const sc=item.sc,errs=[];const onErr=e=>errs.push(String(e.message||e.reason||e));
  window.addEventListener('error',onErr);window.addEventListener('unhandledrejection',onErr);
  const st=D.store;const bestK='best:'+sc.id,danK='dan:'+sc.id,bestV=st.get(bestK,null),danV=st.get(danK,null),rqV=st.get('reviewq',[]),lastV=st.get('last:'+sc.id,null);
  box.innerHTML='';let r,ctx=null,score=null,res='',frames=!!sc.noMonitor||/dan(5|6|7|9|10)$/.test(sc.id);
  // 採点結果のダイアログから点数を読む
  const mo=new MutationObserver(()=>{const s=document.querySelector('.ov .score');if(s&&score==null){score=parseInt(s.textContent,10);res=(document.querySelector('.ov .dlg-b p:not(.note):not(.score)')||{}).textContent||''}});
  mo.observe(document.body,{childList:true,subtree:true});
  try{
    r=D.runScenario(box,sc,{onExit(){},onRetry(){}});
    await wait(20);await closeModals();ctx=window.__ctx;
    const pb=box.querySelector('.b-pause');if(pb&&pb.textContent.includes('開始'))pb.click();
    if(frames){window.__rtx=40;ctx.sim.speed=Math.max(...(sc.speeds||[1]));await wait(4000);window.__rtx=1}
    else{
      const sim=ctx.sim,h=.2,cap=Math.max(sc.timeout||0,1800),spd=sc.speed||1;sim.paused=true;
      for(let i=0;!ctx.done&&sim.t<cap&&i<40000;i++){
        sim.t+=h;for(const f of sim.subs)f(h,sim.t);ctx.rt+=h/spd;
        if(sc.limit&&ctx.rt>=sc.limit)ctx.finish(true,'時間切れ');
        if(i%25===0){for(const f of sim.renders)f(sim.t,.05)}
        if(i%400===0)await wait(0);
      }
      if(!ctx.done)ctx.finish(true,'テスト終了');
      await wait(700);
    }
  }catch(e){errs.push(String(e&&e.stack||e))}
  await wait(50);if(score==null){const s=document.querySelector('.ov .score');if(s)score=parseInt(s.textContent,10)}
  await closeModals();mo.disconnect();try{r&&r.leave()}catch(e){}
  window.removeEventListener('error',onErr);window.removeEventListener('unhandledrejection',onErr);
  // 記録を元に戻す（テストで最高点や段位を書き換えない）
  st.set(bestK,bestV);st.set(danK,danV);st.set('reviewq',rqV);st.set('last:'+sc.id,lastV);
  const marks=ctx?ctx.marks.size:0,tot=sc.steps?sc.steps.length:0;
  const pass=sc.exam?60:60;let verdict='OK',why='';
  if(errs.length){verdict='NG';why='エラー：'+errs[0].slice(0,160)}
  else if(!frames&&score!=null&&score>=pass){verdict='注意';why=`放置でも ${score} 点（合格点以上）`}
  else if(!frames&&score==null){verdict='注意';why='採点画面が出ない'}
  return{id:sc.id,grp:item.grp,title:sc.title,score,marks,tot,verdict,why,t:ctx?Math.round(ctx.sim.t):0,frames};
}
D.register({id:'selftest',name:'自動テスト',enter(app){
  const n=el(`<section class="band"><div class="mhead"><h1>自動テスト</h1></div>
    <p class="note" style="max-width:60em">すべてのシナリオと段位を、何も操作せずに早送りします。エラーなく最後まで動くこと、放置では合格点に届かないことを確かめます。最高点・段位の記録は書き換えません。数分かかります（音は消えます）。</p>
    <div class="row" style="margin:14px 0"><button class="btn pri b-run" type="button">テストを始める</button><span class="pill st-sum"></span></div>
    <div class="card" style="overflow-x:auto"><table><thead><tr><th>分類</th><th>シナリオ</th><th>結果</th><th style="text-align:end">放置の点</th><th style="text-align:end">達成</th><th>メモ</th></tr></thead><tbody class="st-body"></tbody></table></div>
    <div class="st-box" style="position:fixed;left:-30000px;top:0;width:1200px" aria-hidden="true"></div></section>`);
  app.appendChild(n);let stop=false;
  $('.b-run',n).addEventListener('click',async e=>{
    e.target.disabled=true;const tb=$('.st-body',n),box=$('.st-box',n),L=list(),out=[];
    const snd=D.store.get('sound',true);D.setSound(false);window.__selftestRun=1;tb.innerHTML='';
    for(const it of L){if(stop)break;$('.st-sum',n).textContent=`${out.length+1}/${L.length}　${it.sc.title}`;
      const x=await runOne(box,it);out.push(x);
      tb.insertAdjacentHTML('beforeend',`<tr><td>${esc(x.grp)}</td><td>${esc(x.title)}</td><td><span class="pill ${x.verdict==='OK'?'ok':'warn'}">${x.verdict}</span></td><td style="text-align:end">${x.frames?'—':x.score??'—'}</td><td style="text-align:end">${x.marks}/${x.tot}</td><td class="note">${esc(x.why)}</td></tr>`)}
    D.setSound(snd);window.__selftestRun=0;window.__selftest=out;
    const ng=out.filter(x=>x.verdict!=='OK').length;$('.st-sum',n).textContent=ng?`要確認 ${ng} 件／${out.length} 件`:`すべて OK（${out.length} 件）`;e.target.disabled=false;
  });
  return{leave(){stop=true}};
}});
})();
