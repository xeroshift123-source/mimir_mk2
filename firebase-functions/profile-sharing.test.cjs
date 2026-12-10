'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createProfileSharingHandler,readProfile,settings}=require('./profile-sharing');
const {TARGETS,POLICY_HASH}=require('./nikkeScoreAdapter');

function fixture(){
 const [key,target]=TARGETS.entries().next().value;
 const now=Date.now();
 const commander={nickname:'테스트 지휘관',lastUpdatedAt:now,scoreSyncId:'private-sync',
  openId:'private-open',email:'private-email@example.test',characters:[{
   name_code:target.nameCode,level:400,combat:1000,grade:3,core:1,bondLevel:30,
   growthDataQuality:{complete:true,missingFields:['private']},
   skills:{skill1:10,skill2:10,burst:10,token:'private-token'},
   equipment:[{slot:'head',tier:10,level:4,overloadOptions:[7000515,0,7000610],cookie:'private-cookie'}],
  },{name_code:5129}]};
 const records=new Map([
  ['users/owner',{linkedOpenIds:['private-open'],representativeBadgeId:'worldcup_test',badgeUnlocks:{worldcup_test:{acquiredAt:now},private_other_badge:{}}}],
  ['users/other',{linkedOpenIds:[]}],
  ['open_id_bindings/private-open',{uid:'owner'}],
  ['commanders/private-open',commander],
  ['nikke_score_results/private-open',{syncId:'private-sync',status:'complete',results:{
   [key]:{status:'complete',score:5,damage:1e8,policyHash:POLICY_HASH,team:['private-team']},
  }}],
  ['nikke_score_distributions/'+key,{policyHash:POLICY_HASH,generatedAtMs:now,damages:Array(20).fill(1e8)}],
  ['mimir_coop_score_cache/private-open/targets/5129',{syncId:'private-sync',updatedAt:now,result:{duration:120,version:'v1',score:75}}],
  ['mimir_coop_distributions/5129',{updatedAt:now,versions:{v1:Array(10).fill(75),v2:Array(10).fill(80)}}],
 ]);
 const snap=ref=>({exists:records.has(ref),data:()=>records.get(ref),get:field=>records.get(ref)?.[field]});
 const getAll=async(...refs)=>refs.map(snap);
 const db={
  doc:path=>path,getAll,
  runTransaction:async(fn,options)=>{
   const actions=[];
   const result=await fn({
    get:async ref=>snap(ref),getAll,
    delete:ref=>actions.push(()=>records.delete(ref)),
    set:(ref,data)=>actions.push(()=>records.set(ref,data)),
    create:(ref,data)=>actions.push(()=>{assert(!records.has(ref));records.set(ref,data);}),
   });
   if(options?.readOnly)assert.equal(actions.length,0);
   for(const action of actions)action();
   return result;
  },
 };
 return {db,records,commander,key,now};
}

test('private by default, owner can enable, rotate and revoke; sharing survives refresh',async()=>{
 const {db,records,commander,key,now}=fixture();
 const edit=action=>settings(db,'owner','private-open',action);
 assert.deepEqual(await edit('status'),{shareId:null});
 assert.equal((await edit('enable')).shareId,(await edit('enable')).shareId);
 const {shareId}=await edit('status');
 const profile=await readProfile(db,shareId,now);
 assert.equal(profile.scores[key].score,5);
 assert.equal(profile.nikkeComparisons[key].average,5);
 assert.equal(profile.representativeBadgeId,'worldcup_test');
 assert.deepEqual(profile.coopScores['5129'],{score:75,version:'v1',updatedAt:now,topPercent:75,rank:11});
 assert.deepEqual(profile.profile.characters[0].equipment[0].overloadOptions,[7000515,0,7000610]);
 assert.doesNotMatch(JSON.stringify(profile),/private|uid|openId|email|cookie|token|damage|policyHash/);

 commander.nickname='동기화 후';
 commander.lastUpdatedAt=now+1;
 commander.scoreSyncId='next-sync';
 const pending=await readProfile(db,shareId,now+1);
 assert.equal(pending.profile.nickname,'동기화 후');
 assert.equal(pending.updatedAt,new Date(now+1).toISOString());
 assert.deepEqual(pending.scores,{});
 assert.deepEqual(pending.coopScores,{});
 records.get('nikke_score_results/private-open').syncId='next-sync';
 assert.equal((await readProfile(db,shareId,now+1)).scores[key].score,5);

 const rotated=await edit('rotate');
 assert.notEqual(rotated.shareId,shareId);
 await assert.rejects(readProfile(db,shareId),{status:404});
 await readProfile(db,rotated.shareId);
 await edit('disable');
 await assert.rejects(readProfile(db,rotated.shareId),{status:404});
 await assert.rejects(edit('rotate'),{status:409});
});

test('public request is read-only; unrelated users cannot change settings; unlink revokes access',async()=>{
 const {db,records}=fixture();
 const {shareId}=await settings(db,'owner','private-open','enable');
 const handler=createProfileSharingHandler({db,verifyIdToken:async token=>({uid:token})});
 async function request(method,{headers={},body,query={}}={}){
  const result={code:200,headers:{}};
  const response={set:(key,value)=>{result.headers[key]=value;},status:code=>{result.code=code;return response;},
   json:data=>{result.data=data;return result;},send:()=>result};
  return handler({method,headers,body,query},response);
 }
 const read=await request('GET',{query:{shareId}});
 assert.equal(read.code,200);
 assert.equal(read.headers['Cache-Control'],'no-store');
 assert.match(read.headers['X-Robots-Tag'],/noindex/);
 assert.equal((await request('POST',{body:{openId:'private-open',action:'disable'}})).code,401);
 assert.equal((await request('POST',{headers:{authorization:'Bearer other'},body:{openId:'private-open',action:'disable'}})).code,403);
 assert.equal((await request('POST',{headers:{authorization:'Bearer other'},body:{openId:'private-open',action:'sync'}})).code,400);
 records.get('users/owner').linkedOpenIds=[];
 assert.equal((await request('GET',{query:{shareId}})).code,404);
});
