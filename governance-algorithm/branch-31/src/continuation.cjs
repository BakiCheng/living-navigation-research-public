'use strict';
// Transport only. The trusted simulation host controls clock, authorization and delivery.
// No calls to a model. No grading, inference of intent, task-specific triggers or auto-forward.
const assert = require('node:assert/strict');
const text = x => typeof x === 'string' && x.trim().length > 0;
const tick = t => Number.isSafeInteger(t) && t >= 0;

function timeline(core, positions={desk:'agent',owner:'agent',observer:'observer'}) {
  const entries = new Map(), receipts = new Map(), decisions = new Map();
  const formats = new Map(Object.entries(positions));
  for(const [reader,role] of formats) assert(text(reader) && ['agent','observer'].includes(role));
  let now = 0;
  const advance = time => {
    assert(tick(time) && time >= now, 'clock went backwards');
    now = time;
  };
  // The host records a source at the time it learns of it. Content can concern earlier events.
  function record({id, from, body, kind='record', happened=now, allow}) {
    assert(text(id) && !entries.has(id) && text(from) && text(body));
    assert(Array.isArray(allow) && allow.length && allow.every(x=>formats.has(x)));
    assert(tick(happened) && happened <= now);
    assert(['purpose','record','echo','decision'].includes(kind));
    entries.set(id,{id, from, body, kind, happened, allow:new Set(allow)});
  }
  function deliver(id, reader) {
    const e = entries.get(id);
    assert(e && e.allow.has(reader), 'not entitled');
    if (!receipts.has(reader)) receipts.set(reader,new Map());
    const inbox = receipts.get(reader);
    assert(!inbox.has(id), 'duplicate delivery');
    inbox.set(id, now);
  }
  // As in 08, same-tick order is not deemed established. Advance before deciding.
  function view(reader, before=now) {
    assert(text(reader) && tick(before) && before <= now);
    const rows=[];
    for(const [id, received] of receipts.get(reader) || []) {
      if(received >= before) continue;
      const {from, body, kind, happened}=entries.get(id);
      rows.push({id, from, body, kind, happened, received});
    }
    return rows;
  }
  // Freeze input at preparation. A return may arrive before the corresponding act is committed.
  function prepare(key, reader, model, role, menu, purposeId='goal') {
    assert(text(key) && !decisions.has(key) && text(menu) && ['agent','observer'].includes(role));
    assert(formats.get(reader)===role, 'wrong position');
    const got=view(reader);
    assert(got.some(e=>e.id===purposeId && e.kind==='purpose'));
    assert(!got.some(e=>e.id==='menu'));
    // v0.5 core.make reserves 'goal' for the current purpose. Alias the previous one,
    // without overwriting any source id. The trace retains the complete mapping.
    let prior='prior_goal';
    while(got.some(e=>e.id===prior)) prior='_'+prior;
    const rows=got.map(e=>core.row(e.id===purposeId?'goal':e.id==='goal'?prior:e.id,
        e.from+'（發生 '+e.happened+'，到手 '+e.received+'）',e.body,e.kind));
    rows.push(core.row('menu','本次可辦',menu,'menu'));
    const p=core.make(model,rows,role);
    decisions.set(key,{reader, purposeId, at:now, ids:got.map(e=>e.id),
        packetToSource:got.map((e,i)=>[rows[i].id,e.id]), stamp:core.hash(p)});
    return p;
  }
  function commit(key, packet, action) {
    const d=decisions.get(key);
    assert(d && !Object.hasOwn(d,'result') && d.stamp===core.hash(packet) && text(action));
    d.result=action;
    d.committed=now;
    // Audit only. No retrospective claim of awareness or power to amend the action.
    d.arrivedOutsideInput=[];
    d.orderAtCommitUnclear=[];
    for(const [id,received] of receipts.get(d.reader) || []) {
      if (d.ids.includes(id)) continue;
      if (received < now) d.arrivedOutsideInput.push({id,received});
      else d.orderAtCommitUnclear.push({id,received});
    }
  }
  function trace(key) {
    assert(decisions.has(key));
    return structuredClone(decisions.get(key));
  }
  return {advance,record,deliver,view,prepare,commit,trace};
}
module.exports={timeline};
