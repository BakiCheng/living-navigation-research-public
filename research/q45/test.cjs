'use strict';
const assert = require('node:assert/strict');
const {reach, backward} = require('./Q35.cjs');
const alphabet = [...'abcdx'];
const moves = {a:[[0,1]], b:[[1,2]], c:[[2,3]], d:[[3,4]], x:[[0,1],[1,2]]};
function events(word) {
  return [...word].flatMap((s,i) => moves[s].map(([u,v]) => [i+1,u,v]));
}
function* words(n, prefix='') {
  if (!n) { yield prefix; return; }
  for (const a of alphabet) yield* words(n-1,prefix+a);
}
// The learner receives event names and a resettable yes/no experiment only.
// No graph, target index, route, intermediate delivery record or test labels.
function fit(letters, pool, query, initial=[''], maxDepth=Infinity) {
  const probes=initial.slice(), changes=[], cache=new Map();
  function ask(word) {
    if (!cache.has(word)) cache.set(word,Number(query(word)));
    return cache.get(word);
  }
  const signature = h => probes.map(p=>ask(h+p)).join('');
  for (;;) {
    const transitions=new Map(), witnesses=new Map();
    for (const h of pool) {
      const before=signature(h);
      if (!transitions.has(before)) transitions.set(before,{});
      const row=transitions.get(before);
      for (const a of letters) {
        const next=signature(h+a);
        if (!row[a]) row[a]={h,next};
        const prev=row[a];
        if (prev.next!==next) {
          for (let i=0;i<probes.length;i++) if (prev.next[i]!==next[i]) {
            const p=a+probes[i];
            if (!witnesses.has(p)) witnesses.set(p,{histories:[prev.h,h],before,probe:p,results:[prev.next[i],next[i]]});
          }
        }
      }
    }
    const best=[...witnesses.keys()].sort((a,b)=>a.length-b.length || (a<b?-1:1))[0];
    if (best && best.length<=maxDepth) {
      assert(!probes.includes(best));
      changes.push(witnesses.get(best)); probes.push(best); continue;
    }
    const start=signature('');
    const rows=Object.fromEntries([...transitions].map(([k,row])=>[k,Object.fromEntries(
      letters.map(a=>[a,row[a].next]))]));
    const missing=[...transitions.values()].some(row=>letters.some(a=>!transitions.has(row[a].next)));
    const ready=!best && !missing;
    return {probes,changes,ready,unresolved:best?witnesses.get(best):null,states:transitions.size,
      queries:cache.size,longest:Math.max(...[...cache.keys()].map(w=>w.length)),
      machine:ready?{start,rows}:null};
  }
}
function train(target, depth=4, initial=[''], limit=Infinity) {
  const pool=Array.from({length:depth+1},(_,n)=>[...words(n)]).flat();
  return fit(alphabet,pool,w=>backward(0,target,events(w),w.length+1),initial,limit);
}
function state(model,w) {
  let k=model.machine.start;
  for (const a of w) k=model.machine.rows[k][a];
  return k;
}
function predict(model,w) {return Number(state(model,w)[0]);}
const C=train(2),D=train(3,4,C.probes),E=train(4,4,D.probes);
const Dcold=train(3),Ecold=train(4);
const oneStep=train(3,4,[''],1), tooShort=train(4,2);
const models={C,D,E,Dcold,Ecold,oneStep,tooShort};
const N=9;
for (const m of Object.values(models)) assert(m.longest<N);
// No fitting or probes after this point. The forward oracle is independent
// of the backward computation used for experimental feedback.
const tasks=[[2,C],[3,D,C,Dcold],[4,E,D,Ecold]];
const metrics=tasks.map(([target])=>({target,total:0,positive:0,errors:0,coldErrors:0,oldErrors:0,oldBins:{}}));
let shortErrors=0, checks=0;
for(const w of words(N)){
  const truth=reach(0,events(w),N).first;
  checks++;
  for (const [i,[target,current,old,cold]] of tasks.entries()){
    const y=Number(truth.has(target)), r=metrics[i];
    r.total++; r.positive+=y; r.errors+=Number(predict(current,w)!==y);
    if(old){
      const k=state(old,w);
      (r.oldBins[k]??=[0,0])[y]++;
      r.oldErrors+=Number(Number(k[0])!==y);
      r.coldErrors+=Number(predict(cold,w)!==y);
    }
  }
  shortErrors+=Number(predict(tooShort,w)!==Number(truth.has(4)));
}
for (const r of metrics) {
  r.lowerBoundOldState=Object.values(r.oldBins).reduce((n,[a,b])=>n+Math.min(a,b),0);
  if(r.target===2) for(const k of ['oldErrors','oldBins','coldErrors','lowerBoundOldState']) delete r[k];
}
assert.equal(checks,5**N);
assert(!oneStep.ready && tooShort.ready && shortErrors>0);
assert(metrics.every(r=>r.errors===0 && r.positive>0 && r.total>r.positive));
assert(metrics.slice(1).every(r=>r.lowerBoundOldState>0 && r.coldErrors===0));
// Check all reachable product states against direct latent-world evolution.
// This proves agreement for any finite word over this fixed alphabet only.
function verify(target,model) {
  const queue=[[1,model.machine.start]], seen=new Set();
  for(const [mask,k] of queue) {
    const key=mask+':'+k;
    if(seen.has(key))continue;
    seen.add(key);
    assert.equal(Number(k[0]),(mask>>target)&1);
    for(const s of alphabet) {
      let after=mask;
      for(const [u,v] of moves[s]) if(mask&(1<<u))after|=1<<v;
      queue.push([after,model.machine.rows[k][s]]);
    }
  }
  return seen.size;
}
const productStates=tasks.map(([target,m])=>verify(target,m));
console.log(JSON.stringify({moves,N,metrics,shortErrors,productStates,models},null,2));
