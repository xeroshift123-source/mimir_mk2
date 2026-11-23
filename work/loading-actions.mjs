import fs from 'node:fs';
fs.appendFileSync('src/loading.css',`\n[data-loading="true"]::before{content:"";display:inline-block;width:16px;height:16px;box-sizing:border-box;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-3px;margin-right:8px;animation:mimir-loading-spin .75s linear infinite}
@media(prefers-reduced-motion:reduce){[data-loading="true"]::before{animation:none}}
`);
const edit=(p,fn)=>{let s=fs.readFileSync('src/'+p,'utf8');fs.writeFileSync('src/'+p,fn(s));};
edit('deck-publish.ts',s=>"import {loadingMarkup} from './loading';\n"+s.replace("busy=true;d.querySelectorAll", "busy=true;d.querySelector('[role=status]')!.innerHTML=loadingMarkup('저장 중…');d.querySelectorAll"));
edit('entertainment.ts',s=>s.replace("status.textContent='';try{const [sim", "status.innerHTML=loadingMarkup('준비 중…');try{const [sim").replace('if(isCurrent())blackButton.disabled=false;',"if(isCurrent()){blackButton.disabled=false;if(status.querySelector('.loading-message'))status.textContent='';}").replace("worldcupButton.disabled=true;try", "worldcupButton.disabled=true;worldcupButton.dataset.loading='true';try").replace('if(isCurrent())worldcupButton.disabled=false;',"if(isCurrent()){worldcupButton.disabled=false;delete worldcupButton.dataset.loading;}"));
edit('tier-maker.ts',s=>s.replace("b.disabled=true;status('티어표 이미지를 만드는 중…');", "b.disabled=true;root.querySelector('.tier-status')!.innerHTML=loadingMarkup('티어표 이미지를 만드는 중…');"));
edit('my-nikke.ts',s=>s.replace("b.disabled=true;void readSavedAccount()", "b.disabled=true;b.dataset.loading='true';void readSavedAccount()").replace("b.textContent=error.message;});break;case 'empty'", "b.textContent=error.message;}).finally(()=>{b.disabled=false;delete b.dataset.loading;});break;case 'empty'"));
for(const file of ['tier-capture.ts','nikke-license.ts'])edit(file,s=>s.replace(/(button|b)\.disabled=true;/g,(_,v)=>`${v}.disabled=true;${v}.dataset.loading='true';`).replace(/(button|b)\.disabled=false;/g,(_,v)=>`${v}.disabled=false;delete ${v}.dataset.loading;`));
// Global account requests already share the same pending UI; reuse its spinner design.
edit('account-client.ts',s=>s.replace("class=\"account-spinner\"", "class=\"loading-spinner\""));
