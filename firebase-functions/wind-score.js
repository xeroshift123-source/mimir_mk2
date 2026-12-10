'use strict';

const { buildPartnerData, POLICY_HASH, ScoreError, TARGETS } = require('./nikkeScoreAdapter');
const { calculateGroup } = require('./coop-score');
const { createHash } = require('node:crypto');

const parties = [
  [5190, [5137, 5155, 5163, 5190, 5007]],
  [5189, [5129, 5065, 5133, 5132, 5189]],
];
const targets = new Map(parties.map(([nameCode, team]) => [`${nameCode}:wind`, {
  nameCode, team, weakness: 'wind',
}]));
const scoreTargets = new Map([...TARGETS, ...targets]);
const effects = [
  ['StatAtk', 1111], ['StatAtk', 1111],
  ...Array.from({length: 4}, () => ['IncElementDmg', 2215]),
  ['StatAmmoLoad', 6482], ['StatAmmoLoad', 6482],
].map(([function_type, function_value], index) => ({
  id: 900000000 + index, function_details: [{function_type, function_value}],
}));
const items = {
  5137: [100502, 15], 5155: [100502, 15], 5163: [100602, 15], 5007: [201401, 2],
  5129: [100202, 15], 5065: [100202, 15], 5133: [100202, 15], 5132: [100202, 15],
};
const dummy = {stateEffects: effects, characters: Object.entries(items).map(([code, [tid, level]]) => ({
  name_code: Number(code), grade: 3, core: 0, bondLevel: 30,
  skills: {skill1: 10, skill2: 10, burst: 10},
  favoriteItem: {tid, level}, harmonyCube: {tid: 1000303, level: 15},
  growthDataQuality: {complete: true, schemaVersion: 1},
  equipment: ['head', 'torso', 'arm', 'leg'].map((slot, index) => ({
    slot, tier: 10, level: 5, corporationType: 0,
    overloadOptions: [effects[index].id, effects[index + 4].id, 0],
  })),
}))};
const windPolicy = createHash('sha256').update(JSON.stringify({legacy: POLICY_HASH, parties, dummy})).digest('hex');
const distributionId = key => key === 'wind' ? 'element-wind-expanded' : 'element-' + key;
const scorePolicy = key => key === 'wind' || targets.has(key) ? windPolicy : POLICY_HASH;

function scoreResult(snapshot, key) {
  if (!targets.has(key)) return snapshot?.results?.[key];
  const extension = snapshot?.windExtension;
  return extension?.syncId === snapshot?.syncId ? extension?.results?.[key] : undefined;
}

async function syncWindScores(db, ref, syncId, commander, apiKey, calculate = calculateGroup) {
  if (!apiKey || commander?.scoreSyncId !== syncId) return;
  const current = (await ref.get()).data();
  if (current?.syncId !== syncId || current.windExtension?.syncId === syncId) return;
  const owned = new Set(commander.characters.map(character => character.name_code));
  const requests = [], results = {};
  for (const [id, {nameCode, team}] of targets) {
    if (!owned.has(nameCode)) continue;
    try {
      requests.push({id, target: nameCode, team,
        ...buildPartnerData(commander, team, code => [code === nameCode ? commander : dummy, String(code)])});
    } catch (error) {
      if (!(error instanceof ScoreError)) throw error;
      results[id] = {status: 'error', code: error.code};
    }
  }
  if (requests.length) {
    const measured = new Map(await calculate(db, 'wind', requests, apiKey, fetch, {level: 400, duration: 180}));
    for (const {id, target} of requests) {
      const result = measured.get(target);
      results[id] = result ? {
        status: 'complete', nameCode: target, weakness: 'wind', damage: result.damage,
        score: result.damage * 5 / 1e8, calcVersion: result.version, policyHash: windPolicy,
      } : {status: 'error', code: 'partner_result'};
    }
  }
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.syncId !== syncId || current.windExtension?.syncId === syncId) return;
    tx.update(ref, {windExtension: {syncId, results}});
  });
}

async function refreshWindDistributions(db, now = Date.now()) {
  const { elementDamageTotals } = require('./nikkeScoreElements');
  const cutoff = now - 30 * 86400000;
  const samples = new Map([...targets.keys(), 'wind'].map(key => [key, []]));
  async function collect(page) {
    const commanders = await db.getAll(...page.map(doc => db.collection('commanders').doc(doc.id)),
      {fieldMask: ['lastUpdatedAt', 'scoreSyncId', 'characters']});
    for (const [index, doc] of page.entries()) {
      const snapshot = doc.data(), commander = commanders[index].data();
      const date = commander?.lastUpdatedAt;
      const updated = date?.toMillis?.() ?? (typeof date === 'string' ? Date.parse(date) : Number(date));
      if (!(updated >= cutoff && updated <= now) || commander?.scoreSyncId !== snapshot.syncId) continue;
      for (const key of targets.keys()) {
        const result = scoreResult(snapshot, key);
        if (result?.status === 'complete' && result.policyHash === windPolicy
          && Number.isSafeInteger(result.damage) && result.damage >= 0) samples.get(key).push(result.damage);
      }
      const {wind} = elementDamageTotals(snapshot, commander);
      if (Number.isSafeInteger(wind)) samples.get('wind').push(wind);
    }
  }
  const query = db.collection('nikke_score_results').where('completedAtMs', '>=', cutoff)
    .select('syncId', 'status', 'results', 'windExtension');
  let page = [];
  for await (const doc of query.stream()) {
    page.push(doc);
    if (page.length === 100) { await collect(page); page = []; }
  }
  if (page.length) await collect(page);
  const batch = db.batch(), distributions = db.collection('nikke_score_distributions');
  for (const [key, damages] of samples) {
    batch.set(distributions.doc(key === 'wind' ? distributionId(key) : key), {
      policyHash: windPolicy, generatedAtMs: now, damages: damages.sort((a, b) => a - b),
    });
  }
  await batch.commit();
}

module.exports = { targets, scoreTargets, distributionId, scorePolicy, scoreResult, syncWindScores, refreshWindDistributions };
