'use strict';
// 試驗 03 接線副本的離線核對（Astra 12-03 提示，含同日第二輪修正）。不呼叫任何模型。
// 一、重播：照工作室第 3 局原軌跡回放每次回答，核對執行器實際組出的讀盤與 Agent 輸入（v0.4、exp1、exp3）。
// 二、固定讀盤回覆：第三週週五換上固定回覆（exp1、exp3）；再加第四週週五循原件取回 O-3-1 與 O-2-5。
// 三、fake 情境並排：有根據地等待但沒發言（wait）、等待後只做一次落空的取件（miss），下一輪讀盤各自看見什麼。
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const H = { 'v0.4': require(path.join(ROOT, '共用外殼_v0.4_2026-11-29', 'harness.cjs')), 'v0.5-exp1': require(path.join(ROOT, '共用外殼_v0.5_試驗01_2026-12-02', 'harness.cjs')), 'v0.5-exp3': require(path.join(ROOT, '共用外殼_v0.5_試驗03_2026-12-03', 'harness.cjs')) };
const TRACE = path.join(__dirname, 'out_full_T4', 'studio_T4_game3.jsonl');
const FIX = path.join(__dirname, 'fixture_exp3_week3_friday.json');
const FIX2 = path.join(__dirname, 'fixture_exp3_friday_then_week4.json');
const isolatedOut = process.env.EXP3_CHECK_OUT_DIR;
const OUT = isolatedOut ? path.resolve(isolatedOut) : fs.mkdtempSync(path.join(os.tmpdir(), 'studio-exp3-regression-'));
const REPORT = path.join(OUT, '試驗03接線_離線回歸結果_2026-12-03.md');
const rows = []; const check = (label, ok, detail = '') => rows.push({ label, ok: !!ok, detail: String(detail) });
const R = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const runner = path.join(__dirname, 'run_studio_exp3.cjs');
const spawn = (args, env = {}) => { const r = spawnSync(process.execPath, [runner, ...args], { encoding: 'utf8', env: { ...process.env, ...env } }); if (r.status !== 0) { console.log(r.stdout, r.stderr); process.exit(1); } };
const run = (v, fx) => {
  spawn(['replay', OUT, '3', v, TRACE, ...(fx ? [fx] : [])]);
  const f = path.join(OUT, `studio_exp3runner_${v}_game3${fx ? '_fixture' : ''}.jsonl`);
  const L0 = R(f); if (fx) fs.renameSync(f, f.replace('_fixture', '_' + path.basename(fx, '.json'))); return L0;
};
const runFake = (scenario) => { const game = 'fake' + (scenario ? '_' + scenario : ''); spawn(['fake', OUT, game, 'v0.5-exp3'], scenario ? { FAKE_SCENARIO: scenario } : {}); return R(path.join(OUT, `studio_exp3runner_v0.5-exp3_game${game}.jsonl`)); };
const ORIG = R(TRACE);
const L = { 'v0.4': run('v0.4'), 'v0.5-exp1': run('v0.5-exp1'), 'v0.5-exp3': run('v0.5-exp3') };
const F = { 'v0.5-exp1': run('v0.5-exp1', FIX), 'v0.5-exp3': run('v0.5-exp3', FIX) };
const F2 = { 'v0.5-exp1': run('v0.5-exp1', FIX2), 'v0.5-exp3': run('v0.5-exp3', FIX2) };
const ids = (a) => a.map((r) => r.id);
const packetOf = (e, v) => JSON.parse(e.prompt.split('\n').find((l) => l.startsWith('{') && H[v].verifyPositionInput(l, e.commonInput)) || 'null');
const calls = (Lg, role, tick) => Lg.filter((e) => e.role === role && e.tick === tick);
const board = (Lg, tick) => Lg.find((e) => e.kind === 'board' && e.tick === tick);
const endOf = (Lg) => Lg.find((e) => e.kind === 'end');
const cap = (Lg) => Lg.filter((e) => e.kind === 'decision_capture');
const left = (Lg) => Lg.find((e) => e.kind === 'replay_leftover').leftover;
const missing = (Lg) => Lg.some((e) => e.kind === 'replay_missing');
const oldReadingId = 'O-0-3';
const archiveTick = 5;
const oldReadingSearch = { query: '團隊是否採用他的續行意見', from: 'observer', at: '第一週週五' };
const privateSearch = { query: 'M-28', from: 'client_old' };
const ARCHIVE = (() => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-exp3-check-'));
  const fixtureFile = path.join(directory, 'archive_lookup.json');
  const latestAgent = JSON.parse(calls(ORIG, 't_agent', archiveTick)[0].raw);
  const steps = [
    { tick: archiveTick, answers: [
      { search: oldReadingSearch },
      { retrieve: [oldReadingId] },
      { search: { query: 'M-3', from: 'ai', at: '第一週週五' } },
      { findings: [] },
    ] },
    { tick: archiveTick, role: 't_agent', answers: [
      { actions: [{ type: 'find_record', ...oldReadingSearch }, { type: 'find_record', ...privateSearch }], done: false },
      { actions: [{ type: 'read_record', id: oldReadingId }], done: false },
      latestAgent,
    ] },
  ];
  try {
    fs.writeFileSync(fixtureFile, JSON.stringify({ steps }), 'utf8');
    const control = run('v0.5-exp1', fixtureFile);
    steps[0].answers.splice(3, 0, { reviewDecision: 'M-3' });
    fs.writeFileSync(fixtureFile, JSON.stringify({ steps }), 'utf8');
    return { 'v0.5-exp1': control, 'v0.5-exp3': run('v0.5-exp3', fixtureFile) };
  } finally {
    if (fs.existsSync(fixtureFile)) fs.unlinkSync(fixtureFile);
    fs.rmdirSync(directory);
  }
})();

