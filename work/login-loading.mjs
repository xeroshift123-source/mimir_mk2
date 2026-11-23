import fs from 'node:fs';const p='src/account-client.ts';let s=fs.readFileSync(p,'utf8');s=s.replace("let challenge='',profileUrl='',busy=false,notice=accountError;","let challenge='',profileUrl='',busy=false,pendingLabel='처리 중…',notice=accountError;");
s=s.replace('void updateShowcase();};','paintBusy();void updateShowcase();};');
const old=" const run=async(work:()=>Promise<void>)=>{if(busy)return;busy=true;dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{if(b.dataset.account!=='close')b.disabled=true;});try{await work();}catch(e){notice=e instanceof Error?e.message:'요청을 처리하지 못했어요.';}finally{busy=false;if(dialog.isConnected)render();}};";
const replacement=` function paintBusy(){
  dialog.setAttribute('aria-busy',String(busy));if(!busy)return;
  dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{if(b.dataset.account!=='close')b.disabled=true;});
  const spinner='<span class="account-spinner" aria-hidden="true"></span>';
  const status=dialog.querySelector<HTMLElement>('.account-status');if(status){status.classList.add('is-loading');status.innerHTML=spinner+'<span>'+esc(pendingLabel)+'</span>';}
  if(pendingLabel==='로그인 중…'){
   const login=dialog.querySelector<HTMLButtonElement>('[data-account="google-login"]');
   if(login){login.setAttribute('aria-busy','true');login.innerHTML=spinner+'<span>로그인 중…</span>';}
  }
 }
 const run=async(work:()=>Promise<void>,label='처리 중…')=>{if(busy)return;busy=true;pendingLabel=label;paintBusy();try{await work();}catch(e){notice=e instanceof Error?e.message:'요청을 처리하지 못했어요.';}finally{busy=false;if(dialog.isConnected)render();}};`;
if(!s.includes(old))throw Error('run anchor missing');s=s.replace(old,replacement);
s=s.replace("if(!page)close();location.hash='/account';}});return;case 'dev-login'", "if(!page)close();location.hash='/account';}},'로그인 중…');return;case 'dev-login'");
fs.writeFileSync(p,s);
fs.appendFileSync('src/account.css',`\n.account-spinner{display:inline-block;width:17px;height:17px;flex:none;box-sizing:border-box;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:account-spin .75s linear infinite}
.account-google[aria-busy=true],.account-status.is-loading{display:flex;align-items:center;justify-content:center;gap:9px}
.account-status.is-loading{justify-content:flex-start;min-height:24px;color:var(--text);font-weight:600}
.account-google[aria-busy=true]:disabled{opacity:1;cursor:wait}
@keyframes account-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.account-spinner{animation:none}}
`);
