'use strict';
// Additional exploratory checks after the Q35 prewritten tests.
// Minimal time summaries per directed pair versus a streaming reachable set.
const assert = require('node:assert/strict');
const {reach,backward} = require('./temporal.cjs');
function summarize(edges) {
  const groups = new Map();
  for (const [t,u,v] of edges) {
    const key = JSON.stringify([u,v]);
    if (!groups.has(key)) groups.set(key,{u,v,count:0,first:t,last:t});
    const r=groups.get(key);
    r.first=Math.min(r.first,t);
    r.last=Math.max(r.last,t);
    r.count++;
  }
  return [...groups.values()];
}
function endpoints(edges) {
  return summarize(edges).flatMap(({u,v,first,last})=>[[first,u,v],[last,u,v]]);
}
function online(source,edges,T) {
  // Only the possibly informed set goes to the next tick.
  let state=new Set([source]);
  for (let t=1;t<=T;t++) {
    const next=new Set(state);
    for (const [when,u,v] of edges) if (when===t && state.has(u)) next.add(v);
    state=next;
  }
  return state;
}
function run() {
  const slots=[];
  for(let t=1;t<=3;t++) for(let u=0;u<3;u++) for(let v=0;v<3;v++) if(u!==v) slots.push([t,u,v]);
  let endpointMiss=0,onlineMiss=0,checks=0;
  for(let i=0;i<2**slots.length;i++) {
    const edges=slots.filter((_,j)=>i&(1<<j));
    const truth=backward(0,2,edges,4);
    if (reach(0,endpoints(edges),3).first.has(2)!==truth) endpointMiss++;
    if (online(0,edges,3).has(2)!==truth) onlineMiss++;
    checks++;
  }
  assert.equal(endpointMiss,0);
  assert.equal(onlineMiss,0);
  // At least three hops are needed to require an interior time on an edge.
  const variants=[4,2].map(middle=>{
    const edges=[[3,'A','B'],[1,'B','C'],[middle,'B','C'],[6,'B','C'],[5,'C','D']];
    const truth=backward('A','D',edges,7);
    const sets=Array.from({length:7},(_,t)=>[...online('A',edges,t)]);
    assert.equal(sets[6].includes('D'),truth);
    return {edges,summary:summarize(edges),truth,sets};
  });
  assert.deepEqual(variants[0].summary,variants[1].summary);
  assert.deepEqual(variants.map(v=>v.truth),[true,false]);
  return {checks,endpointMiss,onlineMiss,variants};
}
if (require.main===module) console.log(JSON.stringify(run(),null,2));

module.exports = {run};
