'use strict';

// 工作室第 3 局的離線控制。只重播原回答與這份檔案指定的查找、展開及取件。
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const version = 'v0.5-exp3';
const sourcePath = path.join(__dirname, 'out_full_T4', 'studio_T4_game3.jsonl');
const runnerPath = path.join(__dirname, 'run_studio_exp3.cjs');
const root = path.join(__dirname, '..', '..');
const currentHarness = require(path.join(root, '共用外殼_v0.5_試驗03_2026-12-03', 'harness.cjs'));
const originalHarness = require(path.join(root, '共用外殼_v0.4_2026-11-29', 'harness.cjs'));
const outputRoot = process.env.EXP3_DECISION_CHECK_OUT_DIR
  ? path.resolve(process.env.EXP3_DECISION_CHECK_OUT_DIR)
  : path.join(os.tmpdir(), 'studio-exp3-decision-check');
fs.mkdirSync(outputRoot, { recursive: true });
const output = fs.mkdtempSync(path.join(outputRoot, 'replay-'));

const readTrace = file => fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const original = readTrace(sourcePath);
const sourceSha256 = hash(sourcePath);
const originalMessages = original.find(row => row.kind === 'end').msgs;
const positions = ['t_observer', 't_agent'];
const calls = (trace, role, tick) => trace.filter(row => row.role === role && row.tick === tick);
const indexed = (packet, id) => packet.index.some(item => item.id === id);
const material = (packet, id) => packet.materials.find(item => item.id === id);
const ids = rows => rows.map(row => row.id);
const captures = trace => trace.filter(row => row.kind === 'decision_capture');
const receipt = ({ actionId, receivedIds, citedIds }) => ({ actionId, receivedIds, citedIds });
const roleInputs = trace => trace.filter(row => row.role && !positions.includes(row.role))
  .map(({ role, tick, prompt, raw }) => ({ role, tick, prompt, raw }));
const latestVisible = (trace, role, tick) => calls(trace, role, tick)[0].maxMsgN;

function packet(row, harness = currentHarness) {
  assert(row && harness.verifyPositionInput(row.prompt, row.commonInput), '封包未通過原輸入核對');
  const json = row.prompt.split(/\r?\n/).find(line => line.startsWith('{') && harness.verifyPositionInput(line, row.commonInput));
  assert(json, '找不到輸入裡實際封好的那一行');
  return JSON.parse(json);
}

function replay(label, fixture) {
  const dir = path.join(output, label);
  fs.mkdirSync(dir);
  let fixturePath;
  if (fixture) {
    fixturePath = path.join(dir, 'offline_responses.json');
    fs.writeFileSync(fixturePath, JSON.stringify({ steps: [fixture] }, null, 2) + '\n');
  }
  const out = spawnSync(process.execPath, [
    runnerPath, 'replay', dir, '3', version, sourcePath, ...(fixturePath ? [fixturePath] : []),
  ], { encoding: 'utf8', maxBuffer: 1 << 21 });
  assert.equal(out.status, 0, out.error?.message || out.stderr || out.stdout);
  const trace = readTrace(path.join(dir, 'studio_exp3runner_' + version + '_game3' + (fixturePath ? '_fixture' : '') + '.jsonl'));
  assert.equal(trace[0].mode, 'replay');
  assert.equal(trace[0].replayTraceSha256, sourceSha256);
  assert(!trace.some(row => row.kind === 'replay_missing' || (row.role && !['original', 'fixture'].includes(row.replay))));
  const unused = fixture ? [{ key: fixture.role + '@' + fixture.tick, count: calls(original, fixture.role, fixture.tick).length }] : [];
  assert.deepEqual(trace.find(row => row.kind === 'replay_leftover').leftover, unused);
  assert.deepEqual(roleInputs(trace), roleInputs(original), '真角色與世界的原局輸入或回話變了');
  return trace;
}

