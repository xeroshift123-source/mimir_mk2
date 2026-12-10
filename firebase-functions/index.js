const functions=require('firebase-functions/v1');
const {bufferPowers}=require('./buffer-power.generated.cjs');
const admin=require('firebase-admin');
const {getFirestore}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const {createHandler}=require('./comparisons');
const {createProfileSharingHandler}=require('./profile-sharing');
admin.initializeApp();
exports.mimirProfileSharing=functions.runWith({timeoutSeconds:30,memory:'512MB'}).https.onRequest(createProfileSharingHandler({db:getFirestore('mimirdb'),verifyIdToken:token=>getAuth().verifyIdToken(token)}));
exports.getMimirScoreComparisons=functions.runWith({timeoutSeconds:60,memory:'512MB'}).https.onRequest(createHandler({db:getFirestore('mimirdb'),verifyIdToken:token=>getAuth().verifyIdToken(token)}));

// The legacy profile sync writes this pending snapshot atomically with the commander.
const {onDocumentWritten}=require('firebase-functions/v2/firestore');
const {syncCoopScores}=require('./coop-score');
const {syncWindScores,refreshWindDistributions}=require('./wind-score');
exports.scoreWindOnProfileSync=onDocumentWritten({
 region:'asia-northeast3',database:'mimirdb',document:'nikke_score_results/{openId}',timeoutSeconds:540,
 retry:true,maxInstances:2,concurrency:1,secrets:['DILDORO_API_KEY'],
},async event=>{
 const before=event.data?.before.data(),after=event.data?.after.data();
 if(!after?.syncId||!['complete','partial'].includes(after.status)||after.windExtension?.syncId===after.syncId)return;
 if(before?.syncId===after.syncId&&before.status===after.status)return;
 if(Date.now()-Date.parse(event.time)>3600000)return;
 const db=getFirestore('mimirdb'),openId=event.params.openId;
 const commander=(await db.collection('commanders').doc(openId).get()).data();
 await syncWindScores(db,event.data.after.ref,after.syncId,commander,process.env.DILDORO_API_KEY);
});
exports.refreshWindScoreDistributions=functions.runWith({timeoutSeconds:540,memory:'512MB'})
 .pubsub.schedule('every 6 hours').onRun(()=>refreshWindDistributions(getFirestore('mimirdb')));
exports.scoreCoopOnProfileSync=onDocumentWritten({
 database:'mimirdb',document:'nikke_score_results/{openId}',timeoutSeconds:540,
 retry:true,maxInstances:2,concurrency:1,secrets:['DILDORO_API_KEY'],
},async event=>{
 const after=event.data?.after.data();
 if(after?.status!=='pending'||!after.syncId||event.data.before.get('syncId')===after.syncId)return;
 if(Date.now()-Date.parse(event.time)>3600000)return;
 const db=getFirestore('mimirdb'),openId=event.params.openId;
 const commander=(await db.collection('commanders').doc(openId).get()).data();
 if(commander?.scoreSyncId!==after.syncId)return;
 await syncCoopScores(db,openId,commander,process.env.DILDORO_API_KEY);
});

// Keep population scans off the account and score-tab request paths.
exports.refreshCoopDistributions=functions.runWith({timeoutSeconds:540,memory:'512MB'}).pubsub.schedule('every 6 hours').onRun(async()=>{
 const db=getFirestore('mimirdb'),groups=new Map(),now=Date.now();
 const codes=Object.keys(require('./coop-targets.json'));
 const query=db.collectionGroup('targets').select('result','updatedAt');
 for await(const doc of query.stream()){
  if(!(doc.get('updatedAt')>=now-30*86400000)||doc.ref.parent.parent?.parent.path!=='mimir_coop_score_cache'||!codes.includes(doc.id))continue;
  const result=doc.get('result');
  if(result?.duration!==120||!Number.isFinite(result.score)||typeof result.version!=='string')continue;
  const versions=groups.get(doc.id)??{};
  (versions[result.version]??=[]).push(result.score);
  groups.set(doc.id,versions);
 }
 const batch=db.batch();
 for(const code of codes){
  const versions=groups.get(code)??{};
  for(const scores of Object.values(versions))scores.sort((a,b)=>a-b);
  batch.set(db.collection('mimir_coop_distributions').doc(code),{versions,updatedAt:now});
 }
 const powers={5169:[],5065:[],5130:[]};
 const commanders=db.collection('commanders').select('lastUpdatedAt','characters','recycleRoom','recycleRoomComplete');
 for await(const doc of commanders.stream()){
  const profile=doc.data(),updated=profile.lastUpdatedAt?.toMillis?.()??Number(profile.lastUpdatedAt);
  if(!(updated>=now-30*86400000&&updated<=now))continue;
  for(const [code,value] of Object.entries(bufferPowers(profile)))powers[code].push(value);
 }
 batch.set(db.collection('mimir_coop_distributions').doc('buffer-power'),{powers,updatedAt:now});
 await batch.commit();
});
const {createTimelineHandler}=require('./calculator-timeline');
exports.calculateMimirTimeline=functions.runWith({
 timeoutSeconds:140,memory:'512MB',maxInstances:1,secrets:['DILDORO_API_KEY'],
}).https.onRequest(createTimelineHandler({
 db:getFirestore('mimirdb'),
 verifyIdToken:token=>getAuth().verifyIdToken(token),
 getKey:()=>process.env.DILDORO_API_KEY,
}));
