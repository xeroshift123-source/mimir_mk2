'use strict';
const {createHash}=require('node:crypto');
const {buildPartnerData,ScoreError}=require('./nikkeScoreAdapter');
const standards=require('./nikkeScoreStandards.json');
const weaknesses=require('./coop-targets.json');
const supports={5169:'5185:fire',5065:'5180:fire',5130:'5180:fire',5066:'5176:iron',5156:'5170:electric'};
function coopItem(commander,code){
 if(!Object.hasOwn(weaknesses,code))throw new ScoreError('bad_target','협동작전 평가 대상이 아니에요.',400);
 const team=[5169,5065,5130,code,code===5105?5156:5066];
 return {id:'coop',target:code,team,...buildPartnerData(commander,team,id=>[id===code?commander:standards[supports[id]],String(id)])};
}
async function coopScore(db,openId,commander,code,key,fetcher=fetch,syncId=null){
 const item=coopItem(commander,code);
 const body={level:40,duration:120,weakness:weaknesses[code],items:[item]};
 const hash=createHash('sha256').update(JSON.stringify(body)).digest('hex');
 const ref=db.collection('mimir_coop_score_cache').doc(openId).collection('targets').doc(String(code));
 const cached=(await ref.get()).data();
 if(cached?.hash===hash&&(syncId?cached.syncId===syncId:Date.now()-cached.updatedAt<86400000))return cached.result;
 let version;
 const damages=[];
 for(const size of [0,100]){
  const response=await fetcher('https://dildoro.com/api/partner/v1/damage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
   headers:{'Content-Type':'application/json','X-Api-Key':key},body:JSON.stringify({...body,boss:{def:31784,core_size:size},burst:{burst_switch_delay:0.1}})});
  if(!response.ok)throw new ScoreError('partner_error','협동작전 계산이 지연되고 있어요. 잠시 후 다시 시도해 주세요.',503);
  const data=await response.json(),row=data.items?.[0];
  if(row?.id!=='coop'||!Number.isSafeInteger(row.damage)||row.damage<0||typeof data.calc_version!=='string'||(version&&version!==data.calc_version))
   throw new ScoreError('bad_result','같은 버전의 협동작전 계산 결과를 확인하지 못했어요.',502);
  version=data.calc_version;
  damages.push(row.damage);
 }
 const result={score:(damages[0]/2+damages[1]/2)*25/1e8,duration:120,version};
 const expectedSync=syncId??commander.scoreSyncId;
 await db.runTransaction(async tx=>{
  const current=await tx.get(db.collection('commanders').doc(openId));
  if(!current.exists||current.get('scoreSyncId')!==expectedSync)return;
  tx.set(ref,{hash,result,syncId:expectedSync??null,updatedAt:Date.now()});
 });
 return result;
}
const {randomUUID}=require('node:crypto');
async function calculateGroup(db,weakness,items,key,fetcher,{level=40,duration=120}={}){
 const lock=db.collection('nikke_score_state').doc('api_lock'),owner=randomUUID();
 await db.runTransaction(async tx=>{
  if((await tx.get(lock)).data()?.expiresAtMs>Date.now())throw new Error('Score API busy');
  tx.set(lock,{owner,expiresAtMs:Date.now()+150000});
 });
 try{
  const scenarios=[];
  let version;
  for(const size of [0,100]){
   const response=await fetcher('https://dildoro.com/api/partner/v1/damage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
    headers:{'Content-Type':'application/json','X-Api-Key':key},body:JSON.stringify({level,duration,weakness,items,boss:{def:31784,core_size:size},burst:{burst_switch_delay:0.1}})});
   if(!response.ok)throw new Error('Partner score request failed');
   const data=await response.json();
   if(!data.calc_version||typeof data.calc_version!=='string'||(version&&version!==data.calc_version)||!Array.isArray(data.items))throw new Error('Invalid score response');
   version=data.calc_version;
   const rows=new Map(data.items.map(row=>[row.id,row]));
   if(rows.size!==items.length||data.items.length!==items.length||items.some(item=>!rows.has(item.id)))throw new Error('Invalid score items');
   scenarios.push(rows);
  }
  return items.map(item=>{
   const damages=scenarios.map(s=>s.get(item.id)).map(row=>row.error?null:row.damage);
   if(level===400)return [item.target,damages.every(d=>Number.isSafeInteger(d)&&d>=0)?{damage:Math.round(damages[0]/2+damages[1]/2),version}:null];
   if(damages.some(d=>!Number.isSafeInteger(d)||d<0))return [item.target,{error:'해당 니케의 협전 점수를 계산하지 못했어요.'}];
   return [item.target,{result:{duration:120,version,score:(damages[0]/2+damages[1]/2)*25/1e8}}];
  });
 }finally{
  await db.runTransaction(async tx=>{if((await tx.get(lock)).data()?.owner===owner)tx.delete(lock);});
 }
}
async function syncCoopScores(db,openId,commander,key,fetcher=fetch){
 const syncId=commander.scoreSyncId,profileRef=db.collection('commanders').doc(openId);
 const targets=db.collection('mimir_coop_score_cache').doc(openId).collection('targets');
 const owned=new Set((commander.characters??[]).map(c=>c.name_code));
 const codes=Object.keys(weaknesses).map(Number).filter(c=>owned.has(c));
 if(!codes.length)return;
 const existing=await db.getAll(...codes.map(c=>targets.doc(String(c))));
 const groups=new Map(),invalid=[];
 async function save(entries){
  await db.runTransaction(async tx=>{
   if((await tx.get(profileRef)).get('scoreSyncId')!==syncId)return;
   for(const [code,value] of entries)tx.set(targets.doc(String(code)),{...value,syncId,updatedAt:Date.now()});
  });
 }
 for(const [i,code] of codes.entries()){
  if(existing[i].data()?.syncId===syncId)continue;
  try{
   const item=coopItem(commander,code);
   item.id=String(code);
   const group=groups.get(weaknesses[code])??[];
   group.push(item);groups.set(weaknesses[code],group);
  }catch(error){if(!(error instanceof ScoreError))throw error;invalid.push([code,{error:error.message}]);}
 }
 if(invalid.length)await save(invalid);
 for(const [weakness,items] of groups){
  if((await profileRef.get()).get('scoreSyncId')!==syncId)return;
  await save(await calculateGroup(db,weakness,items,key,fetcher));
 }
}
module.exports={calculateGroup,coopScore,syncCoopScores};
