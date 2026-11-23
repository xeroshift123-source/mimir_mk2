const fs=require('node:fs');
const path=require('node:path');
const catalog=require('../public/data/nikkes.json');
const npcs=require('../src/data/worldcup-npcs.json');
const sizes={};
for(const includeMassProduced of [false,true])for(const includeCollaboration of [false,true]){
 const eligible=catalog.filter(n=>(includeMassProduced||n.rank!=='R')&&(includeCollaboration||n.company!=='Abnormal')).map(n=>n.id);
 for(const size of [eligible.length,eligible.length+npcs.length]){
  sizes[size]=[...new Set([...(sizes[size]??[]),...eligible])].sort();
 }
}
const entries=Object.entries(sizes).map(([size,ids])=>'    '+JSON.stringify(size)+': '+JSON.stringify(ids));
fs.writeFileSync(path.join(__dirname,'../firebase-functions/worldcup-catalog.json'),'{\n  "sizes": {\n'+entries.join(',\n')+'\n  }\n}\n');
