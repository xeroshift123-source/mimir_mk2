import {chromium} from 'file:///C:/Users/xeros/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try{
const page=await browser.newPage();
// Preview only: force the AZX threshold without changing application code or account data.
await page.route('**/src/nikke-license.ts',async route=>{const response=await route.fetch();const body=(await response.text()).replace(/const cp\s*=\s*level40Cp\(g\);/,'const cp = 80000;');await route.fulfill({response,body});});
await page.goto('http://127.0.0.1:5173/');
const result=await page.evaluate(async()=>{
 const [{captureLicense},{demoGrowth},{level40Cp},catalog]=await Promise.all([import('/src/nikke-license.ts'),import('/src/profile-data.ts'),import('/src/profile-controls.ts'),fetch('/data/nikkes.json').then(r=>r.json())]);
 const g=demoGrowth(catalog)[0];g.nikke=catalog.find(n=>n.id==='brid_silent_track');g.isDemo=true;g.grade=3;g.core=7;g.bond=40;g.skills=[10,10,10];g.research={common:100,role:100,company:100};g.cube={name:'재장전',level:15};g.collection={rank:'SR',level:15};g.score=null;
 for(const eq of g.equipment){eq.level=5;eq.options=[{name:'우월 코드',value:29.16,tier:15},{name:'공격력',value:14.63,tier:15},{name:'장탄 수',value:85.37,tier:15}];}
 const blob=await captureLicense(g);return {cp:level40Cp(g),bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))};
});await fs.writeFile('work/brid-silent-track-license-example.png',Buffer.from(result.bytes));console.log(JSON.stringify({cp:result.cp,path:'work/brid-silent-track-license-example.png'}));
}finally{await browser.close();}

