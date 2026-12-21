'use strict';
const A=require('node:assert/strict'),{period}=require('../src/index.cjs'),H=require('../src/harness.cjs');
const token=i=>require('node:crypto').createHash('sha256').update('var'+i).digest('hex').slice(0,14);
const select=(操作,參數='')=>({操作,參數});
function read(p){return JSON.parse(p.split('\n')[0])}
async function trial(i){
 const [scope,owner,site,op,a,b,ask,remark,from,echo,next,goal]=Array.from({length:12},(_,n)=>token(12*i+n));
 const first={owner,site,actions:{[op]:a}},sent=[];
 let count=0,back=null,closed;
 const args={first,scope,limit:2,preflight:cmd=>cmd.arg===b,dispatch:(c,id)=>{
  sent.push([id,c]);A.equal(c.arg,b);
  return {from,text:echo,stop:sent.length===2,...(sent.length===1?{owner:goal,actions:{[next]:b}}:{})};
 }};
 const r=await period({...args,consult:({question,materials})=>{
   A.equal(question,ask);A.deepEqual(materials.map(x=>x.text),[site]);count++;
   return i%2?{text:remark,from,stop:true,owner:'X'}:null;
 },call:async(k,p,s,t)=>{
   const f=read(p);
   A(!p.includes(remark));A(!p.includes(ask));
   if(!sent.length){
     closed=t;
     A.deepEqual(s.操作,[op]);
     A.equal(t.lookBack('missing'),null);
     await A.rejects(t.request(ask,['future']),/basis/);
     t.draft(select(op,a));
     for(let n=0;n<i%4;n++)A.deepEqual(await t.request(ask,[f.materials[1].id]),i%2?{text:remark,from}:null);
     return select(op,b);
   }
   A.deepEqual(s.操作,[next]);
   A(f.context.purpose.some(id=>f.materials.find(x=>x.id===id).text===goal));
   A.throws(()=>closed.draft(select(op,b)),/closed/);
   back=t.lookBack(sent[0][0]);A.equal(back.reply.text,echo);A.equal(back.history.selected.參數,b);
   A.equal(back.history.events.find(x=>x.kind==='unsent').value.參數,a);
   back.history.selected.參數='tamper'; // caller cannot mutate stored history
   return select(next,b);
 }});
 A(r.done);A.equal(sent.length,2);A.equal(count,i%4);
 const prior=JSON.parse(JSON.stringify(r.snapshot)),id=sent[0][0];
 A.equal(prior.state.trail[0].selected.參數,b);
 A.equal(prior.state.trail[1].events.filter(x=>x.kind==='interpretation').length,0);
 A(!JSON.stringify(prior.state.log).includes(remark));
 const later={...args,prior,limit:1,dispatch:()=>({from,text:echo,stop:true})};
 let turn=0;
 const out=await period({...later,call:(k,p,s,t)=>{
    A(!t.request);
    if(!turn++){
      A.equal(t.lookBack(id),null);
      return select('調原件',id);
    }
    A.equal(t.lookBack(id).reply.text,echo);
    return select(op,b);
 }});
 A.equal(out.reads.agent,1);A.equal(turn,2);
 await period({...later,memory:'none',call:(k,p,s,t)=>{
  A(!p.includes(remark)&&!p.includes(echo));A.equal(t.lookBack(id),null);return select(op,b);
 }});
 await A.rejects(period({...later,scope:'foreign',call:()=>select(op,b)}),/scope mismatch/);
 prior.state.trail[0].selected.參數=a;
 await A.rejects(period({...later,call:()=>select(op,b)}),/changed/);
}
async function guards(){
 const base={first:{owner:'o',site:'s',actions:{m:'a'}},scope:'z',limit:1,
  call:()=>select('m'),preflight:()=>true,dispatch:()=>({from:'sim',text:'test',stop:true})};
 let n=0;
 for(const mod of [{preflight:()=>false},{call:()=>select('bad')},{preflight:async()=>true}]){
  await A.rejects(period({...base,...mod,dispatch:()=>n++}),e=>!e.audit.pending&&!e.audit.snapshot.state.closed);
 }
 A.equal(n,0);
 let bad;
 try{await period({...base,dispatch:()=>{throw Error('disconnected')}})}catch(e){bad=e.audit}
 A.equal(bad.pending.status,'dispatch-unconfirmed');
 await A.rejects(period({...base,prior:bad.snapshot}),/reconciliation/);
 let tick=0;
 await period({...base,limit:2,consult:()=>{throw Error('must not run')},
   call:(k,p,s,t)=>{
     const current=read(p);A.equal(!!t.request,tick===0);
     if(tick===1){
       const incoming=current.materials.find(r=>r.kind==='期間到件');
       A.deepEqual(incoming.parents,[]);A.equal(incoming.text,'private');
     }
     return select('m');
   },dispatch:()=>({from:'sim',text:'receipt',stop:++tick===2,observations:[{from:'p',text:'private'}]})});
 A.equal(tick,2);
 const leaf={id:'S',from:'professor',at:'now',kind:'item'};
 A.equal(H.humanFacingText('S',[leaf]).sentText,'professor · now · item');
 A.equal(H.humanFacingText('S',[leaf],{professor:'alt'}).sentText,'alt · now · item');
 const inputs=[];
 for(const bare of [true,false]){
   await period({...base,bare,call:(k,p,s,t)=>{
     const frame=read(p);A.equal(!!frame.guidance,!bare);
     A.equal(!!t.draft,!bare);inputs.push([frame.materials,frame.可用操作,s]);return select('m');
   }});
 }
 A.deepEqual(...inputs);
}
(async()=>{
 await guards();for(let i=0;i<32;i++)await trial(i);
 console.log('PASS | 32 renamed scenarios, between steps and periods, 0-3 requested readings, withdrawal, isolation, receipt and control checks. Scripted only.');
})().catch(e=>{console.error(e);process.exitCode=1});
