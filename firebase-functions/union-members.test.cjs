'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {unionMembers, unionSettings} = require('./union-members');
const {comparison} = require('./comparisons');
const {POLICY_HASH} = require('./nikkeScoreAdapter');

function fixture(){
 const now = Date.now();
 const rows = new Map();
 const reads = [];
 const put = (collection,id,data) => rows.set(collection+'/'+id,data);
 const ref = (collection,id) => ({collection,id});
 const get = ref => {
  reads.push(ref);
  const data = rows.get(ref.collection+'/'+ref.id);
  return {ref,id:ref.id,exists:data!==undefined,data:()=>data,get:key=>data?.[key]};
 };
 for(let i=0;i<8;i++){
  const id='open'+i, uid='user'+i;
  put('users',uid,{openId:id,representativeBadgeId:'badge',badgeUnlocks:i===1?{badge:{}}:{},unionScoreSharing:i===0?undefined:{
   [id]:{average:i<=5,individual:i===6},
  }});
  if(i!==7)put('open_id_bindings',id,{uid});
  put('commanders',id,{nickname:'Commander '+i,union:'Union',server:'한국',
   scoreSyncId:'sync',characters:[],lastUpdatedAt:now});
  put('nikke_score_results',id,{syncId:'sync',status:'complete',results:{}});
 }
 put('commanders','foreign',{nickname:'Foreign',union:'Union',server:'일본'});
 put('nikke_score_distributions','element-fire',{
  policyHash:POLICY_HASH,generatedAtMs:now,damages:Array(20).fill(10),
 });
 const db={
  collection(collection){
   const filters=[];
   const query={
    doc:id=>({...ref(collection,id),get:async()=>get(ref(collection,id))}),
    where(key,operator,value){assert.equal(operator,'==');filters.push([key,value]);return query;},
    select(){return query;},
    async get(){
     const prefix=collection+'/';
     const docs=[...rows].filter(([path,data])=>path.startsWith(prefix)&&filters.every(([key,value])=>data[key]===value))
      .map(([path])=>get(ref(collection,path.slice(prefix.length))));
     return {docs};
    },
   };
   return query;
  },
  async getAll(...refs){return refs.filter(r=>r.collection).map(get);},
  async runTransaction(callback){
   return callback({getAll:db.getAll,set(user,patch,options){
    assert.equal(options.merge,true);
    const old=get(user).data();
    put(user.collection,user.id,{...old,unionScoreSharing:{...old.unionScoreSharing,...patch.unionScoreSharing}});
   }});
  },
 };
 return {db,now,reads,put};
}

test('same-server linked accounts are counted with own account, and sharing controls server output',async()=>{
 const {db,now,reads} = fixture();
 const result = await unionMembers(db,'user0','open0',comparison,now);
 assert.equal(result.members.length,7);
 assert.deepEqual(result.members[0],{nickname:'Commander 0',own:true,representativeBadgeId:null,scores:null});
 assert.equal(result.members[1].representativeBadgeId,'badge');
 assert.equal(result.members[1].scores,null);
 assert.equal(result.members[1].topPercents,undefined);
 assert.equal(result.members[6].scores.fire,0);
 assert.equal(result.members[6].topPercents.fire,100);
 assert.deepEqual(result.elements.fire,{average:0,count:5,topPercent:100});
 assert.equal(result.elements.water.topPercent,null);
 assert.ok(!reads.some(ref=>ref.collection==='nikke_score_results'&&ref.id==='open0'));
});

test('roster sorts by descending synchro level, then name, including the selected commander',async()=>{
 const {db,now,put}=fixture();
 for(const [id,level] of [[0,100],[1,450],[2,'450']]){
  put('commanders','open'+id,{nickname:'Commander '+id,union:'Union',server:'한국',synchroLevel:level});
 }
 const result=await unionMembers(db,'user0','open0',comparison,now);
 assert.deepEqual(result.members.map(member=>member.nickname),[1,2,0,3,4,5,6].map(i=>'Commander '+i));
});

test('opt-out suppresses an under-threshold average while independent individual sharing still works',async()=>{
 const {db,now} = fixture();
 assert.deepEqual(await unionSettings(db,'user0','open0'),{average:false,individual:false});
 await unionSettings(db,'user1','open1',{average:false,individual:true});
 const result = await unionMembers(db,'user0','open0',comparison,now);
 assert.deepEqual(result.elements.fire,{average:null,count:4,topPercent:null});
 assert.equal(result.members[1].scores.fire,0);
 await assert.rejects(unionMembers(db,'user0','open1',comparison,now),{status:403});
 await assert.rejects(unionSettings(db,'user0','open1',{average:true,individual:true}),{status:403});
});

test('legacy area codes match regional labels without admitting unknown or different servers',async()=>{
 const {db,now,put} = fixture();
 const profile = {union:'Union',scoreSyncId:'sync',characters:[],lastUpdatedAt:now};
 put('commanders','open0',{...profile,nickname:'Commander 0',server:'기타 ()',area_id:83});
 put('commanders','open1',{...profile,nickname:'Commander 1',server:'기타 (83)'});
 put('commanders','open2',{...profile,nickname:'Commander 2',server:83});
 put('commanders','open3',{...profile,nickname:'Commander 3',server:'기타 ()'});
 put('commanders','open4',{...profile,nickname:'Commander 4',server:'84'});
 const result = await unionMembers(db,'user0','open0',comparison,now);
 assert.equal(result.server,'한국');
 assert.deepEqual(result.members.map(member=>member.nickname),
  ['Commander 0','Commander 1','Commander 2','Commander 5','Commander 6']);
 assert.equal(result.elements.fire.count,3);
 put('commanders','open0',{...profile,nickname:'Commander 0',server:'기타 ()'});
 assert.deepEqual(await unionMembers(db,'user0','open0',comparison,now),{status:'no-server'});
});
