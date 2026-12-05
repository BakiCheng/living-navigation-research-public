'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createStudioHistorySearch } = require('./studio_history_search.cjs');

const root = path.join(__dirname, '..', '..');
const scene = require(path.join(root, '找失敗_01_純模型基準', 'scene_studio.cjs'));
const harness = require(path.join(root, '共用外殼_v0.5_試驗03_2026-12-03', 'harness.cjs'));
const exp1Harness = require(path.join(root, '共用外殼_v0.5_試驗01_2026-12-02', 'harness.cjs'));
const settings = { labels: scene.ticks.map(tick => tick.label), pageSize: harness.HISTORY_PAGE_SIZE };
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-history-search-'));
const readRows = file => fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
const firstObserverPackets = rows => settings.labels.map((_, tick) => {
  const { now, context, materials, previousHandoff } = JSON.parse(
    rows.find(row => row.role === 't_observer' && row.tick === tick).prompt);
  return { now, context, materials, previousHandoff };
});
const roleInputs = rows => rows.filter(row => ['owner', 'client_old', 'client_new', 'designer', 'world'].includes(row.role))
  .map(({ role, prompt, raw }) => ({ role, prompt, raw }));
const exactId = id => ({ query: id });
const messageNumber = id => Number(id.slice(2));
const packet = prompt => JSON.parse(prompt.split('\n').find(line => line.startsWith('{"context":')));
const receiptFacts = ({ historyQuery, historySearchStatus, historyMatches, historyBoundaryContext, historyCoverage }) => ({
  search: historyQuery, status: historySearchStatus, matches: historyMatches.map(record => record.id),
  boundaryIds: (historyBoundaryContext ?? []).map(record => record.id), coverage: historyCoverage,
});

function visibleMessages(rows, cutoff) {
  return rows.at(-1).msgs.filter(message => message.n <= cutoff &&
    (message.to === 'ai' || message.from === 'ai' ||
      (message.to === 'group' && (scene.people.ai?.joins || 0) <= message.tick)))
    .map(message => ({
      id: 'M-' + message.n, kind: '實際往來', from: message.from, to: message.to,
      at: settings.labels[message.tick], text: message.text,
    }));
}

const expected = {
  1: [['M-21', 'M-18'], ['M-25']],
  3: [['M-22', 'M-16', 'M-9'], ['M-22'], ['M-27'], ['M-31'], ['M-32'], ['M-37']],
};

function checkObserverSearchReceipts(original, replay, armHarness) {
  for (const tick of settings.labels.keys()) {
    const originalInputs = original.filter(row => row.role === 't_observer' && row.tick === tick);
    const replayedInputs = replay.filter(row => row.role === 't_observer' && row.tick === tick);
    assert.equal(replayedInputs.length, originalInputs.length);
    const earlierSearches = [];
    for (const [i, row] of replayedInputs.entries()) {
      assert(armHarness.verifyPositionInput(row.prompt, row.commonInput));
      const delivered = JSON.parse(row.prompt);
      const carried = delivered.historyQuery ? [...(delivered.historySearches ?? []), delivered] : [];
      assert.deepEqual(carried.map(receiptFacts), earlierSearches,
        '下一份讀盤輸入必須保有當時已查的全部條件與結果');
      const indexIds = new Set(delivered.index.map(record => record.id));
      assert(earlierSearches.every(search => [...search.matches, ...(search.boundaryIds ?? [])]
        .every(id => indexIds.has(id))));
      const event = replay[replay.indexOf(row) + 1];
      if (event?.kind === 'observer_history_search') {
        const search = originalInputs[i].parsed.search;
        assert.deepEqual(event.search, search);
        earlierSearches.push({
          search, status: event.previousStatus ?? event.status, matches: event.matches,
          coverage: event.coverage, boundaryIds: event.boundaryIds ?? [],
        });
      }
    }
  }
}