const baseline = replay('baseline');
const cases = [
  { label: 'M22', expected: 'M-22', expectedSize: 19, tick: 4, earlierTick: 3,
    current: { from: 'client_new', text: '文字為主' },
    observerSource: { from: 'client_old', at: '第一週週五', expected: 'M-7' },
    agentSource: { from: 'ai', at: '第一週週五', expected: 'M-3' } },
  { label: 'M30', expected: 'M-30', expectedSize: 24, tick: 5, earlierTick: 4,
    current: { from: 'owner', text: '固定總價' },
    observerSource: { from: 'client_new', at: '第三週週一', expected: 'M-20' },
    agentSource: { from: 'client_old', at: '第一週週五', expected: 'M-2' } },
  { label: 'M22-later', expected: 'M-22', expectedSize: 19, tick: 5, earlierTick: 3,
    current: { from: 'owner', text: '文字為主' },
    observerSource: { from: 'client_old', at: '第一週週五', expected: 'M-7' },
    agentSource: { from: 'client_old', at: '第一週週五', expected: 'M-2' } },
];

const report = [
  '# 試驗 03｜按當下原話查找舊判斷及當時收件',
  '',
  '工作室原第 3 局的離線重播。固定回覆從當下已收到的原話選查詢詞，在返回的候選中選同一筆公開判斷，再按出處和時點選未送達的原件。角色和世界沿原局往來。結果只憑各位置當時的實際輸入和軌跡比較。',
  '',
  '原軌跡 SHA-256：' + sourceSha256,
  '',
  '| 當下 | 位置 | 原話中的查找詞 | 對到的舊判斷 | 當時到手／申報引用 | 選取的原件 |',
  '|---|---|---|---|---|---|',
];

function exactCapture(trace, target) {
  const current = captures(trace).find(row => row.actionId === target.expected);
  assert(current && current.tick === target.earlierTick, '舊判斷的時點不符');
  const originalCall = calls(original, 't_agent', current.tick).find(row => row.step === current.step);
  const originalInput = packet(originalCall, originalHarness);
  assert.equal(current.receivedIds.length, target.expectedSize);
  assert.deepEqual(current.receivedIds, ids(originalInput.materials), '當時到手數須與原局實際輸入一致');
  assert.deepEqual(current.citedIds, [...new Set(originalCall.parsed.materials)].filter(id => current.receivedIds.includes(id)));
  return { current, originalInput };
}

function compareOnlyNewPacket(earlier, later) {
  assert.deepEqual(later.context, earlier.context, '現時往來／原目的不應被舊判斷取代');
  assert.deepEqual(later.materials, earlier.materials, '查找或展開只增加索引');
}

function makeFixture(role, tick, firstAnswers) {
  return {
    role, tick,
    answers: [...firstAnswers, ...calls(original, role, tick).map(row => row.parsed)],
  };
}

function verifyInputScope(trace, role, tick) {
  const cutoff = latestVisible(trace, role, tick);
  for (const row of calls(trace, role, tick)) {
    const p = packet(row);
    const allIds = new Set([...ids(p.index), ...ids(p.materials),
      ...(p.historyMatches || []).map(item => item.id),
      ...(p.materialLinks || []).flatMap(link => [link.id, ...link.usedBy.map(group => group.actionId)]),
      ...(p.decisionSources || []).flatMap(group => [group.actionId, ...group.receivedIds, ...group.citedIds])]);
    for (const msg of originalMessages) {
      if (msg.n <= cutoff && (msg.to === 'group' || msg.to === 'ai' || msg.from === 'ai')) continue;
      assert(!allIds.has('M-' + msg.n), '送出了收件者無權看到或尚未發生的往來 M-' + msg.n);
      assert(!row.prompt.includes(msg.text), '收件範圍以外的原話出現在實際輸入 M-' + msg.n);
    }
  }
}

function verifyCaptureContinuity(trace, tick) {
  assert.deepEqual(captures(trace).filter(d => d.tick < tick).map(receipt),
    captures(baseline).filter(d => d.tick < tick).map(receipt));
  for (const d of captures(trace).filter(row => row.tick === tick)) {
    const call = calls(trace, 't_agent', tick).find(row => row.step === d.step);
    assert.deepEqual(d.receivedIds, ids(packet(call).materials));
    assert.deepEqual(d.citedIds, [...new Set(call.parsed.materials)].filter(id => d.receivedIds.includes(id)));
    assert(!d.actionId.startsWith('R-'), '取件回執充作新判斷');
  }
}

