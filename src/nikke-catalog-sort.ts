import {accountSession,readCommanderCharacters} from './account-client';
import type {Nikke} from './deck-model';

const rankOrder=['SSR','SR','R'];

export function mountNikkeCatalogSort(root:HTMLElement,isCurrent:()=>boolean,onChange:()=>void){
 const select=root.querySelector<HTMLSelectElement>('#nikke-sort')!;
 const powerOption=new Option('전투력순','combat');
 const combatByCode=new Map<number,number|null>();
 let edited=false,revision=0;
 select.addEventListener('change',()=>{
  edited=true;
  onChange();
 });

 async function sync(){
  const request=++revision;
  const characters=await readCommanderCharacters().catch(()=>[]);
  if(request!==revision||!isCurrent())return;
  const previous=select.value;
  if(accountSession.user){
   if(!powerOption.isConnected)select.prepend(powerOption);
   if(!edited)select.value='combat';
  }else{
   powerOption.remove();
   select.value=previous==='combat'?'name':previous;
  }
  combatByCode.clear();
  for(const {name_code,combat} of characters){
   combatByCode.set(name_code,Number.isFinite(combat)&&combat>=0?combat:null);
  }
  if(select.value==='combat'||select.value!==previous)onChange();
 }
 const events=new AbortController();
 document.addEventListener('mimir-account-changed',sync,{signal:events.signal});
 document.addEventListener('mimir-account-profile-changed',event=>{
  if((event as CustomEvent).detail)void sync();
 },{signal:events.signal});
 const observer=new MutationObserver(()=>{
  if(root.isConnected)return;
  events.abort();
  observer.disconnect();
 });
 observer.observe(root.parentNode??document.body,{childList:true});
 void sync();

 return (a:Nikke,b:Nikke)=>{
  const order=select.value;
  const name=()=>a.name.localeCompare(b.name,'ko');
  if(order==='burst'||order==='coolTime')return Number(a[order]??Infinity)-Number(b[order]??Infinity)||name();
  if(order!=='combat')return name();
  const left=combatByCode.get(a.blablaNameCode??-1),right=combatByCode.get(b.blablaNameCode??-1);
  return Number(right!==undefined)-Number(left!==undefined)||(right??-1)-(left??-1)
   ||rankOrder.indexOf(a.rank)-rankOrder.indexOf(b.rank)||name();
 };
}
