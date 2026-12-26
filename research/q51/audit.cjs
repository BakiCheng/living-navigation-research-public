'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
process.chdir(__dirname);
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const rows=f=>fs.readFileSync(f,'utf8').trim().split('\n').map(JSON.parse);
for(const [f,v] of Object.entries(load('lock.json')))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),v);
let checked=0,opportunities=0,queries=0;const audit={};
for(const f of ['dev','test','long']){
 const totals=load(f+'.json'),a=rows(f+'.jsonl'),keys=new Set(),traces={};
 for(const r of a){
  const {i,j,rho,route,mode,steps}=r;assert.equal(new Set(rho).size,4);assert.notEqual(i,j);
  assert(f==='long'||(i===3)===(f==='test'));const key=[i,j,rho,route,mode].join('/');assert(!keys.has(key));keys.add(key);
  const marks={stable:'PPPPPP',restore:'PQQQPP',mislead:'PQQQQQ',cueFalse:'PQQQQQ',cueBack:'PQQQPP'};
  const ids=f==='long'?[0,1,1,2,3,4,5]:[0,1,2,3,4,5];assert.equal(steps.length,ids.length);
  let n=0,fee=0,lastMiss=-1;
  for(const [ix,s] of steps.entries()){
    const d=ids[ix],expected=rho[marks[route][d]==='P'?i:j];
    assert.equal(s.cue,d===3&&route.startsWith('cue')?j:i);assert.equal(s.truth,expected);
    const asked=s.trials.map(t=>t.p);assert.equal(new Set(asked).size,asked.length);assert(asked.length<=2);
    const good=asked.includes(expected);assert.equal(s.hit,+good);assert.equal(s.stop==='witness',good);
    assert(!good||asked.at(-1)===expected);
    for(const tr of s.trials){assert.equal(tr.echo[0]^tr.echo[1],+(tr.p===expected));assert.equal(tr.rank[0],tr.p);}
    let eligible=false;
    if(s.cue===i&&lastMiss>=0)eligible=steps.slice(lastMiss+1,ix).some(z=>z.cue===i&&!z.trials.some(x=>x.p===rho[i]));
    assert.equal(s.can,eligible);assert.equal(s.reopened,eligible&&asked.includes(rho[i]));
    if(s.cue===i&&asked.includes(rho[i]))lastMiss=expected===rho[i]?-1:ix;
    fee+=asked.length*2;n+=+good;assert.equal(s.cost,fee);assert.equal(s.hits,n);opportunities++;
  }
  assert.equal(fee,r.cost);assert.equal(n,r.hits);assert.equal(r.total,fee+(mode==='cold'?0:32));
  checked++;queries+=fee;
  (traces[route+' '+mode]??=[]).push(r);
 }
 for(const [r,g] of Object.entries(totals.report))for(const [m,o] of Object.entries(g)){
  const b=traces[r+' '+m];assert.equal(b.length,f==='long'?288:f==='test'?72:216);
  const t=b.flatMap(x=>x.steps);assert.equal(t.filter(x=>x.hit).length,o.hits);assert.equal(t.reduce((n,x)=>n+2*x.trials.length,0),o.cost);
  assert.deepEqual(o.curve,o.curve.map((_,k)=>t.filter(x=>x.hit&&x.cost<=k).length));
  assert.equal(o.unresolved,t.filter(x=>!x.hit).length);
 }
 audit[f]={n:a.length,bounds:totals.bounds.every(x=>2*x.hits<=x.n)};
 if(f==='test'){
   for(const key of ['restore adapt','cueBack adapt','mislead adapt']){
   const b=traces[key];console.log(key,'first reopen / second reopen',b.filter(x=>x.steps[4].reopened&&x.steps[4].first===x.P).length,b.filter(x=>x.steps[4].reopened&&x.steps[4].second===x.P).length,'firstChange fee',Object.fromEntries([...new Set(b.map(x=>x.firstChange))].map(v=>[v,b.filter(x=>x.firstChange===v).length])));
   }
 }
}
const tag=load('tag.json').data;assert.equal(tag.length,480);
for(const a of tag){
 const b=tag.find(b=>b.P===a.P&&b.Q===a.Q&&b.tag===a.tag&&b.truth===a.truth&&b.mode===a.mode&&b.mapping!==a.mapping);
 assert(b);assert.equal(a.first!==b.first,['swap','match'].includes(a.mode));assert.equal(a.calls.at(-1).p,a.truth);
}
const diag=rows('extra.jsonl');assert.equal(diag.length,1440);
for(const a of diag.filter(a=>a.route==='mislead')){
 const g=a.steps;assert.notEqual(g.original[5].hit,g.reverse[5].hit);
 assert(g.oldest.slice(2).every(s=>s.hit));assert(g.blankOldMiss.slice(2).every(s=>s.hit));
}
console.log({checked,opportunities,queries,audit,tag:tag.length,diagnostics:diag.length});
