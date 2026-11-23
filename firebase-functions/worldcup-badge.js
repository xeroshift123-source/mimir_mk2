'use strict';
const {FieldValue}=require('firebase-admin/firestore');
const {sizes}=require('./worldcup-catalog.json');

async function saveWorldcupBadge(db,uid,result){
 const winner=Array.isArray(result?.pool)&&result.pool.length===1?result.pool[0]:null;
 if(typeof winner!=='string'||!Number.isInteger(result.total)||!Object.hasOwn(sizes,result.total)
    ||!sizes[result.total].includes(winner)||result.picks!==result.total-1||result.index!==0
    ||!Array.isArray(result.next)||result.next.length!==0||!Number.isInteger(result.round)||result.round<2){
  const error=Error('완료된 니케 월드컵 결과를 확인해 주세요.');
  error.status=400;
  throw error;
 }
 const id='worldcup_'+winner,ref=db.collection('users').doc(uid);
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref);
  const user=snap.data()||{},unlocks={...user.badgeUnlocks};
  const previous=Object.keys(unlocks).filter(key=>key.startsWith('worldcup_')&&key!==id);
  if(unlocks[id]&&previous.length===0)return id;
  for(const key of previous)delete unlocks[key];
  unlocks[id]??={acquiredAt:FieldValue.serverTimestamp()};
  const patch={badgeUnlocks:unlocks,badgesUpdatedAt:FieldValue.serverTimestamp()};
  if(Array.isArray(user.displayedBadgeIds)){
   patch.displayedBadgeIds=user.displayedBadgeIds.filter(key=>!previous.includes(key));
  }
  if(previous.includes(user.representativeBadgeId))patch.representativeBadgeId=null;
  if(snap.exists)tx.update(ref,patch);
  else tx.set(ref,patch);
  return id;
 });
}
module.exports={saveWorldcupBadge};