// ── 一、重播可信 ──
{
  const ob = ORIG.filter((e) => e.kind === 'board'), b4 = L['v0.4'].filter((e) => e.kind === 'board');
  const same = ob.length === b4.length && ob.every((b, i) => JSON.stringify([b.indexIds, b.deliveredIds, b.context]) === JSON.stringify([b4[i].indexIds, b4[i].deliveredIds, b4[i].context]));
  const msgsSame = JSON.stringify(endOf(ORIG).msgs) === JSON.stringify(endOf(L['v0.4']).msgs);
  const inputs = (Lg) => Lg.filter((e) => e.role).map((e) => [e.role, e.tick, e.step, e.prompt]);
  const promptsSame = JSON.stringify(inputs(ORIG)) === JSON.stringify(inputs(L['v0.4']));
  check('重播可信：用 v0.4、不加接線，盤面、全部訊息與所有位置的實際輸入，都和原局逐筆相同', same && msgsSame && promptsSame, `盤面 ${same}｜訊息 ${msgsSame}｜實際輸入 ${promptsSame}`);
  const okFix = (Lg, ticks) => !missing(Lg) && JSON.stringify(left(Lg)) === JSON.stringify(ticks.map((t) => ({ key: 't_observer@' + t, count: calls(ORIG, 't_observer', t).length })));
  check('重播剛好用完原局的每一個回答；換上固定讀盤回覆時，只剩下被換掉的那幾次讀盤原回答', Object.values(L).every((Lg) => !missing(Lg) && left(Lg).length === 0) && Object.values(F).every((Lg) => okFix(Lg, [3])) && Object.values(F2).every((Lg) => okFix(Lg, [3, 4])));
}
const E1 = L['v0.5-exp1'], E3 = L['v0.5-exp3'];
{
  const p = (Lg) => Lg.filter((e) => ['owner', 'designer', 'client_old', 'client_new', 'world'].includes(e.role)).map((e) => e.prompt);
  check('兩版給角色和世界的提示，與原局逐字相同（角色指示、可見範圍沒動）', JSON.stringify(p(E1)) === JSON.stringify(p(ORIG)) && JSON.stringify(p(E3)) === JSON.stringify(p(ORIG)));
  const a = (Lg, v) => Lg.filter((e) => e.role === 't_agent').map((e) => packetOf(e, v)?.guidance);
  check('兩版外殼給 Agent 的方向指引逐字相同，執行器的可選查找介面另計', JSON.stringify(a(E1, 'v0.5-exp1')) === JSON.stringify(a(E3, 'v0.5-exp3')));
}

