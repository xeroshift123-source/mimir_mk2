'use strict';

const { buildPartnerData } = require('../firebase-functions/nikkeScoreAdapter');
const catalog = require('../public/data/nikkes.json');
const byId = new Map(catalog.map(nikke => [nikke.id, nikke]));
const parties = [
  ['quiry_blind_rudolf', ['little_mermaid', 'nayuta', 'velvet', 'quiry_blind_rudolf', 'privaty']],
  ['bready_santa_stollen', ['rapi_red_hood', 'crown', 'asuka_wille', 'rei_tentative_name', 'bready_santa_stollen']],
];
const collectionIds = { SMG: 100502, SR: 100602, MG: 100202 };
const effects = [
  ['StatAtk', 1111], ['StatAtk', 1111],
  ...Array.from({ length: 4 }, () => ['IncElementDmg', 2215]),
  ['StatAmmoLoad', 6482], ['StatAmmoLoad', 6482],
].map(([function_type, function_value], index) => ({
  id: 900000000 + index,
  function_details: [{ function_type, function_value }],
}));

function syntheticGrowth(id) {
  const nikke = byId.get(id);
  const favoriteItem = id === 'privaty'
    ? { tid: 201401, level: 2 }
    : { tid: collectionIds[nikke.weaponType], level: 15 };
  return {
    name_code: nikke.blablaNameCode, grade: 3, core: 0, bondLevel: 30,
    skills: { skill1: 10, skill2: 10, burst: 10 },
    harmonyCube: { tid: 1000303, level: 15 }, favoriteItem,
    growthDataQuality: { complete: true, schemaVersion: 1 },
    equipment: ['head', 'torso', 'arm', 'leg'].map((slot, index) => ({
      slot, tier: 10, level: 5, corporationType: 0,
      overloadOptions: [effects[index].id, effects[index + 4].id, 0],
    })),
  };
}

async function main() {
  const items = parties.map(([id, slots]) => {
    const characters = slots.map(syntheticGrowth);
    const team = characters.map(character => character.name_code);
    const commander = { characters, stateEffects: effects,
      recycleRoom: [1001, 1101, 1102, 1103, 1201, 1202, 1203, 1204, 1205]
        .map(tid => ({ tid, lv: tid === 1001 ? 180 : 100 })),
    };
    return { id, target: byId.get(id).blablaNameCode, team, ...buildPartnerData(commander, team) };
  });
  if (process.argv.includes('--validate')) {
    console.log(items.map(({ id, target, team }) => ({ id, target, team })));
    return;
  }

  const key = process.env.DILDORO_API_KEY;
  if (!key) throw new Error('DILDORO_API_KEY is unavailable');
  const scenarios = [];
  for (const coreSize of [0, 100]) {
    const response = await fetch('https://dildoro.com/api/partner/v1/damage', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
      body: JSON.stringify({ duration: 180, level: 400, weakness: 'wind',
        boss: { def: 31784, core_size: coreSize }, burst: { burst_switch_delay: 0.1 }, items }),
    });
    if (!response.ok) throw new Error(`DILDORO HTTP ${response.status}`);
    scenarios.push(await response.json());
  }
  const [withoutCore, withCore] = scenarios;
  if (!withoutCore.calc_version || withoutCore.calc_version !== withCore.calc_version) {
    throw new Error('DILDORO calculation versions differ or are missing');
  }
  for (const { id } of items) {
    const [core0, core100] = scenarios.map(result => {
      const row = result.items?.find(item => item.id === id);
      if (!Number.isSafeInteger(row?.damage) || row.damage < 0) {
        throw new Error(`Missing damage for ${id}: ${row?.error?.code ?? 'invalid response'}`);
      }
      return row.damage;
    });
    console.log({ id, core0, core100, score: Math.round((core0 + core100) / 2) * 5 / 1e8,
      version: withoutCore.calc_version });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
