import {accountError,accountReady,accountSession,api,isTestAccount,refreshAccount,showAccountDialog,usesFirebase} from './account-client';
import {loadingMarkup} from './loading';
import {scoreColor} from './statistics-color';
import {showRepresentativeBadge} from './representative-badge';
import './union-page.css';

const elements = [['fire','Fire','작열'],['water','Water','수냉'],['wind','Wind','풍압'],
 ['electric','Electric','전격'],['iron','Iron','철갑']] as const;
type Element = typeof elements[number][0];
type Settings = {average:boolean;individual:boolean};
type ElementSummary = {average:number|null;topPercent:number|null;count:number};
type Roster = {status:'no-union'} | {status:'no-server'} | {
 status:'ready';
 union:string;
 server:string;
 elements:Record<Element,ElementSummary>;
 members:{nickname:string;own:boolean;representativeBadgeId?:string|null;scores:Partial<Record<Element,number>>|null;topPercents?:Partial<Record<Element,number|null>>}[];
};
const number = (value:number,digits=2) => value.toLocaleString('ko-KR',{maximumFractionDigits:digits});
const selectedAccount = () => accountSession.accounts.find(account=>account.selected)??accountSession.accounts[0];
const supported = () => usesFirebase&&!isTestAccount();

const rosterLifetime=60_000;
let cachedRoster:{key:string;expires:number;request:Promise<{data:Roster}>}|undefined;
function clearRoster(){cachedRoster=undefined;}
for(const event of ['mimir-account-auth-changed','mimir-account-profile-changed','mimir-badges-changed']){
 document.addEventListener(event,clearRoster);
}
document.addEventListener('mimir-account-changed',()=>{
 if(cachedRoster?.key!==JSON.stringify([accountSession.user?.id,selectedAccount()?.id]))clearRoster();
});
function readRoster(openId:string){
 const key=JSON.stringify([accountSession.user?.id,openId]);
 if(cachedRoster?.key===key&&performance.now()<cachedRoster.expires)return cachedRoster.request;
 const request=api<{data:Roster}>('/union/members',{openId});
 // Pending callers share the request. Start the reuse window only after success.
 cachedRoster={key,expires:Infinity,request};
 void request.then(()=>{
  if(cachedRoster?.request===request)cachedRoster.expires=performance.now()+rosterLifetime;
 },()=>{if(cachedRoster?.request===request)clearRoster();});
 return request;
}

export async function mountUnionPage(root:HTMLElement,active:()=>boolean){
 root.innerHTML='<nav class="account-breadcrumb" aria-label="현재 위치"><a href="#">커맨드 센터</a><span aria-hidden="true">/</span><span aria-current="page">유니온</span></nav><header class="my-heading"><h1>유니온</h1></header><section class="union-content" aria-label="유니온 정보"></section>';
 const content=root.querySelector<HTMLElement>('.union-content')!;
 const showMessage=(message:string)=>{
  const paragraph=document.createElement('p');
  paragraph.setAttribute('role','status');
  paragraph.textContent=message;
  content.replaceChildren(paragraph);
 };
 const linkAccount=()=>{
  const link=document.createElement('a');
  link.href='#/account';
  link.textContent='내 정보로 이동';
  content.append(link);
 };
 content.innerHTML=loadingMarkup('유니온을 불러오는 중…');
 await accountReady;
 if(!active())return;
 if(accountError){showMessage(accountError);return;}
 if(!accountSession.user){
  showMessage('로그인하고 같은 유니온의 지휘관을 확인하세요.');
  const button=document.createElement('button');
  button.className='primary';
  button.textContent='로그인';
  button.onclick=()=>showAccountDialog();
  content.append(button);
  return;
 }
 const account=selectedAccount();
 if(!account){showMessage('내 정보에서 BLABLALINK 계정을 연동해 주세요.');linkAccount();return;}
 if(!supported()){showMessage('유니온 조회는 미미르 실계정에서 사용할 수 있어요.');return;}
 try{
  const {data}=await readRoster(account.id);
  if(!active())return;
  if(data.status!=='ready'){
   showMessage(data.status==='no-union'?'저장된 유니온이 없어요. 가입했다면 지휘관 정보를 동기화해 주세요.':'저장된 정보에서 서버를 확인할 수 없어요. 아래에서 지휘관 정보를 동기화해 주세요.');
   const sync=document.createElement('button');
   sync.className='primary';
   sync.textContent='지휘관 정보 동기화';
   const status=document.createElement('div');
   status.setAttribute('role','status');
   sync.onclick=async()=>{
    sync.disabled=true;
    status.innerHTML=loadingMarkup('지휘관 정보를 동기화하는 중…');
    try{
     await refreshAccount();
     if(active())await mountUnionPage(root,active);
    }catch(error){
     if(!active())return;
     status.textContent=error instanceof Error?error.message:'지휘관 정보 동기화에 실패했어요.';
     sync.disabled=false;
    }
   };
   content.append(sync,status);
   linkAccount();
   return;
  }
  renderRoster(content,data);
 }catch(error){
  if(!active())return;
  showMessage(error instanceof Error?error.message:'유니온을 불러오지 못했어요.');
  const retry=document.createElement('button');
  retry.className='primary';
  retry.textContent='다시 시도';
  retry.onclick=()=>void mountUnionPage(root,active);
  content.append(retry);
 }
}

