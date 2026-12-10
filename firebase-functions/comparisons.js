'use strict';
const {saveDisplay,saveRepresentative,publicShowcase}=require('./badge-display');
const {evaluateAchievements}=require('./achievement-badges');
const {saveWorldcupBadge}=require('./worldcup-badge');
const {unionMembers,unionSettings}=require('./union-members');
const {scoreTargets:TARGETS,targets:windTargets,scorePolicy,scoreResult,distributionId}=require('./wind-score');
const {ELEMENTS,elementDamageTotals}=require('./nikkeScoreElements');
const coopCodes=Object.keys(require('./coop-targets.json'));
const {bufferPowers}=require('./buffer-power.generated.cjs');
const DAY_MS=86400000;
function coopDistributionScores(distribution){
 return Object.values(distribution?.versions??{}).flat().filter(Number.isFinite);
}
function coopStanding(values,value){
 if(values.length<20)return {topPercent:null,rank:null};
 let greater=0,equal=0;
 for(const other of values){if(other>value)greater++;else if(other===value)equal++;}
 return {topPercent:100*(greater+equal/2)/values.length,rank:greater+1};
}
function comparison(target,distribution,item,now=Date.now(),policy=scorePolicy(target.nameCode+':'+target.weakness)){
 const valid=distribution?.policyHash===policy&&Number.isFinite(distribution.generatedAtMs)&&distribution.generatedAtMs<=now&&now-distribution.generatedAtMs<DAY_MS;
 const values=valid&&Array.isArray(distribution.damages)?distribution.damages.filter(n=>Number.isSafeInteger(n)&&n>=0):[];
 const own=item?.status==='complete'&&item.policyHash===policy&&Number.isSafeInteger(item.damage)&&item.damage>=0;
 const sufficient=values.length>=20;
 const greater=own&&sufficient?values.filter(n=>n>item.damage).length:null;
 return {nameCode:target.nameCode,weakness:target.weakness,score:own?item.score:null,sampleCount:values.length,
  average:sufficient?values.reduce((mean,n,i)=>mean+(n-mean)/(i+1),0)*5/1e8:null,
  rank:greater===null?null:greater+1,
  topPercent:greater===null?null:(greater+values.filter(n=>n===item.damage).length*.5)/values.length*100};
}
function createHandler({db,verifyIdToken}){return async(req,res)=>{
 res.set('Access-Control-Allow-Origin',req.headers.origin||'*');res.set('Vary','Origin');res.set('Access-Control-Allow-Headers','Content-Type, Authorization');res.set('Access-Control-Allow-Methods','POST, OPTIONS');res.set('Cache-Control','no-store');
 if(req.method==='OPTIONS')return res.status(204).send('');if(req.method!=='POST')return res.status(405).json({success:false,error:'Method Not Allowed'});
 if(req.path==='/badges/showcase'){try{return res.status(200).json({success:true,...await publicShowcase(db,req.body?.uid)});}catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'전시 뱃지를 불러오지 못했어요.'});}}
 let uid;try{const h=req.headers.authorization||'';if(h.startsWith('Bearer '))uid=(await verifyIdToken(h.slice(7))).uid;}catch(error){return res.status(401).json({success:false,error:'인증 확인 실패: '+(error.code||'unknown')});}
 if(!uid)return res.status(401).json({success:false,error:'로그인이 필요합니다.'});
 if(req.path==='/union/members'||req.path==='/union/settings'){
  try{
   const {openId,settings}=req.body??{};
   const data=req.path==='/union/settings'
    ?await unionSettings(db,uid,openId,settings)
    :await unionMembers(db,uid,openId,comparison);
   return res.status(200).json({success:true,data});
  }
  catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'유니온 목록을 불러오지 못했어요.'});}
 }
 if(req.path==='/badges/evaluate'){
  try{await evaluateAchievements(db,uid,comparison);return res.status(200).json({success:true});}
  catch(error){console.error('Achievement evaluation failed:',error.code||'internal');return res.status(500).json({success:false,error:'업적 뱃지를 갱신하지 못했어요.'});}
 }
 if(req.path==='/badges/worldcup'){
  try{return res.status(200).json({success:true,badgeId:await saveWorldcupBadge(db,uid,req.body)});}
  catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'월드컵 뱃지를 저장하지 못했어요.'});}
 }
 if(req.path==='/badges/representative'){
  try{return res.status(200).json({success:true,representativeBadgeId:await saveRepresentative(db,uid,req.body?.badgeId)});}
  catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'대표 뱃지를 저장하지 못했어요.'});}
 }
 if(req.path==='/badges/display'){try{return res.status(200).json({success:true,displayedBadgeIds:await saveDisplay(db,uid,req.body?.badgeIds)});}catch(error){return res.status(error.status||500).json({success:false,error:error.status?error.message:'전시 뱃지를 저장하지 못했어요.'});}}
 if(req.path==='/decks/votes'){const ids=req.body?.deckIds;if(!Array.isArray(ids)||ids.length>20||ids.some(id=>typeof id!=='string'||!id||id.includes('/')))return res.status(400).json({success:false,error:'덱 목록을 확인해 주세요.'});try{const snapshots=ids.length?await db.getAll(...ids.map(id=>db.collection('shared_decks').doc(id).collection('votes').doc(uid))):[];return res.status(200).json({success:true,votes:Object.fromEntries(ids.map((id,i)=>[id,[-1,1].includes(snapshots[i].data()?.value)?snapshots[i].data().value:0]))});}catch{return res.status(500).json({success:false,error:'추천 상태를 불러오지 못했어요.'});}}
 const openId=req.body?.openId;if(typeof openId!=='string'||!openId||openId.length>256||openId.includes('/'))return res.status(400).json({success:false,error:'지휘관을 확인해 주세요.'});
 try{
  const [binding,user]=await db.getAll(db.collection('open_id_bindings').doc(openId),db.collection('users').doc(uid));
  const bound=binding.data()?.uid,u=user.data()||{};if(bound?bound!==uid:!(u.openId===openId||u.linkedOpenIds?.includes(openId)))return res.status(403).json({success:false,error:'연동된 지휘관만 조회할 수 있어요.'});
  const targets=[...TARGETS.entries()],elementKeys=Object.keys(ELEMENTS);
  const distributions=db.collection('nikke_score_distributions');
  const [saved,commander,...samples]=await db.getAll(
   db.collection('nikke_score_results').doc(openId),db.collection('commanders').doc(openId),
   ...targets.map(([key])=>distributions.doc(key)),
   ...elementKeys.map(key=>distributions.doc(distributionId(key))),
   ...coopCodes.map(code=>db.collection('mimir_coop_score_cache/'+openId+'/targets').doc(code)),
   ...coopCodes.map(code=>db.collection('mimir_coop_distributions').doc(code)),
   db.collection('mimir_coop_distributions').doc('buffer-power'));
  const snapshot=saved.data(),profile=commander.data(),now=Date.now();
  const updatedAt=profile?.lastUpdatedAt;
  const updatedAtMs=updatedAt?.toMillis?.()??(typeof updatedAt==='string'?Date.parse(updatedAt):Number(updatedAt));
  const eligible=profile?.scoreSyncId&&profile.scoreSyncId===snapshot?.syncId
   &&Number.isFinite(updatedAtMs)&&updatedAtMs>=now-30*DAY_MS;

  const totals=elementDamageTotals(snapshot,profile);
  const elementRanks=Object.fromEntries(elementKeys.map((key,i)=>{
   const distribution=samples[targets.length+i].data();
   const {rank,sampleCount,topPercent,average}=comparison({},distribution,{
    status:'complete',policyHash:scorePolicy(key),damage:totals[key]
   },now,scorePolicy(key));
   return [key,{rank,sampleCount,topPercent,...(key==='wind'?{average,score:Number.isFinite(totals[key])?totals[key]*5/1e8:null}:{})}];
  }));
  const coopScores={},coopErrors={};
  for(const [i,code] of coopCodes.entries()){
   const entry=samples[targets.length+elementKeys.length+i].data();
   if(!entry)continue;
   if(entry.syncId?entry.syncId!==profile?.scoreSyncId:!(entry.updatedAt>=updatedAtMs))continue;
   if(entry.error){coopErrors[code]=entry.error;continue;}
   if(entry?.result?.duration===120&&Number.isFinite(entry.result.score)&&Number.isFinite(entry.updatedAt))
   {
    const distribution=samples[targets.length+elementKeys.length+coopCodes.length+i].data();
    const scores=now-distribution?.updatedAt<DAY_MS?coopDistributionScores(distribution):[];
    const value=entry.result.score;
    const standing=coopStanding(entry.updatedAt>=now-30*DAY_MS?scores:[],value);
    coopScores[code]={score:value,version:entry.result.version,updatedAt:entry.updatedAt,...standing};
   }
  }
  const bufferRanks={},distribution=samples.at(-1).data();
  if(now-distribution?.updatedAt<DAY_MS&&updatedAtMs>=now-30*DAY_MS){
   for(const [code,value] of Object.entries(bufferPowers(profile))){
    const values=distribution.powers?.[code];
    if(values?.length>=20){
     bufferRanks[code]={value,...coopStanding(values,value)};
    }
   }
  }
  return res.status(200).json({success:true,bufferRanks,coopScores,coopErrors,syncId:snapshot?.syncId??null,elementRanks,
   windScores:Object.fromEntries([...windTargets.keys()].flatMap(key=>{const result=eligible&&scoreResult(snapshot,key);return result?.status==='complete'&&result.policyHash===scorePolicy(key)?[[key,result]]:[];})),
   windScoresReady:!!snapshot?.syncId&&snapshot.windExtension?.syncId===snapshot.syncId,
   data:Object.fromEntries(targets.map(([key,target],i)=>[key,comparison(target,samples[i].data(),eligible?scoreResult(snapshot,key):null,now)]))});
 }catch(error){console.error('Score comparison read failed:',error.code||'internal');return res.status(500).json({success:false,error:'평균 스코어를 불러오지 못했어요.'});}
};}
module.exports={comparison,coopDistributionScores,coopStanding,createHandler};
