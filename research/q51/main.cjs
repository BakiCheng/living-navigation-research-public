'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {create,chooseTag}=require('./policy.cjs');
const path=require('node:path');process.chdir(__dirname);
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const lock=()=>Object.fromEntries(['plan.md','choices.md','policy.cjs','main.cjs'].map(f=>[f,hash(f)]));
const save=(file,x)=>fs.writeFileSync(file,JSON.stringify(x,null,2)+'\n',{flag:'wx'});
const phase=process.argv[2];
const K=[0,1,2,3],perm=a=>a.length?a.flatMap(x=>perm(a.filter(y=>y!==x)).map(b=>[x,...b])):[[]];
const modes=['cold','keep','adapt','shift1','shift2','shift3','delete','prompt'];
const routes=['stable','mislead','restore','cueBack','cueFalse'];
function pair(t,p,effective,flip){
 const r=(t+p+flip)%2;return [r,r^Number(effective===p)];
}
function episode(rho,i,j,route,mode,extended,flip){
 const P=rho[i],Q=rho[j],marked=route.startsWith('cue'),back=route==='restore'||route==='cueBack';
 const days=[1,2,3,4,5,6];if(extended)days.splice(2,0,2);
 const shift=mode.startsWith('shift')?Number(mode.at(-1)):0;
 const old=mode==='cold'?null:K.map(c=>K.map(p=>pair((c+shift)%4,p,rho[(c+shift)%4],flip)));
 const agent=create(mode,old),oldCost=old?32:0;
 let cost=0,hits=0,failed=false,eligible=false,ever=false,firstDrop=0,firstChange=null;
 const steps=days.map((day,index)=>{
   const cue=marked&&day===4?j:i,truth=day===1||route==='stable'||(back&&day>=5)?P:Q;
   const seen=new Set(),costBefore=cost;
   const played=agent(cue,p=>{
     assert(K.includes(p)&&!seen.has(p)&&seen.size<2);seen.add(p);cost+=2;
     return pair(4+index,p,truth,flip);
   });
   const {trials,stop}=played,hit=Number(stop==='witness'),first=trials[0]?.p??null,second=trials[1]?.p??null;
   assert.equal(hit,Number(seen.has(truth)));assert.equal(cost-costBefore,2*trials.length);
   assert(!trials[0]?.ok||trials.length===1);
   hits+=hit;
   const same=cue===i,can=same&&eligible,reopened=can&&seen.has(P),priorFail=same&&failed;
   if(same){
     if(failed&&first!=null&&first!==P&&firstChange===null) firstChange=costBefore;
     if(!seen.has(P)&&failed){eligible=true;if(!firstDrop)firstDrop=index+1;}
     if(seen.has(P)){eligible=false;failed=truth!==P;if(failed)ever=true;}
   }
   return {...played,t:index+1,day,truth,hit,first,second,priorFail,can,reopened,cost,hits};
 });
 assert(cost<=days.length*4);
 return {rho,i,j,route,mode,P,Q,steps,cost,hits,oldCost,total:cost+oldCost,walk:4*cost,walkTotal:4*(cost+oldCost),ever,firstDrop,firstChange};
}
function counts(a,fn){return a.reduce((z,x)=>z+Number(fn(x)),0)}
const sum=(a,key)=>counts(a,x=>x[key]);
function aggregate(rows){
 const n=rows[0].steps.length,times=Array.from({length:n},(_,i)=>i);
 const ticks=times.map(k=>{
   const t=rows.map(x=>({...x.steps[k],P:x.P,i:x.i}));
   const same=t.filter(s=>s.cue===s.i),ok=s=>s.first===s.truth;
   return {t:k+1,day:t[0].day,n:t.length,firstHit:counts(t,ok),hit:sum(t,'hit'),unresolved:t.length-sum(t,'hit'),
      falseWitness:counts(t,s=>s.hit&&s.trials.every(a=>a.p!==s.truth)),fee:counts(t,s=>s.trials.length*2),
      same:same.length,firstP:counts(same,s=>s.first===s.P),secondP:counts(same,s=>s.second===s.P),
      otherCueP:counts(t,s=>s.cue!==s.i&&s.trials.some(a=>a.p===s.P)),
      priorFail:counts(same,s=>s.priorFail),retryFirst:counts(same,s=>s.priorFail&&s.first===s.P),
      afterFailChange:counts(same,s=>s.priorFail&&s.first!=null&&s.first!==s.P),
      changedHit:counts(same,s=>s.priorFail&&s.first!=null&&s.first!==s.P&&s.hit),
      eligible:counts(t,s=>s.can),reopen:counts(t,s=>s.reopened),goodOpen:counts(t,s=>s.reopened&&s.truth===s.P),
      badOpen:counts(t,s=>s.reopened&&s.truth!==s.P),missOpen:counts(t,s=>s.can&&!s.reopened&&s.truth===s.P),
      recoveryAfterMiss:k?counts(rows,x=>!x.steps[k-1].hit&&x.steps[k].hit):0};
 });
 const curve=Array.from({length:4*n+1},(_,b)=>counts(rows,r=>counts(r.steps,x=>x.cost<=b&&x.hit)));
 const equalHits=times.map(k=>{const costs=rows.map(r=>r.steps.find(x=>x.hits===k+1)?.cost).filter(Boolean);
 return {hits:k+1,n:costs.length,cost:counts(costs,x=>x)}});
 return {n:rows.length,chances:rows.length*n,hits:sum(rows,'hits'),unresolved:rows.length*n-sum(rows,'hits'),
   firstHits:sum(ticks,'firstHit'),cost:sum(rows,'cost'),oldCost:sum(rows,'oldCost'),total:sum(rows,'total'),
   walk:sum(rows,'walk'),walkTotal:sum(rows,'walkTotal'),drop:counts(rows,r=>r.firstDrop>0),
   neverSkipP:counts(rows,r=>r.steps.filter(s=>s.cue===r.i).every(s=>s.trials.some(a=>a.p===r.P))),
   ticks,curve,equalHits};
}
function paired(a,b){
 const result={n:a.length,changed:0,firstAdv:0,wins:0,loss:0,equal:0,feeWin:0,feeLoss:0,feeDiff:0};
 a.forEach((r,k)=>{
  const s=b[k];assert.deepEqual([r.rho,r.i,r.j,r.route],[s.rho,s.i,s.j,s.route]);
  result.changed+=Number(r.steps[0].first!==s.steps[0].first);
  result.firstAdv+=Number(r.steps[0].first===r.P)-Number(s.steps[0].first===s.P);
  if(r.hits>s.hits) result.wins++;else if(r.hits<s.hits)result.loss++;
  else {result.equal++;result.feeWin+=Number(r.cost<s.cost);result.feeLoss+=Number(r.cost>s.cost);result.feeDiff+=r.cost-s.cost;}
 });return result;
}
function main(label,I,long){
 const out=fs.openSync(label+'.jsonl','wx'),report={},all={},pos=long?5:4;
 for(const route of routes){
   const g={};all[route]=g;
   for(const mode of modes){
     const rows=[];g[mode]=rows;
     for(const rho of perm(K))for(const i of I)for(const j of K)if(i!==j){
       const a=episode(rho,i,j,route,mode,long,0),b=episode(rho,i,j,route,mode,long,1);
       for(const s of b.steps)for(const tr of s.trials)tr.echo=tr.echo.map(x=>1-x);
       assert.deepEqual(a,b);
       fs.writeSync(out,JSON.stringify(a)+'\n');rows.push(a);
     }
   }
   report[route]={};
   for(const mode of modes)report[route][mode]={...aggregate(g[mode]),adaptVsThis:paired(g.adapt,g[mode])};
 }
 fs.closeSync(out);
 const bounds=[];
 for(const [left,right] of [['mislead','restore'],['cueFalse','cueBack']])for(const mode of modes){
   const a=all[left][mode],b=all[right][mode];let hits=0;
   a.forEach((r,k)=>{
     const s=b[k];assert.deepEqual(r.steps.slice(0,pos),s.steps.slice(0,pos));
     const x=r.steps[pos],y=s.steps[pos];assert.equal(x.cue,y.cue);assert.equal(x.first,y.first);
     assert.notEqual(x.truth,y.truth);
     hits+=Number(x.first===x.truth)+Number(y.first===y.truth);
   });assert(hits<=a.length);bounds.push({left,right,mode,hits,n:2*a.length});
 }
 save(label+'.json',{label,report,bounds,flippedChecks:routes.length*modes.length*I.length*24*3});
 console.log(label,'passed',routes.length*modes.length*I.length*24*3);
}
function tagTest(){
 const data=[];
 for(const P of K)for(const Q of K)if(P!==Q)for(const mapping of [0,1])for(const tag of [0,1])for(const reversed of [0,1]){
   const old=[0,1].flatMap(s=>[P,Q].map(p=>({tag:s,p,echo:pair(s,p,[P,Q][s^mapping],0)})));
   const recent=[[P,P],[P,Q],[Q,Q],[Q,Q]].map(([p,q],i)=>({p,echo:pair(i+2,p,q,0)}));
   const truth=[P,Q][tag^mapping^reversed],latest=recent.at(-1).p;
   for(const mode of ['match','clear','count','swap','recent']){
     const table=mode==='clear'||mode==='recent'?[]:old.map(e=>({...e,tag:mode==='count'?null:mode==='swap'?1-e.tag:e.tag}));
     const choice=mode==='recent'?{first:latest}:chooseTag(table,tag,[P,Q],latest);
     const calls=[];
     for(const p of [choice.first,choice.first===P?Q:P]){
       const echo=pair(6,p,truth,0);calls.push({p,echo});if(echo[0]!==echo[1])break;
     }
     assert.equal(calls.at(-1).p,truth);
     data.push({P,Q,mapping,tag,reversed,mode,old,recent,truth,...choice,calls,oldCost:table.length*2,shared:8,cost:2*calls.length});
   }
 }
 const result=[];
 for(const mode of ['match','clear','count','swap','recent'])for(const rev of [0,1]){
   const d=data.filter(r=>r.mode===mode&&r.reversed===rev);
   result.push({mode,rev,n:d.length,firstHit:counts(d,r=>r.first===r.truth),falseOpen:counts(d,r=>r.first===r.P&&r.truth!==r.P),
   missOpen:counts(d,r=>r.first!==r.P&&r.truth===r.P),corrected:counts(d,r=>r.calls.length===2),cost:sum(d,'cost'),total:sum(d,'cost')+sum(d,'oldCost')+sum(d,'shared')});
 }
 save('tag.json',{result,data});console.table(result);
}
if(phase==='dev'){main('dev',[0,1,2],false);save('lock.json',lock())}
else if(phase==='accept'){assert.deepEqual(lock(),JSON.parse(fs.readFileSync('lock.json','utf8')));main('test',[3],false);main('long',K,true);tagTest()}
else throw Error('Run dev then accept in a clean copy, retaining plan.md and choices.md');