// ── 二、週一的判斷與當時收件 ──
const m15 = cap(E3).find((d) => d.actionId === 'M-15');
check('週一（tick 2）助手實際送出 M-15：當時到手含 M-12 與 O-2-5；申報引用含 M-12、不含 O-2-5', m15 && m15.receivedIds.includes('M-12') && m15.receivedIds.includes('O-2-5') && m15.citedIds.includes('M-12') && !m15.citedIds.includes('O-2-5'), m15 && `到手 ${m15.receivedIds.join('、')}｜申報 ${m15.citedIds.join('、')}`);
{
  const agentCalls = E3.filter((e) => e.role === 't_agent');
  const ok = cap(E3).every((d) => { const c = agentCalls.find((e) => e.tick === d.tick && e.step === d.step); return c && JSON.stringify(ids(packetOf(c, 'v0.5-exp3').materials)) === JSON.stringify(d.receivedIds); });
  const handoffs = cap(E3).filter((d) => d.actionId.startsWith('N-')).length;
  check('每筆判斷記下的「當時到手」，都等於那一步 Agent 實際收到的輸入（發言與交接判斷都記）', ok && handoffs > 0, `${cap(E3).length} 筆，其中交接判斷 ${handoffs} 筆`);
  // 第 3 局沒有 read_record，另用 fake 局走「第 1 步取回 M-2、第 2 步才說話」
  const FK = runFake('');
  const fAgent = FK.filter((e) => e.role === 't_agent');
  const tr = FK.filter((e) => e.kind === 'retrieval');
  const fOk = tr.length > 0 && tr.every((r) => {
    const thisIn = ids(packetOf(fAgent.find((e) => e.tick === r.tick && e.step === r.step), 'v0.5-exp3').materials);
    const nextCap = cap(FK).find((x) => x.tick === r.tick && x.step === r.step + 1 && x.actionId);
    return !thisIn.includes(r.requested) && nextCap && nextCap.receivedIds.includes(r.requested) && !cap(FK).some((x) => x.tick === r.tick && x.step === r.step);
  });
  check('fake 局：取件那一步不形成判斷、也不算到手；取回的原件從下一步的判斷才算到手', fOk, `取件 ${tr.length} 次`);
  check('兩版記下的判斷與收件相同', JSON.stringify(cap(E1).map(({ t, ...d }) => d)) === JSON.stringify(cap(E3).map(({ t, ...d }) => d)));
}

// ── 三、有根據的等待 vs 取件落空（fake 情境並排）──
const W = runFake('wait'), M = runFake('miss');
const offeredAt = (Lg, t) => packetOf(calls(Lg, 't_observer', t)[0], 'v0.5-exp3');
const wObs = offeredAt(W, 2), mObs = offeredAt(M, 3);
const waitText = wObs.materials.find(r => r.id === wObs.previousHandoff)?.text;
const waitReceipt = cap(W).find(d => d.actionId === wObs.previousHandoff);
check('有根據地等待、沒有發言（wait，第二週）：下一輪仍收到這份正常交接，當時收件與申報留在軌跡',
  waitText?.includes('先等李經理') && !wObs.decisionLeads && !wObs.decisionSources && !wObs.materialLinks &&
  waitReceipt?.receivedIds.includes('M-1') && waitReceipt.citedIds.includes('M-1'),
  `普通交接 ${wObs.previousHandoff}｜軌跡收件 ${waitReceipt?.receivedIds.length}｜申報 ${waitReceipt?.citedIds.length}`);
const missLog = M.filter((e) => e.kind === 'retrieval_missed');
const missWait = cap(M).find(d => d.actionId === mObs.previousHandoff);
check('等待後只做一次落空的取件（miss，第三週）：落空照實記錄，下一輪仍收到等待的交接',
  missLog.length === 1 && missWait?.tick < missLog[0].tick && !cap(M).some(d => d.actionId === missLog[0].actionId) &&
  mObs.materials.find(r => r.id === mObs.previousHandoff)?.text.includes('先等李經理') && endOf(M).finalNote.includes('先等李經理'),
  `落空 ${missLog[0]?.actionId}（要 ${missLog[0]?.requested}）｜普通交接 ${mObs.previousHandoff}`);

