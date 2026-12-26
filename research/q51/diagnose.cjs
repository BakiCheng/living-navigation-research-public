'use strict';
const fs=require('fs'),assert=require('assert/strict'),crypto=require('crypto');process.chdir(__dirname);
const read=name=>fs.readFileSync(name,'utf8').trim();
const rows=['dev','test'].flatMap(f=>read(f+'.jsonl').split('\n').map(JSON.parse).filter(r=>r.mode==='adapt'));
const variants=['original','reverse','blankOldMiss','oldest'];
const summaries={},detailed=fs.openSync('extra.jsonl','wx');
function trial(r,variant){
 const scores=r.rho.map(p=>[0,1,2,3].map(q=>p===q?1:variant==='blankOldMiss'?0:-1));
 const time=r.rho.map(()=>[0,0,0,0]);
 function select(c,used){
   const left=[0,1,2,3].filter(p=>!used.includes(p));
   if(variant==='reverse')left.reverse();
   let m=Math.max(...left.map(p=>scores[c][p])),top=left.filter(p=>scores[c][p]===m);
   if(m===1||m===-1&&variant==='oldest'){
     const y=(m===1?Math.max:Math.min)(...top.map(p=>time[c][p]));
     top=top.filter(p=>time[c][p]===y);
   }
   return top[0];
 }
 return r.steps.map(s=>{
   const a=[],c=s.cue,trials=[];let hit=false;
   while(!hit&&a.length<2){
     const p=select(c,a);
     const lo=(3+s.t+p)%2,hi=p===s.truth?1-lo:lo;
     hit=lo!==hi;trials.push({p,pair:[lo,hi],old:scores[c].slice(),time:time[c].slice()});
     scores[c][p]=hit?1:-1;time[c][p]=s.t;a.push(p);
   }
   if(variant==='original'){assert.deepEqual(a,s.trials.map(x=>x.p));assert.equal(+hit,s.hit);}
   return {trials,hit,c,truth:s.truth};
 });
}
for(const r of rows){
 const route=summaries[r.route]??={};
 const steps={};
 for(const variant of variants){
   const a=route[variant]??={n:0,hit:0,fee:0,byTime:[0,0,0,0,0,0],firstByTime:[0,0,0,0,0,0],gainLast:0,lossLast:0};
   a.n++;steps[variant]=trial(r,variant);
   steps[variant].forEach((s,k)=>{a.hit+=+s.hit;a.fee+=s.trials.length*2;a.byTime[k]+=+s.hit;a.firstByTime[k]+=Number(s.trials[0].p===s.truth)});
   const now=steps[variant][5].hit,old=steps.original[5].hit;
   a.gainLast+=+(now&&!old);a.lossLast+=+(!now&&old);
 }
 fs.writeSync(detailed,JSON.stringify({rho:r.rho,i:r.i,j:r.j,route:r.route,steps})+'\n');
}
fs.closeSync(detailed);
const plan=crypto.createHash('sha256').update(read('followup.md')).digest('hex');
fs.writeFileSync('extra.json',JSON.stringify({plan,summaries},null,2),{flag:'wx'});
for(const [r,g] of Object.entries(summaries))for(const [v,a] of Object.entries(g))console.log(r,v,a.hit,a.fee,a.byTime.join(','),a.gainLast,a.lossLast);
