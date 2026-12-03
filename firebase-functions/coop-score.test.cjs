const test=require('node:test'),assert=require('node:assert/strict');
const {syncCoopScores}=require('./coop-score');
const standards=Object.values(require('./nikkeScoreStandards.json'));
test('one sync batches iron dealers, matches unordered results and skips a completed delivery',async()=>{
 const codes=[5129,5175],base=standards.find(s=>s.characters.some(c=>c.name_code===5129));
 const profile={...base,recycleRoom:[1001,1101,1102,1103,1201,1202,1203,1204,1205].map(tid=>({tid,lv:50})),scoreSyncId:'sync',characters:codes.map(code=>standards.flatMap(s=>s.characters).find(c=>c.name_code===code))};
 const docs=new Map([['commanders/account',profile]]);
 const snap=p=>({data:()=>docs.get(p),get:k=>docs.get(p)?.[k]});
 const ref=p=>({p,get:async()=>snap(p),collection:k=>collection(p+'/'+k)});
 const collection=p=>({doc:k=>ref(p+'/'+k)});
 const db={collection,getAll:async(...refs)=>refs.map(r=>snap(r.p)),runTransaction:fn=>fn({get:r=>r.get(),set:(r,v)=>docs.set(r.p,v),delete:r=>docs.delete(r.p)})};
 const requests=[];
 const fetcher=async(_,opts)=>{
  const body=JSON.parse(opts.body);requests.push(body);
  return {ok:true,json:async()=>({calc_version:'v',items:body.items.slice().reverse().map(i=>({id:i.id,damage:i.target*10000+body.boss.core_size/100}))})};
 };
 await syncCoopScores(db,'account',profile,'test',fetcher);
 await syncCoopScores(db,'account',profile,'test',fetcher);
 assert.deepEqual(requests.map(r=>[r.level,r.duration,r.weakness,r.boss.core_size,r.items.length]),[[40,120,'iron',0,2],[40,120,'iron',100,2]]);
 for(const code of codes)assert.equal(docs.get('mimir_coop_score_cache/account/targets/'+code).result.score,(code*10000+.5)*25/1e8);
});
