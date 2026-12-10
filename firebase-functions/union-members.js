'use strict';

const {ELEMENTS, elementDamageTotals} = require('./nikkeScoreElements');
const {scorePolicy,distributionId} = require('./wind-score');
const MIN_PARTICIPANTS = 5;
const MAX_SCORE_AGE = 30 * 86400000;
const elementKeys = Object.keys(ELEMENTS);
const toScore = damage => damage * 5 / 1e8;
// The legacy scraper groups these BLABLALINK area IDs under the same server label.
const serverByArea = new Map([
 ['81','일본'],['82','일본'],['83','한국'],['84','글로벌'],['85','글로벌'],['86','동남아'],
]);
const serverFields = ['server','area_id','nikke_area_id'];

function storedServer(profile) {
 const label = typeof profile?.server === 'string' ? profile.server.trim() : '';
 const areaLabel = label.match(/^기타\s*\(\s*(\d+)\s*\)$/)?.[1];
 const area = areaLabel ?? (/^\d+$/.test(label) ? label : '');
 if (area) return serverByArea.get(area) ?? `기타 (${area})`;
 if ([...serverByArea.values()].includes(label)) return label;
 for (const value of [profile?.server, profile?.area_id, profile?.nikke_area_id]) {
  const server = serverByArea.get(String(value ?? '').trim());
  if (server) return server;
 }
 return null;
}

function sharing(account, openId) {
 const settings = Object.hasOwn(account?.unionScoreSharing ?? {}, openId)
  ? account.unionScoreSharing[openId] : null;
 return {average:settings?.average === true, individual:settings?.individual === true};
}

async function verifiedLink(db, uid, openId, reader = db) {
 if (typeof openId !== 'string' || !openId.trim() || openId.includes('/') || openId.length > 256) {
  throw Object.assign(Error('지휘관을 확인해 주세요.'), {status:400});
 }
 const bindings = db.collection('open_id_bindings');
 const [binding, user] = await reader.getAll(bindings.doc(openId), db.collection('users').doc(uid));
 const owner = binding.data()?.uid;
 const account = user.data();
 const linked = account?.openId === openId ||
  (Array.isArray(account?.linkedOpenIds) && account.linkedOpenIds.includes(openId));
 if (!linked || (owner && owner !== uid)) {
  throw Object.assign(Error('연동된 지휘관만 조회할 수 있어요.'), {status:403});
 }
 return user;
}

async function unionSettings(db, uid, openId, settings) {
 if (settings === undefined) return sharing((await verifiedLink(db, uid, openId)).data(), openId);
 if (typeof settings?.average !== 'boolean' || typeof settings?.individual !== 'boolean') {
  throw Object.assign(Error('공개 설정을 확인해 주세요.'), {status:400});
 }
 const next = {average:settings.average, individual:settings.individual};
 return db.runTransaction(async tx => {
  const user = await verifiedLink(db, uid, openId, tx);
  const current = sharing(user.data(), openId);
  if (current.average !== next.average || current.individual !== next.individual) {
   tx.set(user.ref, {unionScoreSharing:{[openId]:next}}, {merge:true});
  }
  return next;
 });
}