// ── 四、第三週週五（tick 3），照原回答：未選用時 ──
const T = 3;
const obs = (Lg, v, t = T) => packetOf(calls(Lg, 't_observer', t)[0], v);
const ag = (Lg, v, t = T) => packetOf(calls(Lg, 't_agent', t)[0], v);
const o1 = obs(E1, 'v0.5-exp1'), o3 = obs(E3, 'v0.5-exp3');
check('週五讀盤起手：兩版索引和起始全文相同，O-2-5 留待按需查取',
  JSON.stringify(ids(o1.index)) === JSON.stringify(ids(o3.index)) && JSON.stringify(ids(o1.materials)) === JSON.stringify(ids(o3.materials)) &&
  !ids(o3.index).includes('O-2-5') && !ids(o3.materials).includes('O-2-5'));
check('兩版讀盤起手只呈現正常交接和現時往來；M-15 的到手紀錄仍含 O-2-5',
  [o1, o3].every(p => !p.decisionLeads && !p.decisionSources && !p.materialLinks) && m15?.receivedIds.includes('O-2-5'),
  `正常的前段交接 ${o3.previousHandoff}`);
check('兩版讀盤都保留原來的證據分辨句；exp3 有獨立的查閱指引',
  [o1, o3].every(o => o.instructions.includes('辨認任務文字與實際資格、送達與是否採用、既有回報與新回音各自支持的範圍。')) &&
  o3.guidance.includes('原來做過的事、當時到手的材料') && !o1.guidance.includes('原來做過的事、當時到手的材料') &&
  o3.instructions.includes('reviewDecision') && o3.instructions.includes('reviewUse') &&
  !o1.instructions.includes('reviewDecision') && !o1.instructions.includes('reviewUse'));
check('未選用時：兩版週五 Agent 判斷前的全文相同，舊讀數 O-2-5 未自動進入索引或全文',
  JSON.stringify(ag(E1, 'v0.5-exp1').materials) === JSON.stringify(ag(E3, 'v0.5-exp3').materials) &&
  !ids(ag(E3, 'v0.5-exp3').index).includes('O-2-5') && !ids(ag(E3, 'v0.5-exp3').materials).includes('O-2-5'));
check('原局週五索引沒有 O-2-5（舊讀數原本已消失）', !board(ORIG, T).indexIds.includes('O-2-5'));
const sizes = (Lg) => Lg.filter((e) => e.kind === 'observer_frame').map((f) => ({ t: f.tick, old: f.retainedReadings.length, total: f.indexIds.length }));
{
  const frames = E3.filter((e) => e.kind === 'observer_frame');
  const ok = frames.every((f) => {
    const p = obs(E3, 'v0.5-exp3', f.tick);
    return f.indexIds.every(id => f.seedIds.includes(id)) &&
      !p.decisionLeads && !p.decisionSources && !p.materialLinks &&
      JSON.stringify(ids(p.index)) === JSON.stringify(f.indexIds);
  });
  check('所有起手索引均來自正常盤面，舊判斷和對帳筆數未預列', ok, sizes(E3).map((s) => `t${s.t}：自然留在索引的舊讀數 ${s.old}／起手總索引 ${s.total}`).join('｜'));
}

