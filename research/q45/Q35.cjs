// Q35 v0.1: only the original reach and backward functions, for local evaluation.
'use strict';
const assert = require('node:assert/strict');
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

function backward(source,target,edges,before) {
  if (source === target) return true;
  return edges.some(([t,u,v]) => v === target && t < before && backward(source,u,edges,t));
}

module.exports={reach,backward};
