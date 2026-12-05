'use strict';

const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'word' });
const clean = value => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
const recordId = /^[a-z]+-\d+(?:-\d+)*$/i;

function namedSlot(value, times) {
  if (!value) return null;
  const exact = times.indexOf(value);
  if (exact >= 0) return exact;
  const prefixes = times.flatMap((time, i) =>
    time.startsWith(value) && /^[\s([{、,–—]/u.test(time.slice(value.length)) ? [i] : []);
  if (prefixes.length > 1) return null;
  return prefixes[0];
}

function timeSelection(at, times) {
  if (!at) return { allows: () => true };
  const literal = time => time.includes(at);
  if (times.some(literal)) return { allows: literal };

  const rangeJoin = /直到|至|到|~/u;
  const nearby = at.match(/^(.+?)\s*前後(?:\s*[,、;:]\s*.*)?$/u);
  if (nearby) {
    const slot = namedSlot(nearby[1].trim(), times);
    if (slot === null || (slot === undefined && rangeJoin.test(nearby[1]))) return { status: 'unsupported_time' };
    if (slot === undefined) return { status: 'unobserved_time' };
    return { allows: time => times.includes(time) && Math.abs(times.indexOf(time) - slot) <= 1 };
  }
  const separators = [...at.matchAll(/直到|至|到|~/gu)];
  if (at.includes('前後')) return { status: 'unsupported_time' };
  if (!separators.length) return { status: 'unobserved_time' };
  const ranges = separators.map(separator => {
    const left = at.slice(0, separator.index).trim();
    const right = at.slice(separator.index + separator[0].length).trim();
    const fromLabel = namedSlot(left, times);
    const qualifier = fromLabel === undefined && left.match(/(?:回覆)?後$/u);
    const start = qualifier ? namedSlot(left.slice(0, qualifier.index).trim(), times) : fromLabel;
    return { start, end: namedSlot(right, times), after: Boolean(qualifier), left, right };
  });
  const known = ranges.filter(({ start, end }) => Number.isInteger(start) && Number.isInteger(end));
  if (known.length !== 1) {
    const hasMissingSlot = ranges.some(({ start, end, left, right }) =>
      (Number.isInteger(start) && end === undefined && !rangeJoin.test(right)) ||
      (start === undefined && Number.isInteger(end) && !rangeJoin.test(left)));
    return { status: !known.length && hasMissingSlot ? 'unobserved_time' : 'unsupported_time' };
  }
  const { start, end, after } = known[0];
  if (start > end) return { status: 'unsupported_time' };
  // Slot labels cannot establish whether a record in the starting slot followed its boundary.
  return {
    allows(time) {
      const index = times.indexOf(time);
      return index >= start && index <= end;
    },
    boundary: after ? start : undefined,
  };
}

function relatedRecords(records, query, pageSize) {
  const words = [...segmenter.segment(query.replace(/\b[a-z]+-\d+(?:-\d+)*/gi, ' '))]
    .filter(({ segment, isWordLike }) => isWordLike && /[\p{L}]/u.test(segment) && segment.length > 1)
    .map(({ segment }) => segment);
  const terms = [...new Set(words)];
  if (terms.length < 3) return [];

  // Use the record body rather than its sender and timestamp header for related matches.
  const candidates = records.map(record => ({
    record,
    body: clean(record.text).replace(/^\[[^\]]+\][^:]*:/, ''),
  }));
  const weights = new Map(terms.map(term => [
    term, 1 + Math.log((candidates.length + 1) / (1 + candidates.filter(item => item.body.includes(term)).length)),
  ]));
  return candidates.map(({ record, body }, order) => {
    const matched = terms.filter(term => body.includes(term));
    const score = matched.reduce((sum, term) => sum + weights.get(term), 0);
    return { id: record.id, score, order, count: matched.length };
  }).filter(item => item.count >= 2)
    .sort((a, b) => b.score - a.score || b.order - a.order)
    .slice(0, pageSize).map(item => item.id);
}

function matchRecords(records, query, pageSize) {
  const isId = recordId.test(query);
  const exact = records.filter(record => isId ? clean(record.id) === query :
    !query || [record.id, record.text, record.label, record.kind].some(value => clean(value).includes(query)));
  if (exact.length) {
    return { status: 'exact', matches: exact.slice(-pageSize).reverse().map(record => record.id) };
  }
  const related = query && !isId ? relatedRecords(records, query, pageSize) : [];
  return { status: related.length ? 'related' : 'no_matches', matches: related };
}

function createStudioHistorySearch(records, { labels, pageSize, decisionIds, through }) {
  const times = labels.map(clean);
  const throughIndex = times.indexOf(clean(through));
  const lastVisibleSlot = records.reduce((latest, record) => Math.max(latest, times.indexOf(clean(record.at))), -1);
  const lastSlot = throughIndex >= 0 ? throughIndex : lastVisibleSlot;
  const checkedSlots = labels.slice(0, lastSlot + 1);
  const eligibleRecords = throughIndex < 0 ? records : records.filter(record => times.indexOf(clean(record.at)) <= throughIndex);
  const empty = new Map();

  return function lookup(search) {
    const query = clean(search?.query);
    const from = clean(search?.from);
    const at = clean(search?.at);
    const decisionsOnly = !!decisionIds && search?.scope === 'decisions';
    const key = JSON.stringify([query, from, at, decisionsOnly]);
    const earlier = empty.get(key);
    if (earlier) return { ...earlier, status: 'same_empty_search', previousStatus: earlier.status };
    const { allows, status, boundary } = timeSelection(at, times);
    const hasBoundary = boundary !== undefined && boundary <= lastSlot;
    const isBoundary = value => hasBoundary && clean(value) === times[boundary];
    const inScope = value => allows(clean(value)) && !isBoundary(value);
    const coverage = {
      checkedSlots: allows ? checkedSlots.filter(inScope) : [],
      ...(throughIndex >= 0 ? { through: labels[throughIndex] } : {}),
      ...(from ? { from } : {}),
      ...(hasBoundary ? { startBoundary: labels[boundary] } : {}),
    };
    if (status) return { status, matches: [], coverage };

    const scopedRecords = eligibleRecords.filter(record => inScope(record.at));
    const matchesFilters = record => (!decisionsOnly || decisionIds.has(record.id)) &&
      (!from || clean(record.from) === from);
    const result = query || from || at
      ? matchRecords(scopedRecords.filter(matchesFilters), query, pageSize)
      : { status: 'no_matches', matches: [] };
    if (hasBoundary) {
      const referenceRecords = eligibleRecords.filter(record => isBoundary(record.at) && matchesFilters(record));
      result.boundaryIds = matchRecords(referenceRecords, query, pageSize).matches;
    }
    if (at && !coverage.checkedSlots.length) {
      result.status = labels.some(inScope) ? 'not_yet_checked' : 'unobserved_time';
    } else if (at && !scopedRecords.length) {
      result.status = 'slot_not_received';
    }
    result.coverage = coverage;
    if (!result.matches.length) empty.set(key, result);
    return result;
  };
}

module.exports = { createStudioHistorySearch };