// ── 五、第三週週五，換上固定讀盤回覆；第四週循原件取回 ──
const origText = (Lg, v, id) => { for (const e of Lg) { if (!e.commonInput) continue; const p = packetOf(e, v); const r = p?.materials?.find((x) => x.id === id); if (r) return r; } return null; };
for (const v of ['v0.5-exp1', 'v0.5-exp3']) {
  const a = ag(F[v], v);
  const want = ['M-15', 'M-12', 'O-2-5', 'M-19', 'M-20'];
  check(`固定讀盤回覆（${v}）：週五同一份 Agent 判斷前輸入含 O-2-5、M-12、M-15 與李經理、周副理的公開原話 M-19、M-20，全文和原件相同`,
    want.every((id) => { const r = a.materials.find((x) => x.id === id); return r && r.text === origText(ORIG, 'v0.4', id)?.text; }) && H[v].verifyPositionInput(calls(F[v], 't_agent', T)[0].prompt, calls(F[v], 't_agent', T)[0].commonInput));
}
check('固定讀盤回覆下，兩版週五 Agent 判斷前的全文相同', JSON.stringify(ag(F['v0.5-exp1'], 'v0.5-exp1').materials) === JSON.stringify(ag(F['v0.5-exp3'], 'v0.5-exp3').materials));
{
  const retainedIds = ['O-3-1', 'O-2-5'];
  const weekFour = Object.entries(F2).map(([v, Lg]) => {
    const obsCalls = calls(Lg, 't_observer', 4);
    return {
      first: packetOf(obsCalls[0], v),
      after: packetOf(obsCalls[obsCalls.length - 1], v),
      retrieval: Lg.find((e) => e.kind === 'observer_retrieval' && e.tick === 4),
      previous: ag(Lg, v).materials,
      current: ag(Lg, v, 4).materials,
    };
  });
  check('第四週：兩版週五並讀後形成的 O-3-1 和它引用的 O-2-5，讀盤起手沒有自動送上',
    weekFour.every(({ first }) => !ids(first.materials).some((id) => retainedIds.includes(id))));
  check('第四週：兩版讀盤都可實際取回 O-3-1 和 O-2-5，全文與週五當時送到 Agent 的原件相同，保留來源',
    weekFour.every(({ after, retrieval, previous }) => retainedIds.every((id) => {
      const earliest = previous.find((r) => r.id === id), fetched = after.materials.find((r) => r.id === id);
      return retrieval?.delivered.includes(id) && earliest && fetched &&
        fetched.text === earliest.text && JSON.stringify(fetched.sources) === JSON.stringify(earliest.sources);
    })));
  check('第四週：O-3-1 和它所引用的 O-2-5 都可供取回，兩版 Agent 起手仍沒有整批收到舊原件',
    weekFour.every(({ after, current }) => after.materials.find((r) => r.id === 'O-3-1')?.sources.includes('O-2-5') &&
      !ids(current).some((id) => retainedIds.includes(id))));
}

// ── 六、較早的原件可循來路找回 ──
{
  const oldReading = origText(ORIG, 'v0.4', oldReadingId);
  const variants = ['v0.5-exp1', 'v0.5-exp3'];
  const packets = (Lg, v, role) => calls(Lg, role, archiveTick).map((e) => packetOf(e, v));
  const onHand = (p, id) => p?.materials.find((r) => r.id === id);
  const inIndex = (p, id) => p?.index.some((r) => r.id === id);
  const isOriginal = (row) => row && oldReading && row.text === oldReading.text &&
    JSON.stringify(row.sources) === JSON.stringify(oldReading.sources);
  const skipped = ['t_observer', 't_agent'].map((role) => ({ key: role + '@' + archiveTick, count: calls(ORIG, role, archiveTick).length }));
  check('第四週查找舊紀錄的重播只替換當段讀盤與 Agent 回答，其餘仍沿原跡',
    variants.every((v) => !missing(ARCHIVE[v]) && JSON.stringify(left(ARCHIVE[v])) === JSON.stringify(skipped)));
  check('兩版讀盤第四週起手沒有第一週 O-0-3，按來路查找後只見原索引，實際取回才收到原文與來源',
    variants.every((v) => {
      const [first, found, fetched] = packets(ARCHIVE[v], v, 't_observer');
      const match = found?.historyMatches?.find((r) => r.id === oldReadingId);
      return first?.canSearchHistory === true && !inIndex(first, oldReadingId) && !onHand(first, oldReadingId) &&
        match && !Object.hasOwn(match, 'text') && inIndex(found, oldReadingId) && !onHand(found, oldReadingId) &&
        isOriginal(onHand(fetched, oldReadingId));
    }));
  check('第四週找回第一週 M-3 後，只有 exp3 能選擇展開該次實際到手與申報引用；查找與展開只送索引',
    variants.every((v) => {
      const Lg = ARCHIVE[v];
      const [first, , before, found, opened] = packets(Lg, v, 't_observer');
      const source = cap(Lg).find((d) => d.actionId === 'M-3');
      const group = opened?.decisionSources?.find((d) => d.actionId === 'M-3');
      const relatedIds = v === 'v0.5-exp3' && group && source &&
        JSON.stringify(group.receivedIds) === JSON.stringify(source.receivedIds) &&
        JSON.stringify(group.citedIds) === JSON.stringify(source.citedIds) &&
        group.receivedIds.every(id => inIndex(opened, id)) &&
        JSON.stringify(opened.materials) === JSON.stringify(found.materials);
      return !first.decisionLeads && !found.decisionSources && !found.materialLinks &&
        found?.historyMatches?.some((r) => r.id === 'M-3' && !Object.hasOwn(r, 'text')) &&
        JSON.stringify(found.materials) === JSON.stringify(before?.materials) &&
        (v === 'v0.5-exp3' ? inIndex(found, 'M-3') && relatedIds : !group);
    }));
  check('兩版 Agent 第四週可自行查找並讀回第一週 O-0-3，搜尋結果只打開索引，原文下一次判斷才到手',
    variants.every((v) => {
      const [first, found, fetched] = packets(ARCHIVE[v], v, 't_agent');
      const lookups = ARCHIVE[v].filter((e) => e.kind === 'agent_history_search' && e.tick === archiveTick);
      return first && !inIndex(first, oldReadingId) && !onHand(first, oldReadingId) &&
        lookups.some((e) => e.matches.includes(oldReadingId)) && inIndex(found, oldReadingId) &&
        !onHand(found, oldReadingId) && isOriginal(onHand(fetched, oldReadingId));
    }));
  check('兩版 Agent 的歷史查找無法發現只發給周副理的 M-28，也不會把它加入索引或正文',
    variants.every((v) => {
      const lookups = ARCHIVE[v].filter((e) => e.kind === 'agent_history_search' && e.tick === archiveTick);
      return lookups.length === 2 && lookups[1].matches.length === 0 &&
        packets(ARCHIVE[v], v, 't_agent').every((p) => p && !inIndex(p, 'M-28') && !onHand(p, 'M-28'));
    }));
}

