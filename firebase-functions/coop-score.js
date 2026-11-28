'use strict';
const {createHash}=require('node:crypto');
const {buildPartnerData,ScoreError}=require('./nikkeScoreAdapter');
const standards=require('./nikkeScoreStandards.json');
const weaknesses=require('./coop-targets.json');
const supports={5169:'5185:fire',5065:'5180:fire',5130:'5180:fire',5066:'5176:iron',5156:'5170:electric'};
async function coopScore(db,openId,commander,code,key,fetcher=fetch){
 if(!Object.hasOwn(weaknesses,code))throw new ScoreError('bad_target','협동작전 평가 대상이 아니에요.',400);
 const team=[5169,5065,5130,code,code===5105?5156:5066];
 const item={id:'coop',target:code,team,...buildPartnerData(commander,team,id=>[id===code?commander:standards[supports[id]],String(id)])};
 const body={level:40,duration:120,weakness:weaknesses[code],items:[item]};
 const hash=createHash('sha256').update(JSON.stringify(body)).digest('hex');
 const ref=db.collection('mimir_coop_score_cache').doc(openId).collection('targets').doc(String(code));
 const cached=(await ref.get()).data();
 if(cached?.hash===hash&&Date.now()-cached.updatedAt<86400000)return cached.result;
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
 await ref.set({hash,result,updatedAt:Date.now()});
 return result;
}
module.exports={coopScore};
