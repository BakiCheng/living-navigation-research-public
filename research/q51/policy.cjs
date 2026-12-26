'use strict';
// The caller supplies only the old observations, one visible cue and answers to requested tests.
const keys=[0,1,2,3];
const distinct=pair=>pair[0]!==pair[1];
function create(mode,old){
 const memo=keys.map(i=>keys.map(p=>old ? [distinct(old[i][p])?1:-1,0]:[0,0]));
 const banned=keys.map(()=>new Set());
 let origin,previous,returned=false,t=0;
 return function act(cue,ask){
   t++;
   if(t===1)origin=cue;
   const special=mode==='prompt'&&!returned&&t>1&&cue===origin&&previous!==origin;
   if(special)returned=true;
   previous=cue;
   const row=memo[cue], trials=[];
   for(let turn=1;turn<=2;turn++){
     let rank=keys.filter(p=>!banned[cue].has(p)&&!trials.some(x=>x.p===p));
     const force=special&&turn===1?old[cue].findIndex(distinct):-1;
     rank.sort((a,b)=>Number(b===force)-Number(a===force)||row[b][0]-row[a][0]||
        (row[a][0]===1?row[b][1]-row[a][1]:0)||a-b);
     if(!rank.length)break;
     const p=rank[0],before=row.map(x=>x.slice()),echo=ask(p),ok=distinct(echo);
     if(mode!=='keep')row[p]=[ok?1:-1,t];
     if(mode==='delete'&&!ok)banned[cue].add(p);
     trials.push({rank,p,force,echo,before,after:row[p].slice(),ok});
     if(ok)break;
   }
   return {cue,trials,stop:trials.some(x=>x.ok)?'witness':trials.length===2?'limit':'exhausted'};
 }
}
function chooseTag(table,tag,options,latest){
 const rate=p=>{
   const rows=table.filter(e=>(e.tag==null||e.tag===tag)&&e.p===p);
   return rows.length?rows.filter(e=>distinct(e.echo)).length/rows.length:0;
 };
 const scores=options.map(rate);
 return {scores,first:scores[0]===scores[1]?latest:options[Number(scores[1]>scores[0])]};
}
module.exports={create,chooseTag};