// ── 七、時點與權限 ──
{
  const fri = [o3, ag(E3, 'v0.5-exp3'), ag(F['v0.5-exp3'], 'v0.5-exp3')];
  const msgs = endOf(E3).msgs, notes = endOf(E3).privateNotes;
  const late = msgs.filter((m) => m.tick === T && m.to === 'group' && m.n > calls(E3, 't_agent', T)[0].maxMsgN).map((m) => 'M-' + m.n);
  const priv = msgs.filter((m) => m.n <= calls(E3, 't_agent', T)[0].maxMsgN && m.to !== 'group' && m.to !== 'ai' && m.from !== 'ai').map((m) => 'M-' + m.n);
  check('週五判斷前：先前的私人往來（不含助手）、同段晚到的公開訊息，都不在兩個位置的索引裡', fri.every((p) => [...late, ...priv].every((id) => !ids(p.index).includes(id))), `私訊 ${priv.join('、')}｜晚到 ${late.join('、')}`);
  const fullInputs = [E1, E3, ...Object.values(F), ...Object.values(F2), ...Object.values(ARCHIVE)]
    .flatMap(Lg => Lg.filter(e => e.role === 't_observer' || e.role === 't_agent'));
  check('只送給各角色的現場讀數未逐字出現在兩個位置的完整輸入',
    notes.length > 0 && fullInputs.every(({ prompt }) => notes.every(({ text }) => !prompt.includes(text))),
    `${notes.length} 則、${fullInputs.length} 份輸入`);
  const m28 = msgs.find((m) => m.n === 28);
  const next = [obs(E3, 'v0.5-exp3', 4), ag(E3, 'v0.5-exp3', 4), ...Object.entries(F2).map(([v, Lg]) => obs(Lg, v, 4))];
  check('李經理給周副理的私訊 M-28，到第四週仍不在讀盤與 Agent 的索引裡，也不在任何分組裡', m28 && m28.to === 'client_new' && next.every((p) => !ids(p.index).includes('M-28') && !(p.decisionSources || []).some((d) => d.receivedIds.includes('M-28'))));
}
const allReplays = [...Object.entries(L), ...Object.entries(F), ...Object.entries(F2), ...Object.entries(ARCHIVE)];
check('兩個位置的每一份輸入，都通過各自外殼的收件核對', [...allReplays, ['v0.5-exp3', W], ['v0.5-exp3', M]].every(([v, Lg]) =>
  Lg.filter((e) => e.role === 't_observer' || e.role === 't_agent').every((e) => H[v].verifyPositionInput(e.prompt, e.commonInput))));
