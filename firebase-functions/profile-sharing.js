'use strict';
const {randomBytes}=require('node:crypto');
const {comparison,coopDistributionScores,coopStanding}=require('./comparisons');
const {scoreTargets:TARGETS,scorePolicy,scoreResult,distributionId}=require('./wind-score');
const {ELEMENTS,elementDamageTotals}=require('./nikkeScoreElements');
const {bufferPowers}=require('./buffer-power.generated.cjs');

const validId=id=>typeof id==='string'&&/^[\w-]{32}$/.test(id);
const list=value=>Array.isArray(value)?value:[];
const numbers=(record,keys)=>Object.fromEntries(keys.filter(key=>Number.isFinite(record?.[key])).map(key=>[key,record[key]]));
const item=value=>value&&Number.isFinite(value.tid)&&Number.isFinite(value.level)?numbers(value,['tid','level']):null;
const notFound=()=>Object.assign(Error('공유 프로필을 찾을 수 없어요. 비공개이거나 링크가 변경됐을 수 있어요.'),{status:404});
const validCommander=id=>typeof id==='string'&&id.length>0&&id.length<=256&&!id.includes('/')&&id!=='.'&&id!=='..';
const targets=[...TARGETS];
const elements=Object.keys(ELEMENTS);
const coopCodes=Object.keys(require('./coop-targets.json'));
const distributionPaths=[
 ...[...targets.map(([key])=>key),...elements.map(distributionId)].map(key=>'nikke_score_distributions/'+key),
 ...coopCodes.map(code=>'mimir_coop_distributions/'+code),
 'mimir_coop_distributions/buffer-power',
];
const distributionCache=new WeakMap();

function readDistributions(db){
 const cached=distributionCache.get(db);
 if(cached&&cached.expiresAt>Date.now())return cached.request;
 const entry={expiresAt:Date.now()+60000,
  request:db.getAll(...distributionPaths.map(path=>db.doc(path)))};
 distributionCache.set(db,entry);
 void entry.request.catch(()=>{if(distributionCache.get(db)===entry)distributionCache.delete(db);});
 return entry.request;
}

function publicGrowth(commander){
 return {
  nickname:typeof commander.nickname==='string'?commander.nickname:'지휘관',
  ...numbers(commander,['synchroLevel','commanderLevel','ownedNikkesCount','combatPower']),
  recycleRoomComplete:commander.recycleRoomComplete===true,
  recycleRoom:list(commander.recycleRoom).map(row=>numbers(row,['tid','lv'])),
  characters:list(commander.characters).filter(c=>Number.isSafeInteger(c?.name_code)).map(c=>({
   ...numbers(c,['name_code','level','combat','grade','core','bondLevel']),
   skills:numbers(c.skills,['skill1','skill2','burst']),
   growthDataQuality:{complete:c.growthDataQuality?.complete===true},
   favoriteItem:item(c.favoriteItem),
   harmonyCube:item(c.harmonyCube),
   equipment:list(c.equipment).flatMap(e=>['head','torso','arm','leg'].includes(e?.slot)?[{
    slot:e.slot,...numbers(e,['tid','tier','level','corporationType']),
    overloadOptions:list(e.overloadOptions).map(option=>Number.isSafeInteger(option)?option:0),
   }]:[]),
  })),
 };
}

async function linkedOwner(reader,db,uid,openId){
 const [user,binding]=await reader.getAll(db.doc('users/'+uid),db.doc('open_id_bindings/'+openId));
 const data=user.data(),owner=binding.data()?.uid;
 return data&&(!owner||owner===uid)&&(data.openId===openId||list(data.linkedOpenIds).includes(openId))?data:null;
}

async function settings(db,uid,openId,action){
 if(!validCommander(openId)||!['status','enable','disable','rotate'].includes(action))
  throw Object.assign(Error('공개 설정을 확인해 주세요.'),{status:400});
 const ref=db.doc('mimir_profile_share_settings/'+openId);
 return db.runTransaction(async tx=>{
  if(!await linkedOwner(tx,db,uid,openId))throw Object.assign(Error('연동된 지휘관만 설정할 수 있어요.'),{status:403});
  const doc=(await tx.get(ref)).data();
  const current=doc?.uid===uid&&validId(doc.shareId)?doc.shareId:null;
  if(action==='status'||(action==='enable'&&current))return {shareId:current};
  if(action==='rotate'&&!current)throw Object.assign(Error('링크 공개를 먼저 설정해 주세요.'),{status:409});
  if(validId(doc?.shareId))tx.delete(db.doc('mimir_profile_share_links/'+doc.shareId));
  if(action==='disable'){
   if(doc)tx.delete(ref);
   return {shareId:null};
  }
  const shareId=randomBytes(24).toString('base64url');
  tx.create(db.doc('mimir_profile_share_links/'+shareId),{uid,openId});
  tx.set(ref,{uid,shareId});
  return {shareId};
 });
}

