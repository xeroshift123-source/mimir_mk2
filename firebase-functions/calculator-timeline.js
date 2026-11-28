'use strict';
const {buildPartnerData, ScoreError} = require('./nikkeScoreAdapter');
const {optionDefinition} = require('./nikkeStatistics');

function timelineInputs(commander, team, draft) {
 const baseline = {team, ...buildPartnerData(commander, team, undefined, false)};
 if (!draft) return [baseline];
 const {code, changes} = draft;
 if (!team.slice(1).includes(code) || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
  throw new ScoreError('bad_draft', '비교할 니케와 육성 설정을 확인해 주세요.', 400);
 }
 const character = structuredClone(commander.characters.find(row => row.name_code === code));
 const slots = ['head', 'torso', 'arm', 'leg'];
 for (const [field, value] of Object.entries(changes)) {
  const skill = ['skill1', 'skill2', 'burst'].includes(field);
  if ((!skill && !slots.includes(field)) || !Number.isInteger(value) || value < (skill ? 1 : 0) || value > (skill ? 10 : 15)) {
   throw new ScoreError('bad_draft', '변경할 육성값의 범위를 확인해 주세요.', 400);
  }
  if (skill) {character.skills[field] = value; continue;}
  const gear = character.equipment.find(row => row.slot === field);
  if (gear?.tier !== 10) {
   if (value === 0) continue;
   throw new ScoreError('bad_draft', '공격력 옵션은 오버로드 장비에서 변경할 수 있어요.', 400);
  }
  const options = gear.overloadOptions;
  const attack = options.findIndex(id => {
   const raw = commander.stateEffects?.find(effect => String(effect?.id) === String(id));
   const type = raw?.function_details?.[0]?.function_type;
   return type ? type === 'StatAtk' : optionDefinition(id)?.key === 'attack';
  });
  if (attack < 0 && value === 0) continue;
  const line = attack >= 0 ? attack : options.indexOf(0);
  if (line < 0) throw new ScoreError('bad_draft', '이 장비에 공격력 옵션을 추가할 빈 줄이 없어요.', 400);
  options[line] = value ? 7000800 + value : 0;
 }
 const changed = {...commander, characters: commander.characters.map(row => row.name_code === code ? character : row)};
 const alternative = {team, ...buildPartnerData(changed, team, undefined, false)};
 return JSON.stringify(baseline) === JSON.stringify(alternative) ? [baseline] : [baseline, alternative];
}

function applySettings(input, settings) {
 const invalid = () => new ScoreError('bad_settings', '편성 니케의 육성 설정을 확인해 주세요.', 400);
 if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw invalid();
 for (const [key, fields] of Object.entries(settings)) {
  const code = Number(key);
  if (String(code) !== key || !input.team.includes(code) || !fields || typeof fields !== 'object' || Array.isArray(fields)) throw invalid();
  const character = input.data.characters.find(row => row.name_code === code);
  const detail = input.data.character_details.find(row => row.name_code === code);
  for (const [field, value] of Object.entries(fields)) {
   const ranges = {limit:[0,10], bond:[1,40], cube:[0,15], head:[0,5], torso:[0,5], arm:[0,5], leg:[0,5]};
   if (!Object.hasOwn(ranges, field) || !Number.isInteger(value) || value < ranges[field][0] || value > ranges[field][1]) throw invalid();
   if (field === 'limit') {
    character.grade = Math.min(value, 3);
    character.core = Math.max(0, value - 3);
   } else if (field === 'bond') detail.attractive_lv = value;
   else if (field === 'cube') input.cubes[key] = value === 0 ? null : {...input.cubes[key],lv:value};
   else {
    if (!detail[field + '_equip_tier']) throw new ScoreError('bad_settings', '장착한 장비의 강화 단계만 변경할 수 있어요.', 400);
    detail[field + '_equip_lv'] = value;
   }
  }
 }
 return input;
}

