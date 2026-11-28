import {accountSession,readCommanderCharacters} from './account-client';
import {characterEquipment} from './account-profile';
import {number,overloadColorClass} from './profile-data';
import type {Nikke} from './deck-model';
import type {RawCharacter} from '../shared/account';
import stats from './data/profile-stats.json';

const attackValues=stats.options['공격력'];
const fields=[
 {key:'skill1',label:'스킬 1',options:Array.from({length:10},(_,i)=>i+1)},
 {key:'skill2',label:'스킬 2',options:Array.from({length:10},(_,i)=>i+1)},
 {key:'burst',label:'버스트',options:Array.from({length:10},(_,i)=>i+1)},
 ...([['head','머리'],['torso','몸통'],['arm','팔'],['leg','다리']] as const).map(([key,label])=>({
  key,label:label+' 공증',options:attackValues.map((_,tier)=>tier),
 })),
] as const;
type Field=typeof fields[number]['key'];

const fieldLabel=(field:Field,value:number|undefined)=>{
 if(value===undefined)return '—';
 if(field==='skill1'||field==='skill2'||field==='burst')return 'Lv. '+value;
 return value===0?'없음':number(attackValues[value],2)+'%';
};

function currentValues(character:RawCharacter|undefined){
 const values=new Map<Field,number>();
 if(!character)return values;
 for(const field of ['skill1','skill2','burst'] as const){
  const level=character.skills?.[field];
  if(Number.isInteger(level)&&level>=1&&level<=10)values.set(field,level);
 }
 if(!Array.isArray(character.equipment))return values;
 const equipment=characterEquipment(character);
 for(const field of ['head','torso','arm','leg'] as const){
  const index=character.equipment.findIndex(item=>item.slot===field);
  const tier=equipment[index]?.options.find(option=>option.name==='공격력')?.tier;
  if(tier!==undefined)values.set(field,tier);
  else if(character.growthDataQuality?.complete===true)values.set(field,0);
 }
 return values;
}

export function mountCalculatorGrowth(root:HTMLElement,isCurrent:()=>boolean){
 root.innerHTML=`
  <label class="calculator-growth-target">비교할 니케<select data-growth-target></select></label>
  <details class="calculator-growth-details" hidden>
   <summary>육성 세팅 비교</summary>
   <p data-growth-status role="status"></p>
   <table aria-label="현재 육성과 변경 세팅">
    <thead><tr><th scope="col">육성 항목</th><th scope="col">현재</th><th scope="col">변경</th></tr></thead>
    <tbody></tbody>
   </table>
   <div class="calculator-actions"><button type="button" data-growth-restore>변경값 되돌리기</button></div>
  </details>`;
 const target=root.querySelector<HTMLSelectElement>('[data-growth-target]')!;
 const details=root.querySelector<HTMLDetailsElement>('.calculator-growth-details')!;
 const rows=details.querySelector('tbody')!;
 const status=details.querySelector<HTMLElement>('[data-growth-status]')!;
 const restore=details.querySelector<HTMLButtonElement>('[data-growth-restore]')!;
 const drafts=new Map<string,Map<Field,number>>();
 let roster:Nikke[]=[];
 let characters=new Map<number,RawCharacter>();
 let pending=false,failed=false,started=false,revision=0,scope='';

 function draw(){
  const nikke=roster.find(member=>member.id===target.value);
  details.hidden=!nikke;
  if(!nikke)return;
  const character=characters.get(nikke.blablaNameCode??-1);
  const baseline=currentValues(character);
  const draft=drafts.get(nikke.id);
  status.textContent=pending?'동기화한 육성값을 불러오는 중이에요.'
   :failed?'현재 육성값을 불러오지 못했어요. 변경값은 직접 고를 수 있어요.'
   :!character?'동기화한 육성값이 없어요. 변경값을 직접 고를 수 있어요.':'';
  rows.innerHTML=fields.map(({key,label})=>{
   const value=baseline.get(key);
   const isOverload=!(key==='skill1'||key==='skill2'||key==='burst');
   const color=isOverload&&value!==undefined&&value>0?overloadColorClass(value):'';
   return `<tr><th scope="row">${label}</th><td><span class="${color}">${fieldLabel(key,value)}</span></td><td><select data-growth-field="${key}" aria-label="${label} 변경값"></select></td></tr>`;
  }).join('');
  for(const field of fields){
   const select=rows.querySelector<HTMLSelectElement>(`[data-growth-field="${field.key}"]`)!;
   const value=baseline.get(field.key);
   select.append(new Option(value===undefined?'선택':'현재와 같음',''),...field.options.map(v=>new Option(fieldLabel(field.key,v),String(v))));
   select.value=String(draft?.get(field.key)??'');
  }
  restore.disabled=!draft?.size;
 }

 function updateRoster(next:Nikke[]){
  const previous=target.value;
  roster=next;
  target.replaceChildren(new Option(roster.length?'니케 선택':'니케를 배치해 주세요',''),...roster.map(nikke=>new Option(nikke.name,nikke.id)));
  target.value=roster.some(nikke=>nikke.id===previous)?previous:'';
  target.disabled=!roster.length;
  draw();
 }

 async function loadGrowth(){
  const account=accountSession.accounts.find(item=>item.selected)??accountSession.accounts[0];
  const nextScope=JSON.stringify([accountSession.user?.id,account?.id]);
  if(scope!==nextScope){scope=nextScope;drafts.clear();characters.clear();}
  const request=++revision;
  pending=!!account;
  failed=false;
  draw();
  try{
   const loaded=await readCommanderCharacters();
   if(!isCurrent()||request!==revision)return;
   characters=new Map(loaded.map(character=>[character.name_code,character]));
  }catch{
   if(!isCurrent()||request!==revision)return;
   characters.clear();
   failed=true;
  }finally{
   if(isCurrent()&&request===revision){pending=false;draw();}
  }
 }

 target.addEventListener('change',()=>{
  if(target.value)details.open=true;
  if(target.value&&!started){started=true;void loadGrowth();}
  else draw();
 });
 rows.addEventListener('change',event=>{
  const select=event.target as HTMLSelectElement;
  const field=fields.find(field=>field.key===select.dataset.growthField);
  if(!field||!target.value)return;
  const draft=drafts.get(target.value)??new Map<Field,number>();
  if(select.value==='')draft.delete(field.key);
  else if(field.options.includes(Number(select.value)))draft.set(field.key,Number(select.value));
  drafts.set(target.value,draft);
  restore.disabled=!draft.size;
 });
 restore.addEventListener('click',()=>{
  drafts.delete(target.value);
  draw();
  root.dispatchEvent(new Event('calculator-draft-reset',{bubbles:true}));
  rows.querySelector('select')?.focus();
 });
 const events=new AbortController();
 for(const event of ['mimir-account-changed','mimir-account-profile-changed']){
  document.addEventListener(event,()=>{if(started)void loadGrowth();},{signal:events.signal});
 }
 window.addEventListener('hashchange',()=>events.abort(),{once:true});
 updateRoster([]);
 return {updateRoster, getDraft:()=>{
  const code=roster.find(member=>member.id===target.value)?.blablaNameCode;
  const changes=drafts.get(target.value);
  return code&&changes?.size?{code,changes:Object.fromEntries(changes)}:undefined;
 }};;
}
