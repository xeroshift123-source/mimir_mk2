import fs from 'node:fs';
let p='src/data/raids.ts',s=fs.readFileSync(p,'utf8');s=s.replace("period:string; imagePath:string;", "period:string; startsAt?:string; endsAt?:string; imagePath:string;");s=s.replace('"id": "solo-15",','"id": "solo-15",\n    "startsAt": "2026-11-12T12:00:00+09:00",\n    "endsAt": "2026-11-19T04:59:00+09:00",');fs.writeFileSync(p,s);
fs.writeFileSync('src/raid-countdown.ts',`import type {RaidInfo} from './data/raids';
// Explicit timestamps avoid guessing missing years, end dates or the viewer's timezone.
export function raidRemaining(raid:Pick<RaidInfo,'startsAt'|'endsAt'>,now=Date.now()):string|null{
 const start=Date.parse(raid.startsAt??''),end=Date.parse(raid.endsAt??'');
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||now<start||now>=end)return null;
 const seconds=Math.ceil((end-now)/1000);
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
`);
p='src/home-raids.ts';s=fs.readFileSync(p,'utf8');s="import {raidRemaining} from './raid-countdown';\n"+s;s=s.replace('</p>${raid.type===', '</p><p class="raid-countdown" data-countdown="${esc(raid.id)}" hidden></p>${raid.type===');
s=s.replace(" const step=(delta:number)",` function updateCountdowns(){
  const now=Date.now();root.querySelectorAll<HTMLElement>('[data-countdown]').forEach(node=>{
   const raid=raidHistory.find(r=>r.id===node.dataset.countdown),remaining=raid?raidRemaining(raid,now):null;
   node.hidden=remaining===null;node.textContent=remaining?'종료까지 '+remaining:'';
  });
 }
 const timer=window.setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}if(!document.hidden)updateCountdowns();},1000);
 const visibility=()=>{if(!root.isConnected){document.removeEventListener('visibilitychange',visibility);return;}updateCountdowns();};
 document.addEventListener('visibilitychange',visibility);
 const step=(delta:number)`);
s=s.replace("  root.querySelector('#raid-position')!.textContent=(index+1)+' / '+list.length;", "  root.querySelector('#raid-position')!.textContent=(index+1)+' / '+list.length;\n  updateCountdowns();");
fs.writeFileSync(p,s);
fs.appendFileSync('src/home-raids.css','\n.raid-carousel .raid-slide .raid-countdown{margin:4px 0 12px;color:var(--accent-text,#c66b24);font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.3px;flex-shrink:0}\n.raid-countdown[hidden]{display:none}\n');
