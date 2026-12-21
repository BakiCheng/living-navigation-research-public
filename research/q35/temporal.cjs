'use strict';
// One item. Each edge is an opportunity, known when it occurs.
// Only the caller's source, target, events and evidence enter the model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function reach(source, edges, asOf, trace = false) {
  const history = [];
  if (source == null) return {first: null, history};
  const first = new Map([[source, 0]]);
  const sorted = edges.filter(e => e[0] <= asOf).sort((a,b) => a[0] - b[0]);
  for (let i = 0; i < sorted.length;) {
    const t = sorted[i][0], arrivals = new Set();
    assert(Number.isSafeInteger(t) && t > 0);
    // Batch all events at t: a new arrival cannot relay until a later tick.
    while (i < sorted.length && sorted[i][0] === t) {
      const [,u,v] = sorted[i++];
      if (first.has(u) && !first.has(v)) arrivals.add(v);
    }
    for (const v of arrivals) first.set(v,t);
    if (trace) history.push({t, added:[...arrivals], reachable:[...first.keys()]});
  }
  return {first,history};
}

function staticPath(source,target,edges,asOf) {
  if (source == null) return null;
  const vertices = new Set([source]);
  let before;
  do {
    before = vertices.size;
    for (const [t,u,v] of edges) if (t <= asOf && vertices.has(u)) vertices.add(v);
  } while (vertices.size > before);
  return vertices.has(target);
}

// Receipts refer to this target and item. Timings assert possession BY t.
// A conflict calls for review of the records and assumptions.
function evaluate(source,target,edges,asOf,closed=false,receipts=[]) {
  const {first,history} = reach(source,edges,asOf,true);
  const earliest = first?.get(target) ?? null;
  const route = first === null ? null : earliest !== null;
  const seen = new Map();
  let conflict = false;
  for (const [visible,by,id] of receipts) {
    if (visible > asOf) continue;
    if (by > visible || by < 0 || (seen.has(id) && seen.get(id) !== by)) conflict = true;
    if (closed && first && (earliest === null || by < earliest)) conflict = true;
    seen.set(id,by);
  }
  const receipt = conflict ? 'conflict' : seen.size ? 'confirmed'
    : (closed && route === false) ? 'excluded' : 'unknown';
  return {static:staticPath(source,target,edges,asOf),route,earliest,receipt,
          evidenceIds:[...seen.keys()],history};
}

// Independent oracle: search backward over unsorted events, enforcing strict time.
function backward(source,target,edges,before) {
  if (source === target) return true;
  return edges.some(([t,u,v]) => v === target && t < before && backward(source,u,edges,t));
}

function exhaust() {
  const pairs = [];
  for (let u=0; u<3; u++) for (let v=0; v<3; v++) if (u!==v) pairs.push([u,v]);
  const masks = Array.from({length:64},(_,m)=>pairs.filter((_,i)=>m & (1<<i)));
  const summary = {histories:0,reachable:0,staticClaims:0,staticFalsePositive:0,
    staticFalseNegative:0,oracleDisagreements:0,distinctUnions:0,ambiguousUnions:0,
    minErrorsUsingOnlyUnion:0,ambiguousMultisets:0,minErrorsUsingOnlyCounts:0};
  const unions = new Map(), multisets = new Map();
  function add(map,key,y) {
    if (!map.has(key)) map.set(key,[0,0]);
    map.get(key)[Number(y)]++;
  }
  for (let i=0;i<64;i++) for (let j=0;j<64;j++) for (let k=0;k<64;k++) {
    const edges = [i,j,k].flatMap((m,h)=>masks[m].map(([u,v])=>[h+1,u,v]));
    const y = backward(0,2,edges,4);
    const temporal = reach(0,edges,3).first.has(2);
    const plain = staticPath(0,2,edges,3);
    summary.histories++;
    if (y) summary.reachable++;
    if (plain) summary.staticClaims++;
    if (plain && !y) summary.staticFalsePositive++;
    if (!plain && y) summary.staticFalseNegative++;
    if (temporal !== y) summary.oracleDisagreements++;
    add(unions,i|j|k,y);
    // Each ordered pair can occur 0..3 times. Two bits per count.
    let counts = 0;
    for (let d=0;d<6;d++) counts = 4*counts + ((i>>d)&1) + ((j>>d)&1) + ((k>>d)&1);
    add(multisets,counts,y);
  }
  summary.distinctUnions = unions.size;
  summary.distinctMultisets = multisets.size;
  for (const [a,b] of unions.values()) if (a && b) {
    summary.ambiguousUnions++;
    summary.minErrorsUsingOnlyUnion += Math.min(a,b);
  }
  for (const [a,b] of multisets.values()) if (a && b) {
    summary.ambiguousMultisets++;
    summary.minErrorsUsingOnlyCounts += Math.min(a,b);
  }
  assert.equal(summary.histories,64**3);
  assert.equal(summary.oracleDisagreements,0);
  assert.equal(summary.staticFalseNegative,0);
  assert(summary.staticFalsePositive>0);
  return summary;
}

function run() {
  const plan = JSON.parse(fs.readFileSync(path.join(__dirname,'cases.json'),'utf8'));
  const results = plan.cases.map(([name,s,t,edges,cutoff,closed,receipts,want])=>{
    const r=evaluate(s,t,edges,cutoff,closed,receipts);
    assert.deepEqual([r.static,r.route,r.receipt],want,name);
    assert.deepEqual(r,evaluate(s,t,edges.filter(x=>x[0]<=cutoff),cutoff,closed,
      receipts.filter(x=>x[0]<=cutoff)),name+' prefix');
    return {name,...r};
  });
  assert.equal(results[12].evidenceIds.length,1);
  // Additional boundary probes independent of the prewritten examples.
  assert.equal(evaluate('a','c',[[1,'a','b'],[2,'b','c']],3,true,[[3,1,'r']]).receipt,'conflict');
  assert.equal(evaluate(null,'c',[],2,false,[[2,1,'r']]).receipt,'confirmed');
  assert.equal(evaluate('a','d',[[1,'a','b'],[2,'b','c'],[3,'c','d']],3).earliest,3);
  assert.equal(evaluate('a','d',[[1,'a','b'],[2,'b','c'],[2,'c','d']],3).route,false);
  return {version:plan.version,matched:results.length,exhaustive:exhaust(),results};
}

module.exports={reach,staticPath,evaluate,backward,run};
if (require.main===module) console.log(JSON.stringify(run(),null,2));
