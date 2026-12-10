'use strict';
const {Timestamp,FieldValue}=require('firebase-admin/firestore');
const {ELEMENTS,elementDamageTotals}=require('./nikkeScoreElements');
const {scorePolicy,distributionId}=require('./wind-score');

const STATIC_LEVEL_BADGES = [
  ['level_400', 400],
  ['level_500', 500],
  ['level_600', 600],
  ['level_700', 700],
  ['level_808', 808],
  ['level_911', 911],
  ['level_1000', 1000],
];

const COUNTERS_NAME_CODES = [5129, 5169, 5170];
const R_AND_SR_NAME_CODES = new Set([
  1013, 1014, 1015, 1016, 1017, 1018, 1023, 1024, 1025,
  3001, 3002, 3003, 3005, 3006, 3007, 3008, 3009, 3010, 3011,
  3012, 3013, 3014, 3015, 3016, 3018, 3019, 5063, 5096,
]);
const UNION_LEADER_TEARS_NAME_CODES = new Set([5055, 5056, 5059, 5078]);

function asNumber(value) {
  const converted = Number(value);
  return Number.isFinite(converted) ? converted : 0;
}

function asDate(value) {
  if (value instanceof Date) return value;
  if (value && typeof value.toDate === 'function') return value.toDate();

  if (typeof value === 'number') {
    const digits = Math.trunc(value).toString();
    if (/^\d{8}$/.test(digits)) {
      return new Date(Date.UTC(
        Number(digits.slice(0, 4)),
        Number(digits.slice(4, 6)) - 1,
        Number(digits.slice(6, 8)),
      ));
    }
    return new Date(value < 100000000000 ? value * 1000 : value);
  }

  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return asDate(Number(raw));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function ageInDays(value, now) {
  const joinedAt = asDate(value);
  if (!joinedAt) return 0;
  const joinedDay = Date.UTC(
    joinedAt.getUTCFullYear(),
    joinedAt.getUTCMonth(),
    joinedAt.getUTCDate(),
  );
  const currentDay = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Math.max(0, Math.floor((currentDay - joinedDay) / 86400000));
}

function equipmentFor(character) {
  return Array.isArray(character?.equipment) ? character.equipment : [];
}

function isOverloaded(equipment) {
  if (asNumber(equipment?.tier) >= 10) return true;
  return Array.isArray(equipment?.overloadOptions)
    && equipment.overloadOptions.some(option => asNumber(option) !== 0);
}

function countMasterpieceShoes(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  return characters.reduce((count, character) => count + equipmentFor(character)
    .filter(equipment => equipment?.slot?.toString() === 'leg'
      && isOverloaded(equipment)
      && asNumber(equipment.level) === 5)
    .length, 0);
}

function highestNikkeLevel(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  return Math.max(
    asNumber(profile?.synchroLevel),
    ...characters.map(character => asNumber(character?.level)),
  );
}

function recycleRoomLevel(profile, tid) {
  const researches = Array.isArray(profile?.recycleRoom) ? profile.recycleRoom : [];
  const research = researches.find(item => Math.trunc(asNumber(item?.tid)) === tid);
  return research ? Math.trunc(asNumber(research.lv)) : null;
}

function hasExtremeFirepower(profile) {
  const attackerLevel = recycleRoomLevel(profile, 1101);
  const defenderLevel = recycleRoomLevel(profile, 1102);
  return attackerLevel != null
    && defenderLevel != null
    && attackerLevel - defenderLevel >= 10;
}

function hasMaxBondCounters(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  const maxBondNameCodes = new Set(characters
    .filter(character => asNumber(character?.bondLevel) >= 40)
    .map(character => Math.trunc(asNumber(character?.name_code))));
  return COUNTERS_NAME_CODES.every(nameCode => maxBondNameCodes.has(nameCode));
}

function hasLevel15CubeEquipped(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  return characters.some(character => asNumber(character?.harmonyCube?.level) >= 15);
}

function hasFourOverloadsOnLowRarityNikke(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  const requiredSlots = ['head', 'torso', 'arm', 'leg'];
  return characters.some(character => {
    const nameCode = Math.trunc(asNumber(character?.name_code));
    if (!R_AND_SR_NAME_CODES.has(nameCode)) return false;
    const overloadedSlots = new Set(equipmentFor(character)
      .filter(isOverloaded)
      .map(equipment => equipment?.slot?.toString()));
    return requiredSlots.every(slot => overloadedSlots.has(slot));
  });
}

function hasLimitBrokenRehabilitationNikke(profile) {
  const characters = Array.isArray(profile?.characters) ? profile.characters : [];
  return characters.some(character =>
    UNION_LEADER_TEARS_NAME_CODES.has(Math.trunc(asNumber(character?.name_code)))
      && asNumber(character?.grade) >= 3);
}

function ultimateNameCode(character) {
  if (asNumber(character?.core) !== 7) return null;
  const skills = character?.skills || {};
  if (['skill1', 'skill2', 'burst'].some(key => asNumber(skills[key]) !== 10)) {
    return null;
  }

  const requiredSlots = ['head', 'torso', 'arm', 'leg'];
  const bySlot = new Map();
  for (const equipment of equipmentFor(character)) {
    const slot = equipment?.slot?.toString();
    if (requiredSlots.includes(slot)) bySlot.set(slot, equipment);
  }
  if (requiredSlots.some(slot => {
    const equipment = bySlot.get(slot);
    return !equipment || !isOverloaded(equipment) || asNumber(equipment.level) !== 5;
  })) {
    return null;
  }

  const optionLevels = [...bySlot.values()]
    .flatMap(equipment => Array.isArray(equipment.overloadOptions)
      ? equipment.overloadOptions
      : [])
    .map(option => Math.trunc(asNumber(option)))
    .filter(option => option !== 0)
    .map(option => option % 100)
    .filter(level => level >= 1 && level <= 15);
  if (optionLevels.length < 11) return null;
  const average = optionLevels.reduce((sum, level) => sum + level, 0)
    / optionLevels.length;
  if (average < 11) return null;

  const nameCode = Math.trunc(asNumber(character?.name_code));
  return nameCode > 0 ? nameCode : null;
}

function evaluateProfiles(
  profileEntries,
  now = new Date(),
  { hasSharedDeck = false, elementRanksByCommander = new Map() } = {},
) {
  const earned = new Map();
  const earn = (id, openId, extra = {}) => {
    if (!earned.has(id)) earned.set(id, { sourceOpenId: openId, ...extra });
  };

  for (const { openId, profile } of profileEntries) {
    const joinedAt = profile?.joinedAt ?? profile?.createdAt ?? profile?.created_at;
    if (ageInDays(joinedAt, now) >= 1000) earn('thousand_days', openId);
    if (asNumber(profile?.costumeCount) >= 100) earn('fashionista', openId);
    if (hasMaxBondCounters(profile)) earn('counters', openId);
    if (hasExtremeFirepower(profile)) earn('extreme_firepower', openId);
    if (hasLevel15CubeEquipped(profile)) earn('reliable_companion', openId);
    if (hasFourOverloadsOnLowRarityNikke(profile)) earn('no_distinction', openId);
    if (hasLimitBrokenRehabilitationNikke(profile)) earn('union_leader_tears', openId);
    if (countMasterpieceShoes(profile) >= 20) earn('shoes_20', openId);

    for (const [element, topPercent] of Object.entries(elementRanksByCommander.get(openId) ?? {})) {
      if (topPercent !== null && topPercent <= 5) earn('first_class_' + element, openId);
    }

    const highestLevel = highestNikkeLevel(profile);
    for (const [id, threshold] of STATIC_LEVEL_BADGES) {
      if (highestLevel >= threshold) earn(id, openId);
    }

    const characters = Array.isArray(profile?.characters) ? profile.characters : [];
    for (const character of characters) {
      const nameCode = ultimateNameCode(character);
      if (nameCode != null) {
        earn(`ultimate_${nameCode}`, openId, { nameCode });
      }
    }
  }
  if (hasSharedDeck) earn('battle_data', null);
  return earned;
}

function linkedCommanderIds(data) {
  const ids = Array.isArray(data.linkedOpenIds) ? data.linkedOpenIds : [];
  return [...new Set([...ids, data.openId].filter(id => typeof id === 'string' && id.trim() && !id.includes('/')))];
}

async function evaluateAchievements(db, uid, comparison) {
  const userRef = db.collection('users').doc(uid);
  const user = (await userRef.get()).data() ?? {};
  const ids = linkedCommanderIds(user);
  const elements = Object.keys(ELEMENTS).filter(key => !user.badgeUnlocks?.['first_class_' + key]);
  const profileRefs = ids.map(id => db.collection('commanders').doc(id));
  const compareScores = ids.length && elements.length;
  const scoreRefs = compareScores ? ids.map(id => db.collection('nikke_score_results').doc(id)) : [];
  const distributionRefs = compareScores
    ? elements.map(key => db.collection('nikke_score_distributions').doc(distributionId(key)))
    : [];
  const refs = [...profileRefs, ...scoreRefs, ...distributionRefs];
  const [snapshots, decks] = await Promise.all([
    refs.length ? db.getAll(...refs) : [],
    user.badgeUnlocks?.battle_data ? null : db.collection('shared_decks').where('authorUid', '==', uid).limit(1).get(),
  ]);
  const now = Date.now();
  const profiles = [];
  const elementRanksByCommander = new Map();
  for (const [index, openId] of ids.entries()) {
    const profile = snapshots[index].data();
    if (!profile) continue;
    profiles.push({openId, profile});
    if (!compareScores) continue;
    const updatedAt = profile.lastUpdatedAt?.toMillis?.() ?? Number(profile.lastUpdatedAt);
    if (!profile.scoreSyncId || !Number.isFinite(updatedAt) || updatedAt < now - 30 * 86400000) continue;
    const totals = elementDamageTotals(snapshots[ids.length + index].data(), profile);
    const ranks = {};
    for (const [offset, key] of elements.entries()) {
      if (!(totals[key] > 0)) continue;
      const distribution = snapshots[2 * ids.length + offset].data();
      ranks[key] = comparison({}, distribution, {status: 'complete', policyHash: scorePolicy(key), damage: totals[key]}, now, scorePolicy(key)).topPercent;
    }
    elementRanksByCommander.set(openId, ranks);
  }
  const earned = evaluateProfiles(profiles, new Date(now), {hasSharedDeck: !!decks && !decks.empty, elementRanksByCommander});
  if (![...earned.keys()].some(id => !user.badgeUnlocks?.[id])) return;
  await db.runTransaction(async transaction => {
    const latest = (await transaction.get(userRef)).data() ?? {};
    const linked = new Set(linkedCommanderIds(latest));
    const sourceIds = [...new Set([...earned.values()].map(evidence => evidence.sourceOpenId).filter(Boolean))];
    const bindings = sourceIds.length
      ? await transaction.getAll(...sourceIds.map(id => db.collection('open_id_bindings').doc(id)))
      : [];
    for (const [index, id] of sourceIds.entries()) {
      const boundUid = bindings[index].data()?.uid;
      if (boundUid && boundUid !== uid) linked.delete(id);
    }
    const unlocks = {};
    for (const [id, evidence] of earned) {
      if (latest.badgeUnlocks?.[id] || (evidence.sourceOpenId && !linked.has(evidence.sourceOpenId))) continue;
      unlocks[id] = {
        acquiredAt: Timestamp.fromMillis(now),
        ...(evidence.sourceOpenId ? {sourceOpenId: evidence.sourceOpenId} : {}),
        ...(evidence.nameCode ? {nameCode: evidence.nameCode} : {}),
      };
    }
    if (Object.keys(unlocks).length) {
      transaction.set(userRef, {badgeUnlocks: unlocks, badgesUpdatedAt: FieldValue.serverTimestamp()}, {merge: true});
    }
  });
}

module.exports = {evaluateProfiles, evaluateAchievements};