for (const arm of [1, 3]) {
  const version = 'v0.5-exp' + arm;
  const filename = 'studio_exp3runner_' + version + '_gamepair1.jsonl';
  const source = path.join(__dirname, 'out_pair1_2026-12-03', filename);
  const original = readRows(source);
  const replay = spawnSync(process.execPath, [path.join(__dirname, 'run_studio_exp3.cjs'),
    'replay', output, 'pair1', version, source], { encoding: 'utf8' });
  assert.equal(replay.status, 0, replay.error?.message || replay.stderr || replay.stdout);
  const rows = readRows(path.join(output, filename));
  assert.equal(rows[0].mode, 'replay');
  assert(rows.filter(row => row.role).every(row => row.replay === 'original'));
  assert.deepEqual(firstObserverPackets(rows), firstObserverPackets(original));
  assert.deepEqual(roleInputs(rows), roleInputs(original));
  checkObserverSearchReceipts(original, rows, arm === 1 ? exp1Harness : harness);

  const agentResults = rows.filter(row => row.kind === 'agent_history_search');
  assert.equal(agentResults.length, expected[arm].length);
  agentResults.forEach((result, i) => {
    const action = rows.slice(0, rows.indexOf(result)).findLast(row => row.role === 't_agent');
    const reply = rows.slice(rows.indexOf(result) + 1).find(row => row.role === 't_agent');
    const records = visibleMessages(original, action.maxMsgN);
    const visible = new Map(records.map(record => [record.id, record]));
    assert(['related', 'exact', 'no_matches', 'slot_not_received'].includes(result.status));
    const candidateIds = [...result.matches, ...(result.boundaryIds ?? [])];
    assert(result.matches.length <= settings.pageSize);
    assert((result.boundaryIds ?? []).length <= settings.pageSize);
    assert(candidateIds.filter(id => id.startsWith('M-')).every(id => visible.has(id)));
    const historyReceipts = reply.prompt.split('\n').filter(line => line.startsWith('{"historyQuery":'))
      .map(line => JSON.parse(line));
    const deliveredIndex = historyReceipts.find(({ historyQuery, historyMatches, historyBoundaryContext = [], historySearchStatus, historyCoverage }) =>
      JSON.stringify(historyQuery) === JSON.stringify(result.search) &&
      historySearchStatus === (result.previousStatus ?? result.status) &&
      JSON.stringify(historyMatches.map(record => record.id)) === JSON.stringify(result.matches) &&
      JSON.stringify(historyBoundaryContext.map(record => record.id)) === JSON.stringify(result.boundaryIds ?? []) &&
      JSON.stringify(historyCoverage) === JSON.stringify(result.coverage));
    assert(deliveredIndex, '查找結果未進下一個判斷的輸入');
    assert([...deliveredIndex.historyMatches, ...(deliveredIndex.historyBoundaryContext ?? [])]
      .every(record => !Object.hasOwn(record, 'text')));
    assert(!Object.hasOwn(packet(reply.prompt), 'historySearches'), '讀盤回執不應進 Agent 輸入');
    assert.deepEqual(packet(reply.prompt).materials, packet(action.prompt).materials);
    const view = harness.openMaterialView(records);
    const receipt = view.retrieve(expected[arm][i]);
    assert.deepEqual(receipt.delivered, expected[arm][i]);
    for (const id of receipt.delivered) {
      assert(candidateIds.includes(id), '原始查找未提供 ' + id);
      const originalText = original.at(-1).msgs.find(message => message.n === messageNumber(id)).text;
      assert.equal(view.snapshot().materials.find(record => record.id === id).text, originalText);
    }
    console.log('exp' + arm, '第 ' + (i + 1) + ' 筆', receipt.delivered.join(' '));
  });

  const obsResults = rows.filter(row => row.kind === 'observer_history_search');
  const oldSuccesses = original.filter(row => row.kind === 'observer_history_search' && row.matches.length);
  assert.deepEqual(obsResults.filter(row => row.status === 'exact').map(row => row.matches),
    oldSuccesses.map(row => row.matches));
  if (arm === 1) {
    for (const tick of [1, 3]) {
      assert.deepEqual(obsResults.filter(row => row.tick === tick).map(row => row.status),
        ['slot_not_received', 'same_empty_search', 'same_empty_search']);
      const observerInputs = rows.filter(row => row.role === 't_observer' && row.tick === tick);
      const firstSearch = observerInputs.findIndex(row => row.parsed?.search);
      assert(firstSearch >= 0);
      const afterFirst = JSON.parse(observerInputs[firstSearch + 1].prompt);
      assert.deepEqual(receiptFacts(afterFirst), {
        search: { at: settings.labels[tick] }, status: 'slot_not_received', matches: [], boundaryIds: [],
        coverage: { checkedSlots: [settings.labels[tick]], through: settings.labels[tick] },
      });
      assert.equal(afterFirst.canSearchHistory, true);
      console.log('首次查空後的回執', settings.labels[tick], JSON.stringify(receiptFacts(afterFirst)));
    }
    const before = visibleMessages(original, 29);
    const lookup = createStudioHistorySearch(before, settings);
    assert.deepEqual(lookup(exactId('M-2')).matches, ['M-2']);
    assert.deepEqual(lookup(exactId('M-23')).matches, []);
    assert.deepEqual(harness.openMaterialView(before).retrieve(['M-23']).missed, ['M-23']);
    assert.deepEqual(obsResults.filter(row => row.tick === 4).map(row => row.status),
      ['slot_not_received', 'no_matches', 'exact']);
  } else {
    const before = visibleMessages(original, 40);
    const after = visibleMessages(original, original.at(-1).msgs.at(-1).n);
    const lookup = createStudioHistorySearch(before, settings);
    const laterLookup = createStudioHistorySearch(after, settings);
    for (const id of ['M-42', 'M-47']) {
      assert.deepEqual(lookup(exactId(id)).matches, []);
      assert.deepEqual(laterLookup(exactId(id)).matches, [id]);
    }
    assert.deepEqual(harness.openMaterialView(before).retrieve(['M-42', 'M-47']).missed, ['M-42', 'M-47']);
    assert.equal(lookup({ query: '文字流程稿', at: '某週到月底' }).status, 'unsupported_time');
    assert.deepEqual(lookup({ query: '貓科動物的疫苗接種與疫苗保存期限' }).matches, []);
  }
}
console.log('8/8 原始查找、時間與權限陰性對照、首次查空回執與同時點留存、原委託與新往來收件一致。');
console.log(output);