async function unionMembers(db, uid, openId, comparison, now = Date.now()) {
 const ownUser = await verifiedLink(db, uid, openId);
 const commanders = db.collection('commanders');
 const profile = (await commanders.doc(openId).get()).data();
 const {union} = profile ?? {};
 if (typeof union !== 'string' || !union.trim() || union.trim() === '없음') {
  return {status:'no-union'};
 }
 const server = storedServer(profile);
 if (!server) {
  return {status:'no-server'};
 }
 const sameName = await commanders.where('union','==',union).select('nickname','synchroLevel',...serverFields).get();
 const matches = sameName.docs.filter(doc => storedServer(doc.data()) === server);
 const bindings = db.collection('open_id_bindings');
 const candidates = matches.filter(doc => doc.id !== openId);
 const links = candidates.length ? await db.getAll(...candidates.map(doc => bindings.doc(doc.id))) : [];
 const owners = new Map(links.flatMap(link => {
  const owner = link.get('uid');
  return typeof owner === 'string' && owner && !owner.includes('/') ? [[link.id, owner]] : [];
 }));
 owners.set(openId, uid);
 const userIds = [...new Set(owners.values())].filter(owner => owner !== uid);
 const userDocs = userIds.length ? await db.getAll(
  ...userIds.map(owner => db.collection('users').doc(owner)),
  {fieldMask:['unionScoreSharing','representativeBadgeId','badgeUnlocks']}
 ) : [];
 const users = new Map([ownUser, ...userDocs].map(doc => [doc.id, doc]));
 const roster = matches.filter(doc => users.get(owners.get(doc.id))?.exists).map(doc => {
  const account = users.get(owners.get(doc.id)).data();
  const badge = account?.representativeBadgeId;
  const level = Number(doc.get('synchroLevel'));
  return {
   id:doc.id,
   nickname:doc.get('nickname') || '지휘관',
   synchroLevel:Number.isSafeInteger(level) && level > 0 ? level : 0,
   own:doc.id === openId,
   representativeBadgeId:typeof badge === 'string' && Object.hasOwn(account.badgeUnlocks ?? {},badge) ? badge : null,
   ...sharing(account,doc.id),
  };
 });
 const optedIn = roster.filter(member => member.average || member.individual);
 const totals = new Map();
 if (optedIn.length) {
  const scoreResults = db.collection('nikke_score_results');
  const snapshots = await db.getAll(...optedIn.map(member => scoreResults.doc(member.id)));
  const otherProfiles = optedIn.filter(member => !member.own);
  const current = otherProfiles.length ? await db.getAll(
   ...otherProfiles.map(member => commanders.doc(member.id)),
   {fieldMask:['characters','scoreSyncId','lastUpdatedAt','union',...serverFields]}
  ) : [];
  const profiles = new Map([[openId,profile], ...current.map(doc => [doc.id,doc.data()])]);
  for (const snapshot of snapshots) {
   const commander = profiles.get(snapshot.id);
   const timestamp = commander?.lastUpdatedAt;
   const updatedAt = timestamp?.toMillis?.() ?? Number(timestamp);
   if (commander?.union === union && storedServer(commander) === server &&
       Number.isFinite(updatedAt) && updatedAt >= now - MAX_SCORE_AGE) {
    totals.set(snapshot.id, elementDamageTotals(snapshot.data(), commander));
   }
  }
 }
 const contributors = roster.filter(member => member.average);
 const counts = elementKeys.map(key => contributors.flatMap(member => {
  const damage = totals.get(member.id)?.[key];
  return damage === undefined ? [] : [damage];
 }));
 const distributions = db.collection('nikke_score_distributions');
 const publicTotals = roster.filter(member => member.individual).map(member => totals.get(member.id));
 const eligible = elementKeys.filter((key,i) => counts[i].length >= MIN_PARTICIPANTS ||
  publicTotals.some(total => total?.[key] !== undefined));
 const samples = eligible.length ? await db.getAll(...eligible.map(key => distributions.doc(distributionId(key)))) : [];
 const samplesByKey = new Map(samples.map(doc => [doc.id, doc.data()]));
 const topPercentFor = (key,damage) => comparison({},samplesByKey.get(distributionId(key)),
  {status:'complete',policyHash:scorePolicy(key),damage},now,scorePolicy(key)).topPercent;
 const elements = Object.fromEntries(elementKeys.map((key,i) => {
  const values = counts[i], count = values.length;
  if (count < MIN_PARTICIPANTS) return [key,{count,average:null,topPercent:null}];
  const mean = values.reduce((sum, damage) => sum + damage / count, 0);
  const topPercent = topPercentFor(key,Math.round(mean));
  return [key,{count,average:toScore(mean),topPercent}];
 }));
 const members = roster.sort((a,b) => b.synchroLevel-a.synchroLevel || a.nickname.localeCompare(b.nickname,'ko'))
  .map(({id,nickname,own,individual,representativeBadgeId}) => ({
   nickname, own, representativeBadgeId,
   scores:individual ? Object.fromEntries(Object.entries(totals.get(id) ?? {}).map(([key,value]) => [key,toScore(value)])) : null,
   ...(individual?{topPercents:Object.fromEntries(Object.entries(totals.get(id) ?? {})
    .map(([key,value]) => [key,topPercentFor(key,value)]))}:{}),
  }));
 return {status:'ready', union, server, members, elements};
}

module.exports = {unionMembers, unionSettings};
