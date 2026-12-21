'use strict';
// One trusted simulation scope. No network, answer key, intervention menu or grading.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const K=require('./core2.cjs');
const clone=structuredClone, version='branch-31.dev.1';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const text=x=>typeof x==='string'&&x.trim().length>0;
function choice(value,spec){
  assert(value && typeof value==='object');
  assert.deepEqual(Object.keys(value).sort(),Object.keys(spec).sort());
  assert(spec.操作.includes(value.操作)&&typeof value.參數==='string');
  return clone(value);
}
function open(prior,scope){
  if(!prior)return {book:new K.Book(),trail:[]};
  const {state,digest:stamp}=clone(prior);
  assert.equal(digest(state),stamp,'snapshot changed');
  assert.equal(state.version,version);
  assert.equal(state.scope,scope,'scope mismatch');
  assert(state.closed,'open period requires reconciliation');
  return {book:K.reopen(state),trail:state.trail};
}
// Drafts and interpretations never enter the public event log. Looking back
// requires the action, its response and all original inputs in the current view.
async function period({scope,first,limit,call,preflight,dispatch,prior=null,
                       memory='index',readLimit=2,consult=null,bare=false}){
  assert(text(scope)&&text(first.owner)&&text(first.site));
  assert(Number.isSafeInteger(limit)&&limit>0&&Number.isSafeInteger(readLimit)&&readLimit>=0);
  assert([call,dispatch,preflight].every(x=>typeof x==='function'));
  assert(typeof bare==='boolean'&&(consult===null||typeof consult==='function'));
  assert(!(bare&&consult),'control has no consultation');
  const {book,trail}=open(prior,scope);
  const attempts=[];
  let pending=null;
  function pack(closed){
    const state=clone({version,scope,closed,log:book.store,grants:book.grants,receipts:book.taken,trail});
    return {state,digest:digest(state)};
  }
  async function ask(key,prompt,spec){
    const frame=JSON.parse(prompt.split('\n')[0]);
    const visible=new Map(frame.materials.map(x=>[x.id,x]));
    const record={key,epoch:book.epoch,seen:[...visible.keys()],input:digest([prompt,spec]),events:[]};
    attempts.push(record);
    let active=true,waiting=false;
    function live(){assert(active&&!waiting,'turn closed or awaiting a response')}
    const tools={
      draft(value){
        live();
        record.events.push({kind:'unsent',value:choice(value,spec)});
      },
      lookBack(id){
        live();
        const row=trail.find(x=>x.action===id&&[id,x.reply,...x.seen].every(k=>visible.has(k)));
        // Log the address only. Avoid duplicating prior traces in a recursive chain.
        record.events.push({kind:'lookup',id:row?id:null});
        if(!row)return null;
        return clone({history:row,sent:visible.get(id),reply:visible.get(row.reply)});
      }
    };
    if(consult && record.seen.every(id=>book.grants[id].includes('observer')))tools.request=async(question,ids)=>{
      live();
      assert(text(question)&&Array.isArray(ids)&&ids.length&&ids.every(x=>visible.has(x)),'missing basis');
      const sources=[...new Set(ids)],event={kind:'interpretation',question,sources};
      waiting=true;
      try{
        const answer=await consult(clone({question,materials:sources.map(x=>visible.get(x))}));
        assert(active,'turn closed');
        assert(answer===null||(text(answer?.from)&&text(answer?.text)));
        event.returned=answer===null?null:{from:answer.from,text:answer.text};
        record.events.push(event);
        return clone(event.returned);
      }finally{waiting=false}
    };
    try{
      const value=await call(key,prompt,clone(spec),Object.freeze(bare?{}:tools));
      live();
      record.selected=choice(value,spec);
      return clone(record.selected);
    }finally{active=false}
  }
  async function run(cmd){
    const id=book.taken.at(-1).actionId;
    const record=attempts.at(-1);
    pending={id,cmd:clone(cmd),status:'dispatch-unconfirmed'};
    const r=clone(await dispatch(clone(cmd),id));
    assert(text(r?.from)&&text(r?.text)&&typeof r.stop==='boolean');
    pending.status='received';
    // The engine writes the reply after we return. Resolve its ID from its
    // parent link at the next observation, never from assumed row order.
    trail.push({...clone(record),action:id});
    return r;
  }
  function resolve(){
    if(!pending)return;
    const echo=book.store.find(x=>x.kind==='現場回音'&&x.parents.includes(pending.id));
    assert(echo&&trail.at(-1)?.action===pending.id,'reconcile delivery before reuse');
    trail.at(-1).reply=echo.id;
    pending=null;
  }
  try{
    const result=await K.work({book,first:clone(first),policy:{memory,pair:true,plain:bare},limit,readLimit,
      preflight,call:(...args)=>{resolve();return ask(...args)},run});
    resolve();
    // A host stop is not a success label. Only confirmed decisions cross periods.
    return {...result,attempts:clone(attempts),snapshot:pack(result.done)};
  }catch(cause){
    const err=new Error('Paused. Check the host receipt before any retry.',{cause});
    err.audit={pending,attempts,snapshot:pack(false)};
    throw err;
  }
}
module.exports={period,version};