async function readProfile(db,shareId,now=Date.now()){
 if(!validId(shareId))throw notFound();
 const record=await db.runTransaction(async tx=>{
  const link=(await tx.get(db.doc('mimir_profile_share_links/'+shareId))).data();
  if(!link||!validCommander(link.openId)||typeof link.uid!=='string'||!link.uid||link.uid.includes('/'))throw notFound();
  const {uid,openId}=link;
  const owner=await linkedOwner(tx,db,uid,openId);
  if(!owner)throw notFound();
  const [config,profile,score]=await tx.getAll(db.doc('mimir_profile_share_settings/'+openId),db.doc('commanders/'+openId),db.doc('nikke_score_results/'+openId));
  if(config.get('shareId')!==shareId||config.get('uid')!==uid||!profile.exists)throw notFound();
  const commander=profile.data();
  const owned=new Set(list(commander.characters).map(character=>String(character?.name_code)));
  const codes=commander.scoreSyncId?coopCodes.filter(code=>owned.has(code)):[];
  const savedCoop=codes.length?await tx.getAll(...codes.map(code=>db.doc('mimir_coop_score_cache/'+openId+'/targets/'+code))):[];
  const badge=owner.representativeBadgeId;
  const representativeBadgeId=typeof badge==='string'&&/^[\w-]{1,128}$/.test(badge)&&Object.hasOwn(owner.badgeUnlocks??{},badge)?badge:null;
  return {commander,snapshot:score.data(),representativeBadgeId,savedCoop,codes};
 },{readOnly:true});
 const {commander,snapshot}=record;
 const date=commander.lastUpdatedAt;
 const updated=date?.toMillis?.()??(typeof date==='number'?date:Date.parse(date));
 const current=!!commander.scoreSyncId&&commander.scoreSyncId===snapshot?.syncId;
 const comparable=current&&updated>=now-30*86400000;
 const scores={},nikkeComparisons={},elementScores={},coopScores={};
 const distributions=await readDistributions(db).catch(error=>{
  console.warn('Shared profile distributions unavailable:',error.code||'internal');
  return [];
 });
 const totals=elementDamageTotals(snapshot,commander);
 for(const [i,[key,target]] of targets.entries()){
  const result=current?scoreResult(snapshot,key):null;
  const saved=result?.status==='complete'&&Number.isFinite(result.score)&&result.score>=0;
  const compared=comparison(target,distributions[i]?.data(),comparable&&saved?result:null,now);
  if(saved)scores[key]={status:'complete',nameCode:target.nameCode,weakness:target.weakness,score:result.score,
   ...(typeof result.calcVersion==='string'&&/^[a-zA-Z0-9._+-]{1,80}$/.test(result.calcVersion)?{calcVersion:result.calcVersion}:{}),
   ...numbers(compared,['sampleCount','average','topPercent'])};
  nikkeComparisons[key]={...compared,score:saved?result.score:null};
 }
 for(const [i,key] of elements.entries()){
  if(!Number.isFinite(totals[key]))continue;
  const {sampleCount,average,rank,topPercent}=comparison({},distributions[targets.length+i]?.data(),
   comparable?{status:'complete',policyHash:scorePolicy(key),damage:totals[key]}:null,now,scorePolicy(key));
  elementScores[key]={score:totals[key]*5/1e8,sampleCount,average,rank,topPercent};
 }
 for(const [i,code] of record.codes.entries()){
  const entry=record.savedCoop[i].data(),result=entry?.result;
  if(entry?.syncId!==commander.scoreSyncId||result?.duration!==120||!Number.isFinite(result.score)||result.score<0
   ||!Number.isFinite(entry.updatedAt)||typeof result.version!=='string'||!/^[\w.+-]{1,80}$/.test(result.version))continue;
  const distribution=distributions[targets.length+elements.length+coopCodes.indexOf(code)]?.data();
  const recent=distribution?.updatedAt<=now&&now-distribution.updatedAt<86400000&&entry.updatedAt>=now-30*86400000;
  const values=recent?coopDistributionScores(distribution):[];
  coopScores[code]={score:result.score,version:result.version,updatedAt:entry.updatedAt,...coopStanding(values,result.score)};
 }
 const profile=publicGrowth(commander);
 const bufferRanks={};
 const bufferDistribution=distributions.at(-1)?.data();
 if(bufferDistribution?.updatedAt<=now&&now-bufferDistribution.updatedAt<86400000&&updated>=now-30*86400000){
  for(const [code,value] of Object.entries(bufferPowers(profile))){
   const values=list(bufferDistribution.powers?.[code]).filter(Number.isFinite);
   if(values.length>=20)bufferRanks[code]={value,...coopStanding(values,value)};
  }
 }
 return {profile,updatedAt:Number.isFinite(updated)?new Date(updated).toISOString():'',
  scores,nikkeComparisons,elementScores,coopScores,bufferRanks,representativeBadgeId:record.representativeBadgeId};
}

function createProfileSharingHandler({db,verifyIdToken}){
 return async(req,res)=>{
  res.set('Cache-Control','no-store');
  res.set('X-Robots-Tag','noindex, nofollow');
  res.set('Referrer-Policy','no-referrer');
  res.set('Access-Control-Allow-Origin','*');
  res.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers','Content-Type, Authorization');
  if(req.method==='OPTIONS')return res.status(204).send('');
  try{
   if(req.method==='GET')return res.json({success:true,data:await readProfile(db,req.query.shareId)});
   if(req.method!=='POST')return res.status(405).json({success:false,error:'Method Not Allowed'});
   const token=/^Bearer (.+)$/.exec(req.headers.authorization??'')?.[1];
   const user=token?await verifyIdToken(token).catch(()=>null):null;
   if(!user?.uid)return res.status(401).json({success:false,error:'로그인이 필요합니다.'});
   return res.json({success:true,data:await settings(db,user.uid,req.body?.openId,req.body?.action)});
  }catch(error){
   if(!error.status)console.error('Profile sharing failed:',error.code||'internal');
   return res.status(error.status||500).json({success:false,error:error.status?error.message:'공유 프로필을 처리하지 못했어요.'});
  }
 };
}
module.exports={createProfileSharingHandler,publicGrowth,readProfile,settings};
