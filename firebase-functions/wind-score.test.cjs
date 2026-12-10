'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncWindScores,scoreResult,scorePolicy,distributionId}=require('./wind-score');
const {elementDamageTotals}=require('./nikkeScoreElements');
const standards=require('./nikkeScoreStandards.json');

test('wind scoring uses saved growth and extends only the matching sync',async()=>{
 const legacy={status:'complete',policyHash:scorePolicy('5155:wind'),damage:100};
 const commander={
  scoreSyncId:'current',
  characters:[...Object.values(standards['5155:wind'].characters).slice(0,1),
   ...[5189,5190].map(name_code=>({...standards['5155:wind'].characters[0],name_code,equipment:[],grade:1}))],
  recycleRoom:[1001,1101,1102,1103,1201,1202,1203,1204,1205].map(tid=>({tid,lv:42})),
 };
 let saved={syncId:'current',status:'complete',results:{'5155:wind':legacy}};
 const ref={get:async()=>({data:()=>saved})};
 const db={runTransaction:work=>work({get:ref.get,update:(_,change)=>{saved={...saved,...change};}})};
 let calls=0;
 async function calculate(_,weakness,requests,key,fetcher,conditions){
  calls++;
  assert.equal(weakness,'wind');
  assert.deepEqual(conditions,{level:400,duration:180});
  assert.deepEqual(requests.map(item=>item.team),[[5137,5155,5163,5190,5007],[5129,5065,5133,5132,5189]]);
  for(const {target,data} of requests){
   assert.equal(data.characters.find(c=>c.name_code===target).grade,1);
   assert.ok(data.outpost_info.recycle_room_researches.every(research=>research.lv===42));
  }
  const privaty=requests[0].data.character_details.find(c=>c.name_code===5007);
  assert.equal(privaty.favorite_item_tid,201401);
  assert.equal(privaty.favorite_item_lv,2);
  return [[5190,{damage:300,version:'test'}],[5189,{damage:200,version:'test'}]];
 }
 assert.equal(elementDamageTotals(saved,commander).wind,undefined);
 await syncWindScores(db,ref,'current',commander,'test-key',calculate);
 await syncWindScores(db,ref,'current',commander,'test-key',calculate);
 assert.equal(calls,1);
 assert.equal(saved.results['5155:wind'],legacy);
 assert.equal(scoreResult(saved,'5190:wind').damage,300);
 assert.equal(elementDamageTotals(saved,commander).wind,600);
 assert.equal(scoreResult({...saved,syncId:'new'},'5190:wind'),undefined);
 assert.equal(distributionId('wind'),'element-wind-expanded');
 assert.equal(distributionId('water'),'element-water');
});
