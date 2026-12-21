'use strict';
const assert = require('node:assert/strict');
const {period} = require('../src/index.cjs');
async function check() {
  const base = {
    first: {owner:'o', site:'s', actions:{m:'a'}}, scope:'z', limit:1,
    call: () => ({操作:'m', 參數:''}),
    preflight: () => true,
    dispatch: () => ({from:'sim',text:'receipt',stop:false})
  };
  const r = await period(base);
  assert.equal(r.snapshot.state.closed,false);
  assert(r.snapshot.state.log.some(x => x.text === 'receipt'));
  await assert.rejects(period({...base,prior:r.snapshot}),/reconciliation/);
  console.log('KNOWN LIMIT reproduced | receipt logged, budget exhausted, open snapshot refused.');
}
check().catch(e => {console.error(e); process.exitCode=1;});