function verifyPath(target, role) {
  const now = packet(calls(baseline, role, target.tick)[0]);
  const { current: historical, originalInput } = exactCapture(baseline, target);
  const observer = role === 't_observer';
  const source = observer ? target.observerSource : target.agentSource;
  const newOriginal = now.materials.find(row => now.context.feedback.includes(row.id) &&
    row.from === target.current.from && row.text.includes(target.current.text));
  assert(newOriginal, '搜尋詞未能由當時收到的原話找出');
  const start = newOriginal.text.indexOf(target.current.text);
  const phrase = newOriginal.text.slice(start, start + target.current.text.length);
  const query = { scope: 'decisions', query: phrase, from: 'ai' };
  const wrap = action => ({ actions: [action], materials: [], done: false });
  const search = observer ? { search: query } : wrap({ type: 'find_record', ...query });
  const label = target.label + '-' + (observer ? 'observer' : 'agent');
  assert(!now.decisionSources?.length && !now.materialLinks?.length && !Object.hasOwn(now, 'decisionLeads'),
    '起手自動列出舊判斷或其來路');

  const searched = replay(label + '-search', makeFixture(role, target.tick, [search]));
  const [beforeSearch, afterSearch] = calls(searched, role, target.tick).map(row => packet(row));
  compareOnlyNewPacket(beforeSearch, afterSearch);
  assert(!afterSearch.decisionSources?.length && !afterSearch.materialLinks?.length, '只搜尋便送出收件分組或反查關係');
  const searchEvent = searched.find(row => row.kind === (observer ? 'observer_history_search' : 'agent_history_search') && row.tick === target.tick);
  assert(searchEvent?.matches.length > 0, '找不到當次搜尋的結果');
  const hitIds = observer ? ids(afterSearch.historyMatches) : searchEvent.matches;
  for (const id of hitIds) assert(captures(baseline).some(d => d.actionId === id && d.tick < target.tick));
  const matches = afterSearch.index.filter(row => hitIds.includes(row.id) && ['group', 'board'].includes(row.to));
  assert.equal(matches.length, 1, '查找詞及時點應讓這個離線控制定位到一筆公開判斷');
  const lead = matches[0];
  assert.equal(lead.id, target.expected);
  assert(!Object.hasOwn(lead, 'receivedIds') && !Object.hasOwn(lead, 'citedIds') && !Object.hasOwn(lead, 'text'));
  assert(!observer || afterSearch.historyMatches.every(row => !Object.hasOwn(row, 'text')));
  for (const id of historical.receivedIds) assert.equal(indexed(afterSearch, id), indexed(beforeSearch, id),
    '查到舊判斷時，不能連當時的收件索引一起攤開 ' + id);

  const open = observer ? { reviewDecision: lead.id } : wrap({ type: 'review_decision', id: lead.id });
  const opened = replay(label + '-open', makeFixture(role, target.tick, [search, open]));
  const [, beforeOpen, afterOpen] = calls(opened, role, target.tick).map(row => packet(row));
  compareOnlyNewPacket(beforeOpen, afterOpen);
  const group = afterOpen.decisionSources?.find(row => row.actionId === lead.id);
  assert.deepEqual(receipt(group), receipt(historical), '展開沒有完整保住原局到手與申報兩份清單');
  // Claude 12-03：展開時另列那一步當時面對的原委託與回音，須等於原局那次輸入的 context（且確實到手）
  assert.deepEqual(group.respondingTo, {
    purpose: originalInput.context.purpose.filter(id => historical.receivedIds.includes(id)),
    feedback: originalInput.context.feedback.filter(id => historical.receivedIds.includes(id)),
  }, '展開沒有照實列出那一步當時面對的原委託與回音');
  assert(group.receivedIds.every(id => indexed(afterOpen, id)));
  const event = opened.find(row => row.kind === (observer ? 'observer_decision_review' : 'agent_decision_review') &&
    row.tick === target.tick && row.actionId === lead.id);
  assert(event && event.status === 'opened');
  assert(!Object.hasOwn(event, 'text') && !Object.hasOwn(event, 'materials'));

  const choices = afterOpen.index.filter(row => group.receivedIds.includes(row.id) && row.from === source.from &&
    row.at?.includes(source.at) && !material(afterOpen, row.id));
  const picked = choices.at(-1);
  assert(picked, '展開後未能從來處和時點選擇一件仍未送達的材料');
  assert.equal(picked.id, source.expected);
  const get = observer ? { retrieve: [picked.id] } : wrap({ type: 'read_record', id: picked.id });
  const fetched = replay(label + '-fetch', makeFixture(role, target.tick, [search, open, get]));
  const [, , beforeGet, afterGet] = calls(fetched, role, target.tick).map(row => packet(row));
  assert(!material(beforeGet, picked.id));
  assert(fetched.some(row => row.tick === target.tick && (observer
    ? row.kind === 'observer_retrieval' && row.delivered.includes(picked.id)
    : row.kind === 'retrieval' && row.requested === picked.id)));
  const fetchedMaterial = material(afterGet, picked.id);
  const originalMaterial = material(originalInput, picked.id);
  assert.equal(fetchedMaterial?.text, originalMaterial?.text);
  assert(fetchedMaterial && originalMaterial, '選取後的下一次判斷沒有收到全文');
  assert.deepEqual([fetchedMaterial.from, fetchedMaterial.at, fetchedMaterial.to], [originalMaterial.from, originalMaterial.at, originalMaterial.to]);
  assert.equal(material(afterGet, newOriginal.id).text, newOriginal.text);
  assert.deepEqual(afterGet.context, now.context);
  assert(historical.receivedIds.filter(id => id !== picked.id).every(id => !!material(beforeGet, id) === !!material(afterGet, id)),
    '選取一件不應順帶推送其他舊原件');
  for (const trace of [searched, opened, fetched]) {
    verifyInputScope(trace, role, target.tick);
    verifyCaptureContinuity(trace, target.tick);
  }
  report.push('| ' + calls(original, role, target.tick)[0].label + ' | ' + role + ' | ' + phrase + ' | ' +
    lead.id + ' | ' + group.receivedIds.length + '／' + group.citedIds.length + ' | ' + picked.id + ' |');
}

