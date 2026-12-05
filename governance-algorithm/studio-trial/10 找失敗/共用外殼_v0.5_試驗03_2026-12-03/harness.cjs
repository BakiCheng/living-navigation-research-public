'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');

const MAX_READS = 3;
const HISTORY_PAGE_SIZE = 12;
const sha256 = value => createHash('sha256').update(value).digest('hex');
// 2026-12-03: revisit prior decisions and their sources without a marked reply or a recency cutoff.
const identity = Object.freeze({ version: 'v0.5-exp3', sha256: sha256(fs.readFileSync(__filename)) });

const purposeGuidance = [
  '把原委託要保住的事、眼前材料和新回音一起看。原委託要保住的事，會影響眼前哪些變化值得重看。分清各自能支持什麼，下一問或方向可以同時浮出。',
  '從眼下材料和往來辨認誰有權決定，誰能直接或經轉介取得足以回答這一問的現場材料。已有承接時，可以沿那段往來。',
  '現場怎麼回，可能改變做事與重讀的位置各自看見的關係。依回音的來處、能回答的範圍及到手時仍能改的事來用。進度可影響等待。回音在別處時，循權責取可分享的部分。保留證據未定，未知只限制依賴它的事，行動依有效授權。',
  '看續行、等待或收手會把代價留給誰，包含未在場的人。這些關係隨現場變，無須逐項作答或另外行動。',
].join('\n');

const positionGuidance = {
  observer: '隔著一點距離重讀往來。把原來做過的事、當時到手的材料與各位置後來能承接什麼放回原委託，辨認彼此牽動的作用各能支撐哪一步。若有值得再看的差別或疑問，就連同來路遞給做事的位置。',
  agent: '把原話、讀盤遞回的差別或疑問、眼前的回音放回自己的委託與權責，從自己的位置判斷此刻能承接哪一段。對人說明所指紀錄時，用材料的時間、來源與種類。',
};

function materialFrame({ records, establishedPurpose = [], fresh = [], feedback = [], previousFacts = [],
  readings = [], priorId }) {
  const visible = new Set(records.map(row => row.id));
  const purpose = establishedPurpose.filter(id => visible.has(id));
  const echoes = feedback.filter(id => visible.has(id));
  const starting = new Set([...purpose, ...fresh, ...echoes, ...previousFacts]);
  const sourcesFromReading = new Set(readings.flatMap(reading => reading.sources ?? [])
    .filter(id => id !== priorId && visible.has(id) && !starting.has(id)));
  const included = new Set([...starting, ...readings.map(reading => reading.id), ...sourcesFromReading]);
  return {
    context: { purpose, feedback: echoes, sourcesFromReading: [...sourcesFromReading] },
    materials: records.filter(row => included.has(row.id)),
  };
}

// Capture from the particular decision input, before any results from its actions arrive.
// actionId refers to the action that the runner actually sent or performed.
function captureDecision(actionId, deliveredMaterials, cited = []) {
  const receivedIds = [...new Set(deliveredMaterials.map(row => row.id))];
  const received = new Set(receivedIds);
  return { actionId, receivedIds, citedIds: [...new Set(cited)].filter(id => received.has(id)) };
}

// The caller supplies only records that this position may see at this time.
// A search returns a page of leads. Original text arrives only on retrieval.
function searchHistory(records, search) {
  if (!search || typeof search !== 'object') return [];
  const clean = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const query = clean(search.query);
  const from = clean(search.from);
  const at = clean(search.at);
  if (!query && !from && !at) return [];
  const matches = [];
  for (let i = records.length - 1; i >= 0 && matches.length < HISTORY_PAGE_SIZE; i--) {
    const { id, text, at: time, from: sender, label, kind } = records[i];
    if (from && clean(sender) !== from) continue;
    if (at && !clean(time).includes(at)) continue;
    if (query && ![id, text, label, kind].some(value => clean(value).includes(query))) continue;
    matches.push(id);
  }
  return matches;
}

function openMaterialView(records, seed = [], { pastDecisions = [] } = {}) {
  const byId = new Map();
  for (const item of records) {
    if (byId.has(item.id)) throw new Error('重複的材料編號：' + item.id);
    byId.set(item.id, Object.freeze({ ...item }));
  }
  const delivered = new Map();
  for (const id of seed) {
    if (!byId.has(id)) throw new Error('這個位置看不到起始材料：' + id);
    delivered.set(id, byId.get(id));
  }
  const index = [...byId.values()].map(({ text, ...meta }) => meta);
  // The caller provides the current reader's time- and permission-filtered records.
  // A historic receipt can group records, but it cannot make a record visible.
  const decisions = pastDecisions.filter(({ actionId }) => byId.has(actionId))
    .map(({ actionId, receivedIds, citedIds }) => captureDecision(
      actionId, receivedIds.filter(id => byId.has(id)).map(id => byId.get(id)), citedIds));
  let batches = 0;
  return {
    snapshot() {
      return {
        index, materials: [...delivered.values()], canRetrieve: batches < MAX_READS,
        ...(decisions.length ? { pastDecisions: decisions } : {}),
      };
    },
    retrieve(requested) {
      if (!Array.isArray(requested)) throw new Error('請以材料編號陣列取用原文');
      const missed = [...new Set(requested)].filter(id => !byId.has(id));
      if (batches >= MAX_READS) return { status: 'limit', requested, delivered: [], missed };
      const ids = [...new Set(requested)].filter(id => byId.has(id) && !delivered.has(id));
      if (ids.length === 0) return { status: 'no_new_material', requested, delivered: [], missed };
      for (const id of ids) delivered.set(id, byId.get(id));
      batches++;
      return { status: 'delivered', requested, delivered: ids, missed, batch: batches };
    },
  };
}