function renderRoster(content:HTMLElement,data:Extract<Roster,{status:'ready'}>){
 content.innerHTML='<header class="union-summary"><div><h2></h2><p></p></div><div class="union-count"></div></header>'+
  '<section class="union-panel"><h2>속성별 미미르 스코어</h2><p>전체 미미르 유효 계정 대비 · 평균 반영에 동의한 지휘관 기준</p>'+
  '<div class="union-strength"></div><div class="union-ranks"></div></section>'+
  '<section class="union-panel"><h2>연동 지휘관</h2><div class="union-members"></div></section>';
 content.querySelector('.union-summary h2')!.textContent=data.union;
 content.querySelector('.union-summary p')!.textContent=data.server+' 서버';
 content.querySelector('.union-count')!.innerHTML='<span>미미르 연동</span><strong>'+data.members.length+' / 32명</strong>';
 const ranked=elements.filter(([key])=>data.elements[key].topPercent!==null)
  .sort(([a],[b])=>data.elements[a].topPercent!-data.elements[b].topPercent!);
 const best=ranked[0],worst=ranked.at(-1);
 if(best&&worst&&data.elements[best[0]].topPercent!==data.elements[worst[0]].topPercent){
  content.querySelector('.union-strength')!.textContent='가장 높은 속성 '+best[2]+' · 가장 낮은 속성 '+worst[2];
 }
 content.querySelector('.union-ranks')!.innerHTML=elements.map(([key,icon,label])=>{
  const {average,topPercent,count}=data.elements[key];
  const strength=topPercent===null?0:100-topPercent;
  const rank=topPercent===null?(average===null?'참여 5명 필요':'전체 비교 대기'):'상위 '+number(topPercent,1)+'%';
  return `<div class="union-rank">
   <strong class="union-element"><img src="/assets/icons/elements/icon-elements-${icon}.webp" alt=""/>${label}</strong>
   <div><span class="union-rank-label">${rank}</span><div class="union-track" aria-hidden="true"><i style="width:${strength}%;background:${scoreColor(strength)}"></i></div></div>
   <small>${average===null?'':number(average)+'점 · '}${count}명 기준</small>
  </div>`;
 }).join('');
 const list=content.querySelector('.union-members')!;
 for(const member of data.members){
  const identity=document.createElement('span');
  identity.className='union-member-identity';
  const avatar=document.createElement('span');
  avatar.className='union-member-avatar';
  avatar.setAttribute('aria-hidden','true');
  const initial=document.createElement('span');
  initial.textContent=Array.from(member.nickname.trim())[0]?.toUpperCase()??'M';
  avatar.append(initial);
  identity.append(avatar,member.nickname);
  if(member.scores===null){
   const row=document.createElement('div');
   row.className='union-member-private';
   row.append(identity);
   list.append(row);
   void showRepresentativeBadge(avatar,member.representativeBadgeId);
   continue;
  }
  const row=document.createElement('details');
  row.open=window.matchMedia('(min-width: 760px)').matches;
  const summary=document.createElement('summary');
  summary.append(identity);
  const scores=document.createElement('div');
  scores.className='union-member-scores';
  scores.innerHTML=memberScoreGraphs(member.scores,member.topPercents);
  row.append(summary,scores);
  list.append(row);
  void showRepresentativeBadge(avatar,member.representativeBadgeId);
 }
}

