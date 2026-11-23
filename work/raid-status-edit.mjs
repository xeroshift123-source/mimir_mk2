import fs from 'node:fs';
let p='src/data/raids.ts',s=fs.readFileSync(p,'utf8');s=s.replace('endsAt?:string;', 'endsAt?:string; completed?:boolean;');
const at=s.indexOf('export const raidHistory: RaidInfo[] = '),prefix=s.slice(0,at);const raids=JSON.parse(s.slice(at).replace('export const raidHistory: RaidInfo[] = ','').trim().replace(/;$/,''));
for(const raid of raids){const m=raid.period.match(/(\d+)\/(\d+)\([^)]*\) (\d+):(\d+) ~ (\d+)\/(\d+)\([^)]*\) (\d+):(\d+)/);if(m){const pad=x=>x.padStart(2,'0');raid.startsAt=`2026-${pad(m[1])}-${pad(m[2])}T${pad(m[3])}:${pad(m[4])}:00+09:00`;raid.endsAt=`2026-${pad(m[5])}-${pad(m[6])}T${pad(m[7])}:${pad(m[8])}:00+09:00`;}else if(raid.type==='union'){raid.completed=true;}}
fs.writeFileSync(p,prefix+'export const raidHistory: RaidInfo[] = '+JSON.stringify(raids,null,2)+';\n');
fs.writeFileSync('src/raid-countdown.ts',`import type {RaidInfo} from './data/raids';
const clock=(milliseconds:number)=>{
 const seconds=Math.max(0,Math.ceil(milliseconds/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
};
export function raidCountdown(raid:Pick<RaidInfo,'startsAt'|'endsAt'|'completed'>,now=Date.now()):string|null{
 const start=Date.parse(raid.startsAt??''),end=Date.parse(raid.endsAt??'');
 if(raid.completed)return '종료됨';
 if(Number.isFinite(start)&&Number.isFinite(end)&&start>=end)return null;
 if(Number.isFinite(start)&&now<start)return '시작까지 '+clock(start-now);
 if(Number.isFinite(end)&&now>=end)return '종료됨';
 if(Number.isFinite(start)&&Number.isFinite(end))return '종료까지 '+clock(end-now);
 return null;
}
`);
p='src/home-raids.ts';s=fs.readFileSync(p,'utf8').replaceAll('raidRemaining','raidCountdown').replace("node.textContent=remaining?'종료까지 '+remaining:'';","node.textContent=remaining??'';");fs.writeFileSync(p,s);
p='src/home-raids.css';s=fs.readFileSync(p,'utf8').replace('letter-spacing:.3px;flex-shrink:0}', 'letter-spacing:.3px;flex-shrink:0;text-align:center}');fs.writeFileSync(p,s);