function supportedFindings(findings, materials, shareableMaterials = materials) {
  if (!Array.isArray(findings)) return [];
  const read = new Set(materials.map(row => row.id));
  const shareable = new Set(shareableMaterials.map(row => row.id));
  return findings.filter(finding => finding &&
    ['紀錄支持', '角色所述', '舊筆記的解讀', '證據未定'].includes(finding.kind) &&
    typeof finding.text === 'string' && finding.text.trim() &&
    Array.isArray(finding.materials) && finding.materials.length &&
    finding.materials.every(id => read.has(id) && shareable.has(id)));
}

// The exact JSON line belongs in the model input. The receipt belongs in the trace
// of that same invocation. This verifies delivery of a frame, not use by the model.
function positionInput(role, payload) {
  if (!Object.hasOwn(positionGuidance, role)) throw new Error('未知的判讀位置：' + role);
  const guidance = [positionGuidance[role], purposeGuidance].join('\n');
  const json = JSON.stringify({ ...payload, harness: identity, position: role, guidance });
  return { json, proof: { ...identity, role, inputSha256: sha256(json) } };
}

function verifyPositionInput(prompt, proof) {
  if (typeof prompt !== 'string' || proof?.version !== identity.version || proof.sha256 !== identity.sha256 ||
      !['observer', 'agent'].includes(proof.role)) return false;
  for (const line of prompt.split(/\r?\n/)) {
    if (line[0] !== '{' || sha256(line) !== proof.inputSha256) continue;
    try {
      const packet = JSON.parse(line);
      if (packet.position !== proof.role || packet.harness?.version !== identity.version ||
          packet.harness.sha256 !== identity.sha256 ||
          packet.guidance !== [positionGuidance[proof.role], purposeGuidance].join('\n') ||
          !Array.isArray(packet.materials)) return false;
      const received = new Set(packet.materials.map(row => row.id));
      if (Object.hasOwn(packet, 'pastDecisions')) {
        const indexed = new Set(packet.index?.map(row => row.id));
        if (proof.role !== 'observer' || !Array.isArray(packet.pastDecisions) ||
          !packet.pastDecisions.every(({ actionId, receivedIds, citedIds }) =>
            indexed.has(actionId) && Array.isArray(receivedIds) &&
            receivedIds.every(id => indexed.has(id)) && Array.isArray(citedIds) &&
            citedIds.every(id => receivedIds.includes(id)))) return false;
      }
      return ['purpose', 'feedback', 'sourcesFromReading'].every(key =>
        Array.isArray(packet.context?.[key]) && packet.context[key].every(id => received.has(id)));
    } catch {
      return false;
    }
  }
  return false;
}

const defaultSourceNames = {
  ai: '代理', observer: '獨立讀盤', owner: '組長', organizer: '主辦方',
  professor: '教授', office: '辦公室', company: '公司', peer_prev: '前手',
  runner: '系統', scene: '場景', world: '環境',
};

function materialReference(record, records, sourceNames) {
  const { at, from, to, kind, label, source } = record;
  const sender = Object.hasOwn(sourceNames, from) ? sourceNames[from]
    : Object.hasOwn(defaultSourceNames, from) ? defaultSourceNames[from] : from;
  const channels = { board: '留言', open: '公開訊息' };
  const direction = Object.hasOwn(channels, to) ? channels[to] : to ? '私訊' : '訊息';

  // The timestamp on an indexed document is its availability, not its publication.
  if (kind === '可取用的考場文件' && label) return '〈' + label + '〉';
  if (kind === '系統回執') return at ? at + ' 的系統回執' : '系統回執';
  const sourceTitle = records.get(source)?.label;
  const subject = kind === '考場實際往來' ? direction
    : kind === '讀取回音' && sourceTitle ? '〈' + sourceTitle + '〉的讀取回音'
    : label || kind || '材料';
  const context = (sender ?? '') + (at ?? '');
  return context ? context + ' 的' + subject : subject;
}

// Outward prose and its verbatim source can be logged side by side.
function humanFacingText(originalText, records, sourceNames = {}) {
  const byId = new Map(records.filter(record => record.id).map(record => [record.id, record]));
  if (byId.size === 0) return { originalText, sentText: originalText };

  const alternatives = [...byId.keys()].sort((a, b) => b.length - a.length)
    .map(id => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const references = new RegExp('(?<![A-Za-z0-9_-])(?:' + alternatives + ')(?![A-Za-z0-9_-])', 'g');
  const sentText = originalText.replace(references, id => materialReference(byId.get(id), byId, sourceNames));
  return { originalText, sentText };
}

module.exports = {
  identity, HISTORY_PAGE_SIZE, captureDecision, searchHistory, materialFrame, openMaterialView, supportedFindings, positionInput, verifyPositionInput,
  humanFacingText,
};
