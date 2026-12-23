// Plans a full replace of one collection in the target project so it matches the source.
// Docs are keyed by id (the word). A doc is written when it is missing or its data differs;
// a target doc with no source counterpart is deleted.
function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stableJson(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

function planReplace(sourceDocs, targetDocs) {
  const src = new Map(sourceDocs.map((d) => [d.id, d.data]));
  const tgt = new Map(targetDocs.map((d) => [d.id, d.data]));
  const toWrite = [];
  const toDelete = [];
  let unchanged = 0;
  for (const [id, data] of src) {
    if (tgt.has(id) && stableJson(tgt.get(id)) === stableJson(data)) unchanged += 1;
    else toWrite.push({ id, data });
  }
  for (const id of tgt.keys()) if (!src.has(id)) toDelete.push(id);
  return { toWrite, toDelete, unchanged };
}

module.exports = { planReplace, stableJson };
