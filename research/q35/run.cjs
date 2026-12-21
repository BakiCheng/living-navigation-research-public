'use strict';
const assert = require('node:assert/strict');
const temporal = require('./temporal.cjs').run();
const compression = require('./compression.cjs').run();
assert.deepStrictEqual(temporal,require('./expected-temporal.json'));
assert.deepStrictEqual(compression,require('./expected-compression.json'));
const e=temporal.exhaustive;
const n=e.histories-e.reachable;
console.log('Q35 v'+temporal.version+' | '+temporal.matched+' fixture checks matched');
console.log('Histories:',e.histories,'| forward/backward disagreements:',e.oracleDisagreements);
console.log('Unreachable:',n,'| static false positives:',e.staticFalsePositive,
            '('+(100*e.staticFalsePositive/n)+'% of unreachable histories)');
console.log('Minimum errors with directed counts only:',e.minErrorsUsingOnlyCounts);
console.log('Four actors | could a message reach D by tick 6?');
for(const row of compression.variants)
  console.log('B -> C at',row.edges.filter(x=>x[1]==='B').map(x=>x[0]).join(', '),
              '|',row.truth?'YES':'NO');
console.log('PASS | both outputs match the reference files.');