export function memberScoreGraphs(scores:Partial<Record<Element,number>>,topPercents:Partial<Record<Element,number|null>>={}){
 return elements.map(([key,icon,label])=>{
  const score=scores[key], top=topPercents[key];
  const strength=top==null?0:100-top;
  const rank=top==null?(score===undefined?'점수 없음':'전체 비교 대기'):'상위 '+number(top,1)+'%';
  return `<div class="union-rank">
   <strong class="union-element"><img src="/assets/icons/elements/icon-elements-${icon}.webp" alt=""/>${label}</strong>
   <div><span class="union-rank-label">${rank}</span><div class="union-track" aria-hidden="true"><i style="width:${strength}%;background:${scoreColor(strength)}"></i></div></div>
   <small>${score===undefined?'—':number(score)+'점'}</small>
  </div>`;
 }).join('');
}

export async function mountUnionSettings(root:HTMLElement){
 const account=selectedAccount();
 if(!accountSession.user||!account||!supported())return;
 root.hidden=false;
 root.innerHTML='<h2>유니온 스코어 공개 설정</h2><p class="union-settings-account"></p>'+
  '<form><fieldset disabled><label><input type="checkbox" name="average"/> 유니온 평균에 내 점수 반영</label>'+
  '<label><input type="checkbox" name="individual"/> 유니온원에게 내 점수 공개</label>'+
  '<button class="primary" type="submit" disabled>저장</button></fieldset><p role="status"></p></form>';
 root.querySelector('.union-settings-account')!.textContent=account.nickname+' · '+account.server+' 서버';
 const form=root.querySelector('form')!;
 const fieldset=form.querySelector('fieldset')!;
 const button=form.querySelector('button')!;
 const status=form.querySelector('[role=status]')!;
 const average=form.querySelector<HTMLInputElement>('[name=average]')!;
 const individual=form.querySelector<HTMLInputElement>('[name=individual]')!;
 let saved:Settings;
 const setSaved=(data:Settings)=>{
  saved=data;
  average.checked=data.average;
  individual.checked=data.individual;
  button.disabled=true;
 };
 const load=async()=>{
  status.textContent='설정을 불러오는 중…';
  try{
   const {data}=await api<{data:Settings}>('/union/settings',{openId:account.id});
   setSaved(data);
   fieldset.disabled=false;
   status.textContent='';
  }catch{
   status.textContent='공개 설정을 불러오지 못했어요.';
   const retry=document.createElement('button');
   retry.type='button';
   retry.textContent='다시 시도';
   retry.onclick=()=>void load();
   status.append(' ',retry);
  }
 };
 form.onchange=()=>{button.disabled=average.checked===saved.average&&individual.checked===saved.individual;};
 form.onsubmit=async event=>{
  event.preventDefault();
  if(fieldset.disabled||button.disabled)return;
  fieldset.disabled=true;
  status.textContent='저장 중…';
  try{
   const settings={average:average.checked,individual:individual.checked};
   const {data}=await api<{data:Settings}>('/union/settings',{openId:account.id,settings});
   clearRoster();
   setSaved(data);
   status.textContent='저장했어요.';
  }catch{
   status.textContent='저장 결과를 확인하지 못했어요. 다시 시도해 주세요.';
  }finally{fieldset.disabled=false;}
 };
 await load();
}
