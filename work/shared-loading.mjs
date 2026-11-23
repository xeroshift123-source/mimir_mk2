import fs from 'node:fs';
fs.writeFileSync('src/loading.ts',`const escapeLoadingText=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const loadingSpinner='<span class="loading-spinner" aria-hidden="true"></span>';
export const loadingMarkup=(text:string)=>'<span class="loading-message" role="status">'+loadingSpinner+'<span>'+escapeLoadingText(text)+'</span></span>';
`);
fs.writeFileSync('src/loading.css',`.loading-spinner{display:inline-block;width:16px;height:16px;flex:none;box-sizing:border-box;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-3px;animation:mimir-loading-spin .75s linear infinite}
.loading-message{display:inline-flex;align-items:center;gap:8px;max-width:100%;vertical-align:middle}
@keyframes mimir-loading-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.loading-spinner{animation:none}}
`);
const files=fs.readdirSync('src').filter(p=>p.endsWith('.ts')&&p!=='loading.ts');
for(const f of files){const p='src/'+f;let s=fs.readFileSync(p,'utf8'),before=s;
// Only actual pending text in HTML; error and empty states stay unchanged.
s=s.replace(/>([^<>`\n]*?(?:불러오는 중|준비하는 중|캡처하는 중|만드는 중)…)</g,(_,label)=>'>${loadingMarkup('+JSON.stringify(label)+')}<');
// Single-quoted HTML needs concatenation rather than template interpolation.
s=s.replace(/'([^'\n]*\$\{loadingMarkup\([^\n]*?)'/g,match=>{if(!match.includes('${loadingMarkup('))return match;return '`'+match.slice(1,-1)+'`';});
s=s.replace(/\.textContent='([^'\n]*(?:불러오는 중|준비하는 중|저장하는 중)…)'/g,(_,text)=>'.innerHTML=loadingMarkup('+JSON.stringify(text)+')');
if(f==='deck-library.ts')s=s.replace(".textContent=loading?'공유 덱을 불러오는 중…':error", ".innerHTML=loading?loadingMarkup('공유 덱을 불러오는 중…'):esc(error)");
if(f==='commander-journey.ts'){
s=s.replace("${busy?'저장 중…':'전시 저장'}","${busy?loadingMarkup('저장 중…'):'전시 저장'}");
s=s.replace('${esc(notice)}</p>`;};',"${saving?loadingMarkup(notice):esc(notice)}</p>`;};");
}
if(f==='account-client.ts')s=s.replace("${busy?'연결하는 중…':'계정 동기화'}","${busy?loadingMarkup('연결하는 중…'):'계정 동기화'}");
if(s!==before){s="import {loadingMarkup} from './loading';\n"+s;fs.writeFileSync(p,s);console.log(f);}
}
let main=fs.readFileSync('src/main.ts','utf8');main="import './loading.css';\n"+main;fs.writeFileSync('src/main.ts',main);