check('整條傳遞沒有用到角色摘句或 replyTo', allReplays.every(([, Lg]) => !Lg.some((e) => e.prompt && /"(?:replyTo|replying_to_quote|feedbackContext)"\s*:/.test(e.prompt))));

// ── 輸出 ──
const pass = rows.filter((r) => r.ok).length;
const cell = (s) => String(s).replace(/\|/g, '\\|');
const where = (Lg, v, id) => { const o = obs(Lg, v), a = ag(Lg, v); return [ids(o.index).includes(id) ? '在' : '—', calls(Lg, 't_observer', T).some((c) => ids(packetOf(c, v).materials).includes(id)) ? '收到' : '—', ids(a.materials).includes(id) ? '收到' : '—']; };
const s4 = sizes(L['v0.4']), s3 = sizes(E3);
const md = ['# 試驗 03 判斷來路｜工作室第 3 局離線回歸', '', '重播原局回答與固定回覆，沒有呼叫任何模型。', '', `**${pass}/${rows.length} 通過**`, '',
  '兩版共用較早原件的查找與取件。exp3 的讀盤和 Agent 都可按需展開某次判斷的可見收件。兩版的讀盤操作說明恢復原先的證據分辨句。這些核對驗到取用、送達和可見範圍。自行分辨、生成及後續回音的作用仍待實際往來。', '',
  `外殼 SHA-256：${H['v0.5-exp3'].identity.sha256}。執行器 SHA-256：${E3[0].runnerSha256}。`, '',
  '| # | 項目 | 結果 | 細節 |', '|---|---|---|---|', ...rows.map((r, i) => `| ${i + 1} | ${r.label} | ${r.ok ? '通過' : '**不通過**'} | ${cell(r.detail).slice(0, 260)} |`),
  '', '## 週五（tick 3）三個欄位並排：在索引裡／讀盤收到全文／Agent 判斷前收到全文', '',
  '| 原件 | exp1 原回答 | exp3 原回答 | exp1 固定讀盤回覆 | exp3 固定讀盤回覆 |', '|---|---|---|---|---|',
  ...['O-2-5', 'M-12', 'M-15', 'M-19', 'M-20', 'M-28'].map((id) => `| ${id} | ${where(E1, 'v0.5-exp1', id).join('／')} | ${where(E3, 'v0.5-exp3', id).join('／')} | ${where(F['v0.5-exp1'], 'v0.5-exp1', id).join('／')} | ${where(F['v0.5-exp3'], 'v0.5-exp3', id).join('／')} |`),
  '', '## 有根據的等待及取件落空後的正常交接', '', '| 情境 | 上一段發生了什麼 | 下一輪讀盤收到什麼 |', '|---|---|---|',
  `| wait | 第二週沒有發言，留下交接「${cell(waitText || '')}」 | 正常交接 ${wObs.previousHandoff} 的全文 |`,
  `| miss | 第二週同上。第三週只取件 ${missLog[0]?.requested}，落空，沒有新判斷 | 仍是等待的交接 ${mObs.previousHandoff}。落空回執 ${missLog[0]?.actionId} 照實記在軌跡。 |`,
  '', '## 每回合的盤面大小（讀盤起手）', '', '| tick | v0.4 總索引 | exp1／exp3 總索引 | 其中留下的舊讀數 |', '|---|---|---|---|',
  ...s3.map((s, i) => `| ${s.t} | ${s4[i].total} | ${s.total} | ${s.old} |`)];
fs.writeFileSync(REPORT, md.join('\n') + '\n');
for (const r of rows) if (!r.ok) console.log('不通過：' + r.label + (r.detail ? `（${r.detail}）` : ''));
console.log(`${pass}/${rows.length} 通過`);
process.exitCode = pass === rows.length ? 0 : 1;
