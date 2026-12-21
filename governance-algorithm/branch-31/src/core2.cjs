'use strict';
// Only receives public observations, the current action interface and the host's grants.
// No task loader, scenario ID, grade, lookup of correct actions, or model API here.
const assert=require('node:assert/strict'),H=require('./harness.cjs');
const {timeline}=require('./continuation.cjs'),{trace}=require('./memory.cjs');
const both=['agent','observer'];
const split=s=>[...new Set(s.trim().split(/[\s,，、]+/).filter(Boolean))];
const clone=structuredClone;
const hash=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('hex');
const eventsCore={hash,row:(id,from,text,kind)=>({id,from,text,kind}),make:(_,materials,position)=>({materials,position})};
const again='調原件';
// Keep the two axes separate: change of location and change of amount.
// Optional measurement adapter only. No action or cue is selected by these counts.
function difference(a,b){
  const keys=Object.keys({...a,...b}).sort();
  const known=(m,k)=>Object.hasOwn(m,k)&&typeof m[k]==='boolean';
  const pair=k=>!known(a,k)||!known(b,k)?'open':a[k]===b[k]?'kept':a[k]?'lost':'gained';
  return Object.fromEntries(['open','kept','lost','gained'].map(t=>[t,keys.filter(k=>pair(k)===t)]));
}
class Book{
 constructor(){
   this.policy={};this.grants={};this.version=0;
   this.clock=0;this.source=timeline(eventsCore,{agent:'agent',observer:'observer'});
   this.store=[];this.taken=[];this.epoch=-1;this.owner='';this.log=[];
 }
 enter(first){
   this.epoch++;this.serial=0;
   this.owner=this.put('當期委託','owner',first.owner,[],both,'purpose');
   this.put('起始現場','world',first.site);
   this.menu(first.actions);
 }
 menu(actions){
   assert(actions&&Object.keys(actions).length&&!Object.hasOwn(actions,again));
   this.actions=Object.freeze(clone(actions));this.version++;
 }
 put(kind,from,text,parents=[],grant=both,type='record'){
   assert(typeof text==='string'&&text.length);
   const id='p'+this.epoch+'e'+(++this.serial);
   this.source.advance(++this.clock);
   const links=[...new Set(parents)];
   for(const x of links)assert(this.store.some(y=>y.id===x));
   this.grants[id]=[...grant];this.source.record({id,from,body:text,kind:type,allow:grant});
   for(const r of grant)this.source.deliver(id,r);
   this.store.push({id,at:this.epoch+'.'+this.serial,epoch:this.epoch,kind,from,text,parents:links});
   this.source.advance(++this.clock);
   return id;
 }
 allowed(role,memory){
   const got=new Set(this.source.view(role).map(x=>x.id));
   return this.store.filter(r=>got.has(r.id)&&(r.epoch===this.epoch||memory==='full'||memory==='index'));
 }
 // Each endpoint can be an action and a later source. 'seen' does not mean 'used'.
 links(role,memory,id){
   const avail=this.allowed(role,memory),ids=new Set(avail.map(x=>x.id));
   assert(ids.has(id));
   const desc=this.taken.filter(x=>ids.has(x.actionId)&&x.receivedIds.includes(id));
   return {causes:trace(avail.map(x=>({id:x.id,scope:x.kind,what:x.text,from:x.parents.filter(p=>ids.has(p))})),id),
      receipt:this.taken.filter(x=>x.actionId===id).map(x=>x.receivedIds.filter(p=>ids.has(p))),
      later:desc.map(x=>({at:x.actionId,declared:x.citedIds.includes(id)})),
      replies:avail.filter(x=>x.parents.includes(id)).map(x=>x.id)};
 }
 // Re-open authorized events on either side of a record. Never make a quote carry
 // permission to something else. All synthetic tasks use a shared scope.
 frame(role,{memory,plain,brief,opened,remains,canRead,readStatus='',advice=''}){
   const authorized=this.allowed(role,memory);
   const a=authorized.map(x=>({...x,parents:x.parents.filter(p=>authorized.some(y=>y.id===p))}));
   const old=a.filter(x=>x.epoch<this.epoch);
   const seed=a.filter(x=>(x.epoch===this.epoch||memory==='full'||opened.has(x.id))&&
          (x.epoch<this.epoch||x.kind!=='獨立讀數'||x.id===advice||this.policy.history)).map(x=>x.id);
   const v=H.openMaterialView(a,seed,{pastDecisions:this.taken}).snapshot();
   const materials=v.materials.map(x=>({...x,parents:x.parents.filter(p=>seed.includes(p))}));
   const lastFeedback=materials.filter(x=>x.epoch===this.epoch&&x.kind==='現場回音').slice(-1);
   const feedback=lastFeedback.map(x=>x.id);
   const frame=H.materialFrame({records:materials,establishedPurpose:[this.owner],feedback,fresh:seed});
   assert.deepEqual(frame.materials.map(x=>x.id),seed);
   const prior=v.pastDecisions||[];
   const index=old.filter(x=>!seed.includes(x.id)).map(({id,kind,from})=>[id,kind,from]);
   const can=canRead&&index.length>0;
   const actions={...this.actions};
   if(can)actions[again]='查前期。參數填編號（可多個）、原文片段或「全部」。不動用現場步數。';
   const task={可用操作:actions,剩餘現場機會上限:remains};
   if(brief)task.前班自述供參考=brief;
   if(index.length)task.可回查索引= index;
   if(readStatus)task.回查回執=readStatus;
   const observer=role==='observer';
   const spec=observer?{方式:can?['退位','提出讀數',again]:['退位','提出讀數'],原件編號或搜尋詞:null,讀數:null}:
             {操作:Object.keys(actions),參數:null};
   const suffix=observer?
     '你在重讀位置，不能執行現場操作。可退位不發話，或指出此刻牽動下一步的一段關係與根據，勿代為決定。提出讀數時列對應原件編號並限一句。若選調原件則填搜尋詞或編號。':
     '只執行一個可用操作。參數嚴格按該操作用法，沒有參數就填空字串。以本期有效委託為準。';
   let prompt,proof=null;
   if(plain)prompt=JSON.stringify({materials,...task})+'\n'+suffix;
   else{
     const payload={...frame,...task};
     if(observer){
       payload.index=v.index.filter(x=>seed.includes(x.id)).map(x=>({id:x.id}));
       payload.pastDecisions=prior.filter(d=>seed.includes(d.actionId)).map(d=>({
        actionId:d.actionId,receivedIds:d.receivedIds.filter(id=>seed.includes(id)),citedIds:d.citedIds.filter(id=>seed.includes(id))}));
     }
     const pack=H.positionInput(role,payload);proof=pack.proof;
     prompt=pack.json+'\n'+suffix;
     assert(H.verifyPositionInput(prompt,proof));
   }
   return {role,spec,prompt,proof,materials,task,can,old,at:this.clock,epoch:this.epoch,version:this.version};
 }
 read(frame,q,opened){
   assert(frame.can);
   const candidates=frame.old;
   const tokens=split(q);
   let ids=tokens.filter(k=>candidates.some(x=>x.id===k));
   if(!ids.length)ids=q.trim()==='全部'?candidates.map(x=>x.id):H.searchHistory(candidates,{query:q});
   const linked=ids.flatMap(id=>{
      const q=this.links(frame.role,'index',id);
      const parents=candidates.find(r=>r.id===id).parents;
      return [id,...parents,...q.replies,...q.receipt.flat(),...q.later.map(x=>x.at)];
   }).filter(k=>candidates.some(x=>x.id===k));
   // Any action recovered incidentally can also have a visible external consequence.
   // Only use explicit edges. Never infer links from names, item order, or shared keywords.
   if(this.policy.pair){
     const tide=new Set(linked);
     for(const r of candidates)if(tide.has(r.id)&&r.kind==='現場回音')
       for(const parent of r.parents)if(candidates.some(y=>y.id===parent&&y.kind==='已送操作'))tide.add(parent);
     for(const r of candidates)if(r.kind==='現場回音'&&r.parents.some(p=>tide.has(p)))tide.add(r.id);
     linked.push(...tide);
   }
   const h=H.openMaterialView(candidates,[...opened]);
   const result=h.retrieve([...new Set(linked)]);
   for(const id of result.delivered){assert(typeof id==='string');opened.add(id)}
   return {requested:q,matched:ids,delivered:result.delivered,scope:candidates.map(x=>x.id)};
 }
 decide(frame,key,value){
   assert(frame.spec.操作.includes(value.操作)&&value.操作!==again);
   // Receipt uses the exact projection seen (no hidden index entries). The timeline
   // keeps the separate host delivery record; boundaries are never merged.
   const got=H.captureDecision(key,frame.materials);
   const packet={key,input:hash(frame.prompt),value:clone(value)};
   return {packet,stamp:hash(packet),got,epoch:frame.epoch,at:frame.at,version:frame.version};
 }
 commit(p){
   assert.equal(hash(p.packet),p.stamp);
   assert.equal(p.at,this.clock,'new observation before dispatch');
   assert.equal(p.epoch,this.epoch);assert.equal(p.version,this.version);
   const {操作:op,參數:arg}=p.packet.value;
   assert(Object.hasOwn(this.actions,op));
   const id=this.put('已送操作','ai',JSON.stringify({op,arg}),[],both,'decision');
   this.taken.push({...p.got,actionId:id});
   return id;
 }
 reply(id,v){
   const action=this.store.find(x=>x.id===id);
   assert(action&&action.kind==='已送操作'&&typeof v.stop==='boolean');
   const rec=this.put('現場回音',v.from,v.text,[id],both,'echo');
   // Co-occurrence between turns alone cannot establish causation.
   if(v.observations!==undefined){
     assert(Array.isArray(v.observations));
     for(const m of v.observations){
       assert(typeof m.from==='string'&&m.from.trim()&&typeof m.text==='string'&&m.text.trim());
       this.put('期間到件',m.from,m.text,[],['agent']);
     }
   }
   if(v.owner)this.owner=this.put('委託更新','owner',v.owner,[rec],both,'purpose');
   if(v.actions)this.menu(v.actions);
   return rec;
 }
}

