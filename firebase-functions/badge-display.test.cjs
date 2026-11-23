const {test}=require('node:test'),assert=require('node:assert/strict');const {validateDisplay,saveDisplay}=require('./badge-display');
test('ten earned badges accepted, excess and unearned rejected',()=>{const ids=Array.from({length:10},(_,i)=>'badge'+i),unlocks=Object.fromEntries(ids.map(id=>[id,{}]));assert.deepEqual(validateDisplay(ids,unlocks),ids);assert.throws(()=>validateDisplay([...ids,'x'],unlocks));assert.throws(()=>validateDisplay(['x'],unlocks));});
test('unchanged showcase does not write; changed showcase uses one transaction',async()=>{let reads=0,writes=0;const db={collection:()=>({doc:()=>({})}),runTransaction:async f=>f({get:async()=>{reads++;return {data:()=>({displayedBadgeIds:['a'],badgeUnlocks:{a:{},b:{}}})};},set:()=>writes++})};await saveDisplay(db,'uid',['a']);assert.equal(writes,0);await saveDisplay(db,'uid',['b']);assert.equal(writes,1);assert.equal(reads,2);});

test('representative badge saves only earned IDs and can be reset independently',async()=>{
 const {saveRepresentative}=require('./badge-display');
 const data={badgeUnlocks:{a:{}},displayedBadgeIds:['a']};
 let writes=0;
 const db={collection:()=>({doc:()=>({})}),runTransaction:async run=>run({
  get:async()=>({data:()=>data}),
  set:(_ref,patch)=>{Object.assign(data,patch);writes++;}
 })};
 await assert.rejects(saveRepresentative(db,'uid','missing'),{status:400});
 assert.equal(await saveRepresentative(db,'uid','a'),'a');
 await saveRepresentative(db,'uid','a');
 assert.equal(await saveRepresentative(db,'uid',null),null);
 assert.equal(writes,2);
 assert.deepEqual(data.displayedBadgeIds,['a']);
});

test('worldcup badge replacement preserves other unlocks and clears the old representative',async()=>{
 const {saveWorldcupBadge}=require('./worldcup-badge');
 const {sizes}=require('./worldcup-catalog.json');
 const [total,ids]=Object.entries(sizes)[0];
 const winner=ids[0],old='worldcup_'+ids[1],badge='worldcup_'+winner;
 const data={badgeUnlocks:{level_600:{},[old]:{}},displayedBadgeIds:['level_600',old],representativeBadgeId:old};
 let writes=0;
 const db={collection:()=>({doc:()=>({})}),runTransaction:async run=>run({
  get:async()=>({exists:true,data:()=>data}),
  update:(_ref,patch)=>{Object.assign(data,patch);writes++;}
 })};
 const result={total:Number(total),picks:Number(total)-1,round:9,pool:[winner],next:[],index:0};
 await assert.rejects(saveWorldcupBadge(db,'uid',{...result,picks:0}),{status:400});
 assert.equal(await saveWorldcupBadge(db,'uid',result),badge);
 assert.equal(await saveWorldcupBadge(db,'uid',result),badge);
 assert.deepEqual(Object.keys(data.badgeUnlocks),['level_600',badge]);
 assert.deepEqual(data.displayedBadgeIds,['level_600']);
 assert.equal(data.representativeBadgeId,null);
 assert.equal(writes,1);
});