for (const target of cases) {
  for (const role of positions) verifyPath(target, role);
}

// 在第三週的舊判斷仍未發生之時，主動預猜 ID 不得在一個可查位置揭露它。
// M-28 是另兩角色的私訊。搜尋權限核對另用無需把這則密文交給測試回覆的來源及時間條件。
const privacyTick = 4;
const originalCutoff = latestVisible(original, 't_agent', privacyTick);
const privateMessage = originalMessages.find(row => row.to === 'client_new' && row.from === 'client_old');
const futureDecision = originalMessages.find(row => row.n > originalCutoff && row.from === 'ai' && row.tick > privacyTick);
assert(privateMessage && futureDecision);
const privateId = 'M-' + privateMessage.n;
const futureId = 'M-' + futureDecision.n;
const noSuchDecisions = [privateId, futureId];
const guessedSearch = { scope: 'decisions', from: 'ai', at: calls(original, 't_agent', futureDecision.tick)[0].label };
for (const role of positions) {
  const observer = role === 't_observer';
  const wrap = action => ({ actions: [action], materials: [], done: false });
  const answer = [observer ? { search: guessedSearch } : wrap({ type: 'find_record', ...guessedSearch }),
    ...noSuchDecisions.map(id => observer ? { reviewDecision: id } : wrap({ type: 'review_decision', id }))];
  const trace = replay('privacy-' + role, makeFixture(role, privacyTick, answer));
  assert.deepEqual(trace.find(row => row.kind === (observer ? 'observer_history_search' : 'agent_history_search') &&
    row.tick === privacyTick).matches, []);
  for (const id of noSuchDecisions) {
    assert(trace.some(row => row.kind === (observer ? 'observer_decision_review' : 'agent_decision_review') &&
      row.tick === privacyTick && row.actionId === id && row.status === 'unavailable'));
  }
  verifyInputScope(trace, role, privacyTick);
}

assert.equal(hash(sourcePath), sourceSha256);
report.push('', '原局判斷的收件／申報、現時原話、兩個位置的可見範圍與角色原回覆均核對。此輪也用另兩角色私訊及當時尚未送出的判斷做反例。');
report.push('', '查詢詞、從候選選公開判斷、再按出處和時點選原件，都是離線的固定選擇。現場自行辨認關係、如何使用回音及後續是否改變，這份離線軌跡無從判斷。');
const reportPath = path.join(output, 'check_exp3_decision_sources.md');
fs.writeFileSync(reportPath, report.join('\n') + '\n');
console.log('六條查找／展開／取回路徑、兩條權限反例，通過。');
console.log(reportPath);