async function requestTimeline(key, input, fetcher = fetch) {
 const body = JSON.stringify(input);
 const response = await fetcher('https://dildoro.com/api/partner/v1/timeline', {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
  headers: {'X-Api-Key': key, 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body))},
  body,
 });
 const result = await response.json();
 if (!response.ok) {
  const code = result?.error?.code;
  if (['unknown_nikke', 'unsupported_nikke'].includes(code)) throw new ScoreError(code, '딜도로에서 아직 계산할 수 없는 니케가 편성되어 있어요.');
  if (response.status === 429 || response.status === 503) {
   const retry = Number(response.headers.get('Retry-After'));
   throw new ScoreError('busy', retry > 0 ? '계산 요청이 많아요. ' + retry + '초 후 다시 시도해 주세요.' : '계산 요청이 많아요. 잠시 후 다시 시도해 주세요.', 503);
  }
  if (response.status === 401) throw new ScoreError('bad_key', '딜도로 연동 키를 확인하고 있어요.', 503);
  throw new ScoreError('partner_error', '딜도로가 편성 데이터를 계산하지 못했어요.', 502);
 }
 if (typeof result.calc_version !== 'string' || !Number.isSafeInteger(result.total) ||
     !result.damage || !Array.isArray(result.bursts) || !Array.isArray(result.buffs) || !Array.isArray(result.picks)) {
  throw new ScoreError('bad_response', '딜도로 계산 응답을 읽지 못했어요.', 502);
 }
 const {calc_version, duration, total, damage, bursts, buffs, picks} = result;
 return {calc_version, duration, total, damage, bursts, buffs, picks};
}

function createTimelineHandler({db, verifyIdToken, getKey, fetcher}) {
 let running = false;
 return async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  const fail = (status, error) => res.status(status).json({success: false, error});
  if (req.method !== 'POST') return fail(405, '지원하지 않는 요청이에요.');
  let uid;
  try {
   const auth = req.headers.authorization ?? '';
   if (auth.startsWith('Bearer ')) uid = (await verifyIdToken(auth.slice(7))).uid;
  } catch {return fail(401, '다시 로그인해 주세요.');}
  if (!uid) return fail(401, '로그인이 필요해요.');
  const {openId, team, draft, settings} = req.body ?? {};
  if (typeof openId !== 'string' || !openId || openId.length > 256 || openId.includes('/') || /^\.{1,2}$/.test(openId) ||
      !Array.isArray(team) || team.length < 1 || team.length > 5 || new Set(team).size !== team.length ||
      team.some(code => !Number.isSafeInteger(code) || code <= 0)) return fail(400, '지휘관과 편성을 확인해 주세요.');
  try {
   const [binding, user, commander] = await db.getAll(
    db.collection('open_id_bindings').doc(openId), db.collection('users').doc(uid), db.collection('commanders').doc(openId));
   const bound = binding.data()?.uid, account = user.data();
   const linked = account?.openId === openId || (Array.isArray(account?.linkedOpenIds) && account.linkedOpenIds.includes(openId));
   if (!linked || (bound && bound !== uid)) {
    return fail(403, '연동된 지휘관만 계산할 수 있어요.');
   }
   const key = getKey();
   if (!key) return fail(503, '딜도로 연동 설정을 확인하고 있어요.');
   if (running) return fail(429, '다른 편성을 계산 중이에요. 잠시 후 다시 시도해 주세요.');
   if(req.path==='/coop-score'){
    running=true;
    try{
     const {coopScore}=require('./coop-score');
     const result=await coopScore(db,openId,commander.data(),team[0],key,fetcher);
     return res.status(200).json({success:true,result});
    }finally{running=false;}
   }
   const inputs = timelineInputs(commander.data(), team, draft);
   if (settings !== undefined) {
    if (draft) return fail(400, '육성 설정을 확인해 주세요.');
    applySettings(inputs[0], settings);
   }
   running = true;
   try {
    const baseline = await requestTimeline(key, inputs[0], fetcher);
    const changed = inputs[1] ? await requestTimeline(key, inputs[1], fetcher) : null;
    if (changed && baseline.calc_version !== changed.calc_version) return fail(503, '계산 버전이 갱신됐어요. 다시 계산해 주세요.');
    return res.status(200).json({success: true, baseline, changed, settingsApplied: settings !== undefined});
   } finally {running = false;}
  } catch (error) {
   if (error instanceof ScoreError) return fail(error.status, error.message);
   return fail(502, '계산에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
 };
}

module.exports = {createTimelineHandler, requestTimeline, timelineInputs, applySettings};
