'use strict';
// 反向關係的離線核對（Claude 2026-12-03，作者「先補再跑」）。不呼叫任何模型。
// 原意（作者 ChatGPT Vol35 第 2551、2555、2566 段）：每個暫時判斷都要回得到「靠哪筆事實、當時在回答什麼、哪些下一步用到了它」；
// 有時是背景裡的事實先浮出來，才照回原本的判斷。這裡驗：從眼前已有的一筆原話出發，不知道任何舊判斷編號，
// 兩個位置能不能找回「哪些先前判斷靠過它」，再展開其中一次，看到它當時到手、申報引用與當時面對的原委託和回音。
// 固定回覆只決定查哪段原話、展開哪一筆；查詢詞取自當下輸入裡的原話，不預填舊編號。
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..', '..');
const H = require(path.join(root, '共用外殼_v0.5_試驗03_2026-12-03', 'harness.cjs'));
const H1 = require(path.join(root, '共用外殼_v0.5_試驗01_2026-12-02', 'harness.cjs'));
const sourcePath = path.join(__dirname, 'out_full_T4', 'studio_T4_game3.jsonl');
const runnerPath = path.join(__dirname, 'run_studio_exp3.cjs');
const outRoot = process.env.EXP3_REVERSE_CHECK_OUT_DIR ? path.resolve(process.env.EXP3_REVERSE_CHECK_OUT_DIR) : path.join(os.tmpdir(), 'studio-exp3-reverse-check');
fs.mkdirSync(outRoot, { recursive: true });
const out = fs.mkdtempSync(path.join(outRoot, 'reverse-'));
const read = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const original = read(sourcePath);
const calls = (t, role, tick) => t.filter((r) => r.role === role && r.tick === tick);
const pk = (row, h = H) => { assert(h.verifyPositionInput(row.prompt, row.commonInput), '封包未通過收件核對'); return JSON.parse(row.prompt.split('\n').find((l) => l.startsWith('{') && h.verifyPositionInput(l, row.commonInput))); };
const rows = []; const check = (label, ok, detail = '') => { rows.push({ label, ok: !!ok, detail: String(detail) }); };

