const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluateAchievements}=require('./achievement-badges');
const {comparison}=require('./comparisons');
const {TARGETS,POLICY_HASH}=require('./nikkeScoreAdapter');

test('element awards use the unrounded 5% score cutoff and preserve existing unlocks',async()=>{
  const [fireKey,fire]=[...TARGETS].find(([,target])=>target.weakness==='fire');
  const [windKey,wind]=[...TARGETS].find(([,target])=>target.weakness==='wind');
  const item={status:'complete',policyHash:POLICY_HASH,damage:100};
  const now=Date.now();
  const distribution=damages=>({policyHash:POLICY_HASH,generatedAtMs:now,damages});
  const documents={
    'users/u':{openId:'a',badgeUnlocks:{first_class_water:{acquiredAt:'previous'}}},
    'commanders/a':{lastUpdatedAt:now,scoreSyncId:'sync',characters:[{name_code:fire.nameCode},{name_code:wind.nameCode}]},
    'open_id_bindings/a':{uid:'u'},
    'nikke_score_results/a':{syncId:'sync',status:'complete',results:{[fireKey]:item,[windKey]:item}},
    'nikke_score_distributions/element-fire':distribution([...Array(5).fill(101),...Array(95).fill(99)]),
    'nikke_score_distributions/element-wind':distribution([...Array(5).fill(101),100,...Array(94).fill(99)]),
  };
  const snapshot=id=>({data:()=>documents[id]});
  const readAll=async(...ids)=>ids.map(snapshot);
  const writes=[];
  const db={
    collection:name=>({
      doc:id=>name==='users'?{get:async()=>snapshot(name+'/'+id)}:name+'/'+id,
      where:()=>({limit:()=>({get:async()=>({empty:true})})}),
    }),
    getAll:readAll,
    runTransaction:fn=>fn({get:async()=>snapshot('users/u'),getAll:readAll,set:(ref,data,options)=>{writes.push({data,options});}}),
  };
  await evaluateAchievements(db,'u',comparison);
  assert.deepEqual(Object.keys(writes[0].data.badgeUnlocks),['first_class_fire']);
  assert.deepEqual(writes[0].options,{merge:true});
  writes.length=0;
  documents['open_id_bindings/a'].uid='another-user';
  await evaluateAchievements(db,'u',comparison);
  assert.equal(writes.length,0);
});