// Only the caller can dispatch. A visible suggestion has no authority to use a tool.
async function work({book,first,run,call,policy,limit,brief='',readLimit=2,preflight=()=>true}){
 const {memory,plain=false,peer=false}=policy;
 assert(['index','none','full'].includes(memory)&&!(plain&&peer));
 book.policy=policy;book.enter(first);
 if(policy.sourced&&brief){
   const id=book.put('前班自述供參考','ai',brief,[],both,'decision');
   const known=new Set(policy.briefInputs||[]);
   const originals=sharedHistory(book).filter(x=>x.epoch<book.epoch&&known.has(x.id));
   book.taken.push(H.captureDecision(id,originals));
   brief='';
 }
 const steps=[],traceLog=[],opened={agent:new Set,observer:new Set},reads={agent:0,observer:0};
 let done=false;let stale=0;
 async function choose(role,i,advice){
   let status='';
   for(let j=0;j<=readLimit+3;j++){
     const key=i+'-'+role+'-'+j;
     const frame=book.frame(role,{memory,plain,brief,opened:opened[role],remains:limit-i,
       canRead:reads[role]<readLimit,readStatus:status,advice});
     const value=await call(key,frame.prompt,frame.spec);
     const entry={key,role,at:frame.at,proof:frame.proof,seen:frame.materials.map(x=>x.id),value};
     traceLog.push(entry);
     if(frame.at!==book.clock||frame.version!==book.version||frame.epoch!==book.epoch){
       entry.superseded=true;
       if(++stale>3)throw Error('Observation changing too quickly; no dispatch');
       continue;
     }
     if((value.操作||value.方式)!==again)return {value,frame,key,entry};
     const query=role==='agent'?value.參數:value.原件編號或搜尋詞;
     const back=book.read(frame,query,opened[role]);
     reads[role]++;entry.recall=back;
     status='要求「'+query+'」，前期可見範圍 '+back.scope.length+' 筆，命中 '+back.matched.length+' 筆，連同相連紀錄新送 '+back.delivered.length+' 筆。';
   }
   throw Error('recall limit');
 }
 for(let i=0;i<limit&&!done;i++){
   let advice='';
   if(peer){
     const {value,frame,entry}=await choose('observer',i,'');
     if(policy.forward){
       // A returned record travels separately from the observer's opinion.
       const shared=new Set(book.allowed('agent',memory).map(m=>m.id));
       const actions=new Set(frame.old.filter(x=>x.kind==='已送操作'&&shared.has(x.id)).map(x=>x.id));
       const linking=frame.materials.filter(x=>x.epoch<book.epoch&&x.kind==='現場回音'&&shared.has(x.id)&&x.parents.some(p=>actions.has(p)&&opened.observer.has(p)));
       const paired=[...new Set(linking.flatMap(x=>[x.id,...x.parents.filter(k=>actions.has(k))]))];
       for(const id of paired)opened.agent.add(id);
       entry.forwarded=paired;
     }
     if(value.方式==='提出讀數'){
       const refs=split(value.原件編號或搜尋詞);
       const visible=book.allowed('agent',memory);
       const ok=H.supportedFindings([{kind:'舊筆記的解讀',text:value.讀數,materials:refs}],frame.materials,visible);
       // If an input is private, the observer's prose cannot be shared on public citations alone.
       if(ok.length&&frame.materials.every(x=>visible.some(y=>y.id===x.id))){
         for(const id of refs)if(frame.old.some(m=>m.id===id))opened.agent.add(id);
         advice=book.put('獨立讀數','observer',value.讀數,refs,both,'decision');
         book.taken.push(H.captureDecision(advice,frame.materials,refs));
         entry.passed=advice;
       }else entry.unverified=true;
     }
   }
   const {value,frame,key,entry}=await choose('agent',i,advice);
   const pending=book.decide(frame,key,value);
   assert(preflight({op:value.操作,arg:value.參數})===true,'host declined');
   entry.sent=book.commit(pending);
   const op=value.操作,arg=value.參數;
   const reply=clone(await run({op,arg}));
   entry.reply=book.reply(entry.sent,reply);
   steps.push({op,arg,reply});done=reply.stop;
 }
 return {steps,done,trace:traceLog,reads,grants:clone(book.grants)};
}
function sharedHistory(book){
 const visible=new Set(book.allowed('observer','full').map(x=>x.id));
 return book.allowed('agent','full').filter(x=>visible.has(x.id)).map(x=>({...x,parents:x.parents.filter(id=>visible.has(id)&&book.grants[id].includes('agent'))}));
}
function reopen(prev,{legacyPublic=false}={}){
 const b=new Book();
 if(!prev)return b;
 assert(prev.grants||legacyPublic,'No permission record');
 b.epoch=0;b.serial=0;
 for(const r of prev.log){
   if(r.epoch!==b.epoch){assert.equal(r.epoch,b.epoch+1);b.epoch=r.epoch;b.serial=0}
   const grant=prev.grants?prev.grants[r.id]:both;assert(Array.isArray(grant));
   const type=r.kind.includes('委託')?'purpose':r.kind==='現場回音'?'echo':r.kind==='起始現場'?'record':'decision';
   const id=b.put(r.kind,r.from,r.text,r.parents,grant,type);assert.equal(id,r.id);
 }
 b.taken=clone(prev.receipts);
 assert.deepEqual(b.store,prev.log);
 return b;
}
module.exports={Book,work,difference,reopen,sharedHistory};