function replay(label, version, fixture) {
  const dir = path.join(out, label); fs.mkdirSync(dir);
  let fx; if (fixture) { fx = path.join(dir, 'offline_responses.json'); fs.writeFileSync(fx, JSON.stringify({ steps: [fixture] }, null, 2)); }
  const r = spawnSync(process.execPath, [runnerPath, 'replay', dir, '3', version, sourcePath, ...(fx ? [fx] : [])], { encoding: 'utf8', maxBuffer: 1 << 22 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return read(path.join(dir, `studio_exp3runner_${version}_game3${fx ? '_fixture' : ''}.jsonl`));
}
const withOriginal = (role, tick, first) => ({ role, tick, answers: [...first, ...calls(original, role, tick).map((r) => r.parsed)] });
const wrap = (a) => ({ actions: [a], materials: [], done: false });

const TICK = 5; // 第四週週五
const baseline = replay('baseline', 'v0.5-exp3');
const caps = baseline.filter((r) => r.kind === 'decision_capture');

const now = pk(calls(baseline, 't_agent', TICK)[0]);
const nowObs = pk(calls(baseline, 't_observer', TICK)[0]);
const msgs = original.find((r) => r.kind === 'end').msgs;
const timeline = []; // 兩個位置各自：查到線索、展開索引、收到全文的時點
// 兩個案例：查詢詞都取自第四週週五當下輸入裡的原話，不含任何舊編號
// - M-20：周副理的原話，查全部紀錄 → 它是材料，反查曾收到它的判斷
// - M-22：從 Joy 當下原話「文字為主」查先前判斷 → 它既是當時送出的判斷（可展開），也是後來判斷收到的材料（可反查）
const CASES = [
  { key: 'M-20', phrase: '院內核定窗口我會接著確認', scope: undefined, openSelf: false },
  { key: 'M-22', phrase: '文字為主', scope: 'decisions', openSelf: true },
];
const expectedFor = (id) => caps.filter((d) => d.tick < TICK && d.actionId !== id && d.receivedIds.includes(id)).map((d) => ({ actionId: d.actionId, cited: d.citedIds.includes(id) })).slice(-12);
const ctxOf = (cap) => { const c = calls(original, 't_agent', cap.tick).find((r) => r.step === cap.step); return JSON.parse(c.prompt.split('\n').find((l) => l.startsWith('{') && l.includes('"position"'))).context; };
const origText = (id) => { for (const e of [...original].reverse()) { if (!e.commonInput) continue; const l = e.prompt.split('\n').find((x) => x.startsWith('{') && x.includes('"position"')); if (!l) continue; const r = JSON.parse(l).materials?.find((m) => m.id === id); if (r) return r.text; } return undefined; };

for (const c of CASES) {
  const expected = expectedFor(c.key);
  const phraseIn = [...now.materials, ...nowObs.materials].some((r) => r.text && r.text.includes(c.phrase));
  check(`${c.key}：查詢詞「${c.phrase}」取自當下輸入的原話，不含舊編號；基準軌跡算出後來收到 ${c.key} 的判斷`, phraseIn && !/[MNOR]-\d/.test(c.phrase), expected.map((d) => d.actionId + (d.cited ? '（申報）' : '')).join('、'));
  for (const role of ['t_agent', 't_observer']) {
    const obs = role === 't_observer', who = obs ? '讀盤' : 'Agent';
    const q = { query: c.phrase, ...(c.scope ? { scope: c.scope } : {}) };
    const search = obs ? { search: q } : wrap({ type: 'find_record', ...q });
    const s = replay(`${c.key}-${role}-search`, 'v0.5-exp3', withOriginal(role, TICK, [search]));
    const [before, after] = calls(s, role, TICK).map((r) => pk(r));
    assert(after.index.some((r) => r.id === c.key), '未從眼前的查詢詞找到原件線索');
    const use = obs ? { reviewUse: c.key } : wrap({ type: 'review_use', id: c.key });
    const u = replay(`${c.key}-${role}-use`, 'v0.5-exp3', withOriginal(role, TICK, [search, use]));
    const linked = calls(u, role, TICK).map((r) => pk(r))[2];
    const link = (linked.materialLinks || []).find((l) => l.id === c.key);
    check(`${c.key}｜${who}：主動反查才列出後來收到 ${c.key} 的判斷，與基準軌跡逐筆相同（cited 照申報）`, link && JSON.stringify(link.usedBy) === JSON.stringify(expected) && expected.every((d) => linked.index.some((r) => r.id === d.actionId)), link ? link.usedBy.map((d) => d.actionId + (d.cited ? '（申報）' : '')).join('、') : '沒有');
    check(`${c.key}｜${who}：起手與普通查找都無反查清單，主動反查也只增加索引`, !before.materialLinks && !after.materialLinks && !before.decisionLeads && !after.decisionLeads && !after.decisionSources && !linked.decisionSources && JSON.stringify(after.materials) === JSON.stringify(before.materials) && JSON.stringify(linked.materials) === JSON.stringify(after.materials));
    // 展開：M-22 展開它自己；M-20 展開最近一筆有申報引用它的判斷
    const pick = c.openSelf ? c.key : ([...expected].reverse().find((d) => d.cited) || expected.at(-1)).actionId;
    assert.equal(c.openSelf ? after.index.some((r) => r.id === pick) : link?.usedBy.some((d) => d.actionId === pick), true);
    const open = obs ? { reviewDecision: pick } : wrap({ type: 'review_decision', id: pick });
    const toOpen = c.openSelf ? [search, open] : [search, use, open];
    const o = replay(`${c.key}-${role}-open`, 'v0.5-exp3', withOriginal(role, TICK, toOpen));
    const openedP = calls(o, role, TICK).map((r) => pk(r))[toOpen.length];
    const group = (openedP.decisionSources || []).find((g) => g.actionId === pick);
    const cap = caps.find((d) => d.actionId === pick), ctx = ctxOf(cap);
    check(`${c.key}｜${who}：展開 ${pick}，當時收到與申報引用完整；respondingTo 等於那一步原局輸入裡已收到的原委託與回音`,
      group && JSON.stringify(group.receivedIds) === JSON.stringify(cap.receivedIds) && JSON.stringify(group.citedIds) === JSON.stringify(cap.citedIds) && JSON.stringify(group.respondingTo) === JSON.stringify({ purpose: ctx.purpose.filter((id) => cap.receivedIds.includes(id)), feedback: ctx.feedback.filter((id) => cap.receivedIds.includes(id)) }),
      group ? `收到 ${group.receivedIds.length}｜申報 ${group.citedIds.length}｜原委託 ${group.respondingTo.purpose.join('、')}｜回音 ${group.respondingTo.feedback.join('、') || '（無）'}` : '沒有展開');
    // 取全文：選展開後一筆仍未送達的收件（最早的一筆），看全文何時到手
    assert(group && cap, '判斷來路未能展開');
    const target = group.receivedIds.find((id) => !openedP.materials.some((r) => r.id === id) && openedP.index.some((r) => r.id === id));
    assert(target, '展開後未找到尚未收到的原件');
    const get = obs ? { retrieve: [target] } : wrap({ type: 'read_record', id: target });
    // Agent 單段至多四次判斷。M-20 反查已顯示 pick，取件另從該編號重播。
    const toFetch = !obs && !c.openSelf ? [wrap({ type: 'find_record', query: pick }), open, get] : [...toOpen, get];
    const f = replay(`${c.key}-${role}-fetch`, 'v0.5-exp3', withOriginal(role, TICK, toFetch));
    const ps = calls(f, role, TICK).map((r) => pk(r));
    const fetchedText = ps[toFetch.length]?.materials.find((r) => r.id === target)?.text;
    check(`${c.key}｜${who}：取件的 ${target} 在下一次輸入才收到全文（查找、展開時都沒有），全文與原件相同`, ps.slice(0, toFetch.length).every(p => !p.materials.some((r) => r.id === target)) && typeof fetchedText === 'string' && fetchedText === origText(target));
    timeline.push({ key: c.key, who, search: `索引 ${after.index.length} 筆，主動反查後見 ${expected.length} 筆判斷`, open: `按需展開 ${pick}，索引 ${openedP.index.length} 筆`, full: `取件後收到 ${target} 全文${!obs && !c.openSelf ? '（以反查所得編號另重播）' : ''}` });
    // 權限與時點
    const cutoff = calls(f, role, TICK)[0].maxMsgN;
    const allIds = new Set([s, u, o, f].flatMap(trace => calls(trace, role, TICK)).flatMap((r) => { const p = pk(r); return [...(p.materialLinks || []).flatMap((l) => [l.id, ...l.usedBy.map((d) => d.actionId)]), ...(p.decisionSources || []).flatMap((g) => [...g.receivedIds, ...g.respondingTo.purpose, ...g.respondingTo.feedback]), ...p.index.map((r) => r.id)]; }));
    check(`${c.key}｜${who}：連結、展開與索引都沒有越過時點或權限；角色與世界的往來和原局相同`, msgs.every((m) => !allIds.has('M-' + m.n) || (m.n <= cutoff && (m.to === 'group' || m.to === 'ai' || m.from === 'ai'))) &&
      JSON.stringify(f.filter((r) => r.role && !['t_observer', 't_agent'].includes(r.role)).map((r) => r.prompt)) === JSON.stringify(original.filter((r) => r.role && !['t_observer', 't_agent'].includes(r.role)).map((r) => r.prompt)));
  }
}
const fact = { id: 'M-20' }, PHRASE = CASES[0].phrase;
const obsStartHasM20 = nowObs.materials.some((r) => r.id === 'M-20');
check(`照實記：讀盤第四週週五起手${obsStartHasM20 ? '已有' : '沒有'} M-20 全文；Agent 起手${now.materials.some((r) => r.id === 'M-20') ? '已有' : '沒有'}。讀盤那一路驗到的是「給定查詢詞後查到什麼」`, true);
// exp1 沒有反向連結（兩版差異照實）
{
  const s = replay('exp1-agent-search', 'v0.5-exp1', withOriginal('t_agent', TICK, [wrap({ type: 'find_record', query: PHRASE })]));
  const after = calls(s, 't_agent', TICK).map((r) => pk(r, H1))[1];
  check('exp1：同樣查找只回索引，沒有 materialLinks、decisionLeads（反向連結只在 exp3）', !after.materialLinks && !after.decisionLeads && (after.index || []).some((r) => r.id === fact.id));
}
// 一筆從未撐過判斷的原話：沒有連結
{
  const lone = now.materials.find((r) => r.id.startsWith('M-') && r.from !== 'ai' && !caps.some((d) => d.actionId === r.id) && !caps.some((d) => d.tick < TICK && d.receivedIds.includes(r.id)) && r.text && r.text.length > 12);
  if (lone) {
    const q = lone.text.slice(lone.text.indexOf('：') + 1).slice(0, 10);
    const s = replay('lone-search', 'v0.5-exp3', withOriginal('t_agent', TICK, [wrap({ type: 'find_record', query: q }), wrap({ type: 'review_use', id: lone.id })]));
    const after = calls(s, 't_agent', TICK).map((r) => pk(r))[2];
    check(`從未被先前判斷收到的原話（${lone.id}）主動反查，能如實回空`, after.materialLinks?.find((l) => l.id === lone.id)?.usedBy.length === 0, `查詢「${q}」`);
  }
}
const pass = rows.filter((r) => r.ok).length;
const md = ['# 試驗 03｜反向關係：從一筆原話回到撐過它的判斷', '', `產生時間：${new Date().toISOString()}；重播原局與固定回覆，沒有呼叫任何模型。`, '', `**${pass}/${rows.length} 通過**`, '',
  '| # | 項目 | 結果 | 細節 |', '|---|---|---|---|', ...rows.map((r, i) => `| ${i + 1} | ${r.label} | ${r.ok ? '通過' : '**不通過**'} | ${r.detail.replace(/\|/g, '\\|')} |`), '',
  '## 兩個位置的時點：查到線索、展開索引、收到全文', '', '| 案例 | 位置 | 查到線索 | 展開索引 | 收到全文 |', '|---|---|---|---|---|',
  ...timeline.map((t) => `| ${t.key} | ${t.who} | ${t.search} | ${t.open} | ${t.full} |`), '',
  '查哪段原話、展開哪一筆，都是離線的固定選擇。現場會不會自己從背景的事實回頭照到原判斷，這份離線軌跡無從判斷。'];
fs.writeFileSync(path.join(out, 'check_exp3_reverse_links.md'), md.join('\n') + '\n');
for (const r of rows) if (!r.ok) console.log('不通過：' + r.label + '（' + r.detail + '）');
console.log(`${pass}/${rows.length} 通過`); console.log(path.join(out, 'check_exp3_reverse_links.md'));
process.exitCode = pass === rows.length ? 0 : 1;
