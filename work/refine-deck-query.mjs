import fs from 'node:fs';const p='src/firebase-client.ts';let s=fs.readFileSync(p,'utf8');const start=s.indexOf('let deckCache:'),end=s.indexOf('async function publish(',start);s=s.slice(0,start)+`type DeckCache={rows:ReturnType<typeof savedDeck>[];cursor?:QueryDocumentSnapshot;done:boolean;loadedAt:number;inFlight?:Promise<void>};
const deckCaches=new Map<string,DeckCache>();
function invalidateDecks(){deckCaches.clear();}
async function listDecks(params:URLSearchParams){
 const ranking=params.get('sort')==='score',key=ranking?'score':'latest';
 let cache=deckCaches.get(key);if(!cache||Date.now()-cache.loadedAt>60000){cache={rows:[],done:false,loadedAt:Date.now()};deckCaches.set(key,cache);}const current=cache;
 const offset=Math.max(0,Number(params.get('offset'))||0),include=(params.get('include')??'').split(',').filter(Boolean),exclude=(params.get('exclude')??'').split(',').filter(Boolean);
 const matches=()=>{const rows=current.rows.filter(row=>{const ids=new Set(row.deck.squads.flat());return (!params.get('season')||row.season===params.get('season'))&&(!params.get('type')||row.deck.type===params.get('type'))&&include.every(id=>ids.has(id))&&!exclude.some(id=>ids.has(id));});return ranking?rows.sort((a,b)=>(b.upvotes-b.downvotes)-(a.upvotes-a.downvotes)||b.createdAt.localeCompare(a.createdAt)):rows;};
 let rows=matches();
 while(!current.done){
  // Unseen net votes cannot exceed their upvotes. Stop as soon as the requested
  // ranking page is provably complete, rather than fetching the entire library.
  const cutoff=rows[offset+20],last=current.rows.at(-1);
  if(rows.length>offset+20&&(!ranking||(last&&cutoff&&last.upvotes<cutoff.upvotes-cutoff.downvotes)))break;
  if(!current.inFlight){current.inFlight=(async()=>{const page=await getDocs(query(collection(db,'shared_decks'),orderBy(ranking?'upvotes':'createdAt','desc'),...(current.cursor?[startAfter(current.cursor)]:[]),limit(40)));current.rows.push(...page.docs.map(d=>savedDeck(d.id,d.data())));current.cursor=page.docs.at(-1)??current.cursor;current.done=page.size<40;})().finally(()=>{current.inFlight=undefined;});}
  await current.inFlight;rows=matches();
 }
 return {items:rows.slice(offset,offset+20).map(row=>({...row,myVote:votes.get(row.id)??0})),hasMore:rows.length>offset+20||!current.done};
}
`+s.slice(end);s=s.replaceAll('deckCache.loadedAt=0','invalidateDecks()');s=s.replace("const row=deckCache.rows.find(r=>r.id===id);if(row)Object.assign(row,{upvotes:result.upvotes,downvotes:result.downvotes});", "invalidateDecks();");fs.writeFileSync(p,s);
