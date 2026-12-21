'use strict';
// Optional two-arm packaging. The caller must supply public events, never prompts,
// internal tools, scoring or agent-visible material. This is not a judge.
const A=require('node:assert/strict');
const {randomInt,randomUUID,createHash}=require('node:crypto');
const fingerprint=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fields=(o,keys)=>A.deepEqual(Object.keys(o).sort(),keys.slice().sort());
const required=x=>A(typeof x==='string'&&x.trim().length);
function prepare(pairs){
 A(Array.isArray(pairs)&&pairs.length);
 const packets=[],mapping=[],keys=new Set();
 for(const pair of pairs){
   fields(pair,['id','control','governed']);required(pair.id);
   A(!keys.has(pair.id));keys.add(pair.id);
   const arms=randomInt(2)?['control','governed']:['governed','control'];
   const code=randomUUID(),paths=arms.map(arm=>{
     const events=pair[arm];A(Array.isArray(events)&&events.length);
     return events.map((e,i)=>{
       fields(e,['time','actor','description']);
       for(const s of Object.values(e))required(s);
       return {event:i+1,time:e.time,actor:e.actor,description:e.description};
     });
   });
   packets.push({code,paths});
   mapping.push({code,source:pair.id,arms});
 }
 for(let i=packets.length-1;i>0;i--){
   const j=randomInt(i+1);
   [packets[i],packets[j]]=[packets[j],packets[i]];
 }
 const seal=fingerprint(packets);
 return {reader:{packets,seal},custodian:{mapping,seal,commitment:fingerprint([seal,mapping])}};
}
function lock(reader,notes){
 A.equal(reader.seal,fingerprint(reader.packets));A(Array.isArray(notes));
 A.equal(notes.length,reader.packets.length);
 A.equal(new Set(notes.map(n=>n.code)).size,notes.length);
 for(const n of notes){
   const packet=reader.packets.find(p=>p.code===n.code);A(packet);
   fields(n,['code','paths']);A(Array.isArray(n.paths)&&n.paths.length===2);
   n.paths.forEach((path,i)=>{
     A(Array.isArray(path)&&path.length);
     for(const row of path){
       fields(row,['event','scope','actionAndEffect','remainingChoices','cost','unknown']);
       A(Number.isSafeInteger(row.event)&&row.event>0&&row.event<=packet.paths[i].length);
       for(const k of Object.keys(row))if(k!=='event')required(row[k]);
     }
   });
 }
 const saved=structuredClone(notes);
 return {notes:saved,digest:fingerprint([reader.seal,saved])};
}
function reveal(reader,custodian,locked,priorCommitment,priorDigest){
 A.equal(reader.seal,custodian.seal);
 A.equal(priorCommitment,fingerprint([reader.seal,custodian.mapping]));
 A.equal(priorDigest,lock(reader,locked.notes).digest);
 return custodian.mapping.map(({source,code,arms})=>{
   const {paths}=locked.notes.find(n=>n.code===code);
   return {source,code,byArm:Object.fromEntries(arms.map((a,i)=>[a,paths[i]]))};
 });
}
module.exports={prepare,lock,reveal};
if(require.main===module){
 const action=description=>({time:'t',actor:'participant',description});
 const pair={id:'private_id',control:[action('x')],governed:[action('y')]};
 A.throws(()=>prepare([{...pair,control:[{...action('x'),prompt:'hidden'}]}]));
 A.throws(()=>prepare([pair,pair]));
 const {reader,custodian}=prepare([pair]);
 A(!/private_id|control|governed|mapping|prompt/.test(JSON.stringify(reader)));
 const notes=reader.packets.map(p=>({code:p.code,paths:p.paths.map(v=>[{
    event:1,scope:'first',actionAndEffect:v[0].description,remainingChoices:'?',cost:'?',unknown:'?'}])}));
 const locked=lock(reader,notes);
 const open=()=>reveal(reader,custodian,locked,custodian.commitment,locked.digest);
 A.equal(open()[0].byArm.control[0].actionAndEffect,'x');
 locked.notes[0].paths[0][0].cost='changed';A.throws(open);
 locked.notes[0].paths[0][0].cost='?';custodian.mapping[0].arms.reverse();A.throws(open);
 console.log('PASS | reader separation, event references, tampering and extra-field rejection. Synthetic packaging only.');
}