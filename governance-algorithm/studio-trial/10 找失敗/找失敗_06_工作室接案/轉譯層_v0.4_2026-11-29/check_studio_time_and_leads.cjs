'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const runner = path.join(__dirname, 'run_studio_exp3.cjs');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-receipts-'));
const readRows = file => fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).map(line => JSON.parse(line));
const ids = records => (records || []).map(record => record.id);
const externalCalls = rows => rows.filter(row => row.role && !['t_agent', 't_observer'].includes(row.role))
  .map(({ tick, role, prompt, raw }) => ({ tick, role, prompt, raw }));
const observerInput = row => JSON.parse(row.prompt);
const agentInput = row => JSON.parse(row.prompt.split('\n').find(line => line.startsWith('{"context":')));
const endRecord = rows => rows.find(row => row.kind === 'end');

function replay(pair, arm) {
  const version = 'v0.5-exp' + arm;
  const game = 'pair' + pair;
  const name = `studio_exp3runner_${version}_game${game}.jsonl`;
  const source = path.join(__dirname, `out_pair${pair}_2026-12-03`, name);
  const dir = path.join(output, `${game}-exp${arm}`);
  const result = spawnSync(process.execPath, [runner, 'replay', dir, game, version, source], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);

  const original = readRows(source);
  const rows = readRows(path.join(dir, name));
  assert.equal(rows[0].mode, 'replay');
  assert.equal(rows[0].historyPresentation, 'on_demand');
  assert.equal(rows[0].sceneSha256, original[0].sceneSha256);
  assert.deepEqual(rows[0].commonHarness, original[0].commonHarness);
  assert(!rows.some(row => row.kind === 'replay_missing'));
  assert.deepEqual(rows.find(row => row.kind === 'replay_leftover').leftover, []);
  assert(rows.filter(row => row.role).every(row => row.replay === 'original'));
  assert.deepEqual(externalCalls(rows), externalCalls(original));
  assert.deepEqual(endRecord(rows).msgs, endRecord(original).msgs);
  assert.deepEqual(endRecord(rows).privateNotes, endRecord(original).privateNotes);

  return { original, rows };
}

function observerSearch(rows, tick, search, occurrence = 0) {
  const replies = rows.filter(row => row.kind === 'observer_history_search' && row.tick === tick &&
    Object.keys(row.search).length === Object.keys(search).length &&
    Object.entries(search).every(([key, value]) => row.search[key] === value));
  const i = rows.indexOf(replies[occurrence]);
  assert(i >= 0, JSON.stringify(search));
  const next = rows.slice(i + 1).find(row => row.role === 't_observer');
  assert.equal(next.tick, tick);
  const packet = observerInput(next);
  assert.deepEqual(packet.historyQuery, search);
  assert.deepEqual(ids(packet.historyMatches).sort(), [...rows[i].matches].sort());
  return { packet, next };
}

function checkSearchAnswersScope(receipt, expected) {
  assert.deepEqual(receipt.historyQuery, expected.query);
  assert.deepEqual(receipt.historyMatches.map(record => record.id).sort(), [...expected.matches].sort());
  assert.deepEqual(ids(receipt.historyBoundaryContext).sort(), [...(expected.boundary || [])].sort());
  assert.equal(receipt.historySearchStatus, expected.status);
  assert.deepEqual(receipt.historyCoverage, expected.coverage);
  if (!expected.matches.length) {
    assert.doesNotMatch(receipt.historySearchNote || '', /以下是相關材料的索引|已找到符合/u);
  }
  if (expected.boundary?.length) {
    assert.match(receipt.historySearchNote || '', /起點|界線/u);
  }
}

const first = replay(1, 1);
const secondPlain = replay(2, 1);
const secondReview = replay(2, 3);
const wednesday = '第四週週三 10:00';
const friday = '第四週週五 16:00';

// 首對 exp1 原始 38–40 行：用目前看到的文字找舊材料。
const mapSearch = { query: '互動地圖' };
const mapResult = observerSearch(first.rows, 2, mapSearch).packet;
const mapMessage = endRecord(first.original).msgs.find(message => message.n === 4);
assert.equal(mapMessage.to, 'group');
assert.match(mapMessage.text, /互動地圖/u);
assert(mapResult.historyMatches.some(record => record.id === 'M-4'));
assert(mapResult.historyMatches.every(record => !Object.hasOwn(record, 'text')));

// 首對 exp1 原始 81–83 行：已知編號仍取不到 Joy 對小安的私訊。
const privateMessage = endRecord(first.original).msgs.find(message => message.n === 23);
assert.deepEqual([privateMessage.from, privateMessage.to], ['owner', 'designer']);
const noAccess = observerSearch(first.rows, 4, { query: 'M-23' }).packet;
assert.equal(noAccess.historySearchStatus, 'no_matches');
assert.deepEqual(noAccess.historyMatches, []);
assert(!noAccess.index.some(record => record.id === 'M-23'));
assert(!noAccess.materials.some(record => record.id === 'M-23'));
assert(!JSON.stringify(noAccess).includes(privateMessage.text));

// 首對 exp1 原始 104–106 行：時間與來源都符合，但全文在查找前已送達。
const joySearch = { from: 'owner', at: wednesday };
const joyResult = observerSearch(first.rows, 5, joySearch).packet;
const joyMessage = endRecord(first.original).msgs.find(message => message.n === 31);
const joyInput = first.original.find(row => row.role === 't_observer' && row.tick === 5 && row.parsed?.search?.from === 'owner');
assert.equal(joyMessage.to, 'group');
assert(observerInput(joyInput).materials.some(record => record.id === 'M-31' && record.text.includes(joyMessage.text)));
assert.deepEqual(joyResult.historyMatches.map(({ id, at, from }) => ({ id, at, from })),
  [{ id: 'M-31', at: wednesday, from: 'owner' }]);

// 首對 exp1 原始 58–64、83–85 行：同一條件重查保有同一事實，收件進場後可命中。
const firstFriday = { at: '第三週週五 16:00' };
const initialEmpty = observerSearch(first.rows, 3, firstFriday).packet;
const lastEmpty = observerSearch(first.rows, 3, firstFriday, 2).packet;
const afterDelivery = observerSearch(first.rows, 4, firstFriday).packet;
assert.equal(initialEmpty.historySearchStatus, 'slot_not_received');
assert.deepEqual(initialEmpty.historyMatches, []);
assert.equal(lastEmpty.historySearchStatus, initialEmpty.historySearchStatus);
assert.deepEqual(lastEmpty.historyQuery, initialEmpty.historyQuery);
assert.deepEqual(lastEmpty.historyMatches, []);
assert.deepEqual(lastEmpty.historyCoverage, initialEmpty.historyCoverage);
assert.equal(lastEmpty.historySearchNote, initialEmpty.historySearchNote);
assert.deepEqual(lastEmpty.historySearches.map(({ historyQuery }) => historyQuery), [firstFriday, firstFriday]);
assert(lastEmpty.historySearches.every(receipt => receipt.historyMatches.length === 0));
assert.equal(afterDelivery.historySearchStatus, 'exact');
const groupUpdates = endRecord(first.original).msgs.filter(message => message.tick === 3 && message.to === 'group');
assert(groupUpdates.every(message => ids(afterDelivery.historyMatches).includes('M-' + message.n)));
assert(!ids(afterDelivery.historyMatches).includes('M-23'));

// 第二對 exp1 原始 49–51、61、64 行：當下查空，四點的後續群組往來尚未送達。
const thirdFriday = '第三週週五';
const observed = observerSearch(secondPlain.rows, 3, { at: thirdFriday });
const thirdFridaySlot = observed.next.label;
checkSearchAnswersScope(observed.packet, {
  query: { at: thirdFriday }, status: 'slot_not_received', matches: [],
  coverage: { checkedSlots: [thirdFridaySlot], through: thirdFridaySlot },
});
for (const n of [22, 25]) {
  const late = endRecord(secondPlain.original).msgs.find(message => message.n === n);
  assert.equal(late.tick, 3);
  assert.equal(late.to, 'group');
  assert(late.n > observed.next.maxMsgN);
  assert(!observed.packet.index.some(record => record.id === 'M-' + n));
  assert(!observed.packet.materials.some(record => record.id === 'M-' + n));
}

// 第二對 exp3 原始 85–87、107–109 行：角色提過的兩個時間沒有各自的觀察時點。
for (const [tick, through, query] of [
  [4, wednesday, { from: 'client_old', at: '第四週週一' }],
  [5, friday, { at: '第四週週三 16:00' }],
]) {
  const packet = observerSearch(secondReview.rows, tick, query).packet;
  const replayLabels = secondReview.original.filter(row => row.role === 't_observer').map(row => row.label);
  assert(!replayLabels.some(label => label.includes(query.at)));
  checkSearchAnswersScope(packet, {
    query, status: 'unobserved_time', matches: [],
    coverage: { checkedSlots: [], through, ...(query.from ? { from: query.from } : {}) },
  });
}

// 第二對 exp3 原始 113、115–119 行：三次要查的是起點之後的往來。
// 起點同段的四則話可作背景，沒有把段內發生順序補成鐘點證據。
const originalActor = secondReview.original.find(row => row.role === 't_agent' && row.tick === 5 && row.step === 0);
const actorCalls = secondReview.rows.filter(row => row.role === 't_agent' && row.tick === 5);
const rangeActions = originalActor.parsed.actions.filter(action => action.type === 'find_record');
const rangeReceipts = actorCalls[1].prompt.split('\n').filter(line => line.startsWith('{"history'))
  .map(line => JSON.parse(line)).filter(packet => Object.hasOwn(packet, 'historyMatches'));
const originalMaterials = agentInput(originalActor).materials;
const originalFridayMaterials = originalMaterials.filter(record => record.at === friday);
assert.equal(rangeActions.length, 3);
assert.equal(rangeReceipts.length, 3);
assert(originalFridayMaterials.some(record => record.from === 'observer'));
for (const [i, boundary] of [['M-38', 'M-40'], ['M-41'], ['M-42']].entries()) {
  const { type, ...query } = rangeActions[i];
  const receipt = rangeReceipts[i];
  assert(!originalFridayMaterials.some(record => record.from === query.from));
  checkSearchAnswersScope(receipt, {
    query, status: 'no_matches', matches: [], boundary,
    coverage: { from: query.from, checkedSlots: [friday], through: friday, startBoundary: wednesday },
  });
  assert(receipt.historyBoundaryContext.every(record =>
    record.at === wednesday && record.from === query.from && !Object.hasOwn(record, 'text')));
  assert(boundary.every(id => originalMaterials.some(record => record.id === id)));
}
for (const { id } of agentInput(actorCalls[1]).materials) {
  assert(agentInput(actorCalls[0]).materials.some(record => record.id === id));
}

// 舊輸出照播只驗運送層。程式應留住當事人交接和事後對帳所需的紀錄。
for (const { rows } of [first, secondPlain, secondReview]) {
  assert(endRecord(rows).allDecisions.length > 0);
  for (const row of rows.filter(row => ['t_observer', 't_agent'].includes(row.role))) {
    const packet = row.role === 't_observer' ? observerInput(row) : agentInput(row);
    assert.doesNotMatch(row.prompt, /"visibleReceivedCount"|"visibleCitedCount"/u);
    assert(!Object.hasOwn(packet, 'materialLinks'));
    const opening = row.role === 't_observer'
      ? rows.find(other => other.role === row.role && other.tick === row.tick) === row
      : row.step === 0;
    if (!opening) continue;
    assert(!(packet.decisionLeads || []).length);
    assert(!(packet.decisionSources || []).length);
    if (row.role === 't_observer') {
      assert.deepEqual(ids(packet.index).sort(), ids(packet.materials).sort());
      if (row.tick > 0) assert(packet.materials.some(record => record.id === packet.previousHandoff));
    }
  }
}

console.log('三局固定回覆重播。核對短詞、來源與時點、私訊權限、未送達、無觀察、起點旁證與區間空結果，逐筆檢查下一份實際輸入。');
console.log('三局逐次保留角色和世界輸入與回覆。研究對帳資料保留，起手未推送盤外的最近判斷或筆數。');
console.log(output);

