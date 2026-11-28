import {calculatorSettings} from './calculator-settings';
import {mountNikkeDrag} from './nikke-drag';
import {mountNikkeCatalogSort} from './nikke-catalog-sort';
import {mountCalculatorTimeline} from './calculator-timeline';
import {matchesNikke,type Nikke} from './deck-model';
import {catalogPanel,catalogTile,loadNikkeCatalog,mountCatalogControls,nikkeBadges,nikkeImage} from './nikke-catalog';
import './builder.css';
import './calculators.css';

const calculators = [
 {id:'liberalio',name:'리버렐리오'},
 {id:'miranda',name:'미란다'},
] as const;

const esc=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
type Squad=(string|null)[];

export async function mountCalculators(root:HTMLElement,isCurrent:()=>boolean){
 let catalog:Nikke[];
 try{
  catalog=await loadNikkeCatalog();
 }catch{
  if(isCurrent())root.innerHTML='<p role="alert">니케 목록을 불러오지 못했어요. 새로고침해 주세요.</p>';
  return;
 }
 if(!isCurrent())return;

 const byId=new Map(catalog.map(nikke=>[nikke.id,nikke]));
 root.innerHTML=`<div class="builder-page calculator-page">
  <div class="builder-breadcrumb"><a href="#">커맨드 센터</a><span aria-hidden="true">›</span><span>계산기 · 시뮬레이터</span></div>
  <div class="builder-heading"><h1>계산기 · 시뮬레이터</h1></div>
  <div class="builder-layout calculator-layout">
   <div class="catalog-column">${catalogPanel(catalog.length)}</div>
   <section class="calculator-list" aria-labelledby="calculator-list-title">
    <div class="catalog-title"><h2 id="calculator-list-title">계산기 목록</h2></div>
    ${calculators.map(({id,name},index)=>`<details name="mimir-calculators" class="calculator-card" data-calculator="${id}" ${index===0?'open':''}>
     <summary><strong>${name} 계산기</strong><span class="calculator-count"></span><span class="calculator-chevron" aria-hidden="true"></span></summary>
     <div class="calculator-squad">
      <div class="squad-slots" aria-label="${name} 스쿼드"></div>
      <div class="calculator-gear-row"></div>
      ${id==='miranda'?`<fieldset class="calculator-goals">
       <legend>버프 목표</legend>
       <div class="calculator-goal-fields">
        <label>적용 방식
         <select data-goal-mode>
          <option value="fixed">한 니케에게 고정</option>
          <option value="rotation">두 니케가 각자 버스트 때 받기</option>
         </select>
        </label>
        <label><span data-goal-label>목표 니케</span><select data-goal-target="first"></select></label>
        <label hidden>두 번째 목표 니케<select data-goal-target="second"></select></label>
       </div>
      </fieldset>`:''}
      ${id==='liberalio'?'<label class="calculator-growth-target">버프 목표 니케<select data-growth-target></select></label>':''}
      <div class="calculator-actions" role="group" aria-label="${name} 편성 조작">
       <button type="button" data-squad-action="undo" disabled>실행 취소</button>
       <button type="button" data-squad-action="reset" disabled>편성 초기화</button>
       <button type="button" class="primary" data-calculate>계산 실행</button>
      </div>
      <div data-timeline-result aria-live="polite"></div>
     </div>
    </details>`).join('')}
    <p class="calculator-status" role="status"></p>
    <p class="calculator-note" id="calculator-service-status">연동한 지휘관의 편성 육성 정보로 딜도로에서 계산해요. 기본 조건은 180초, 400레벨입니다.</p>
   </section>
  </div>
  <div class="mobile-builder-nav"><button type="button" data-action="open-nikke-sheet" aria-haspopup="dialog"><span>니케 목록</span><small id="calculator-mobile-selection"></small></button></div>
  <dialog class="builder-nikke-sheet" aria-label="니케 목록">
   <header class="builder-sheet-heading"><button type="button" data-action="close-nikke-sheet" aria-label="니케 목록 닫기"><span class="builder-sheet-grip" aria-hidden="true"></span>닫기</button></header>
   <div class="builder-sheet-body"></div>
  </dialog>
 </div>`;

 mountCatalogControls(root);
 const layout=root.querySelector('.calculator-layout')!;
 const column=root.querySelector('.catalog-column')!;
 column.prepend(column.querySelector('.catalog-title')!);
 const sheet=root.querySelector<HTMLDialogElement>('dialog')!;
 const sheetBody=sheet.querySelector('.builder-sheet-body')!;
 const mobile=window.matchMedia('(max-width:800px)');
 const search=root.querySelector<HTMLInputElement>('#nikke-search')!;
 const hidePlaced=root.querySelector<HTMLInputElement>('#hide-placed')!;
 const grid=root.querySelector<HTMLElement>('#nikke-grid')!;
 const status=root.querySelector<HTMLElement>('.calculator-status')!;
 const mobileSelection=root.querySelector<HTMLElement>('#calculator-mobile-selection')!;
 const filters:Record<string,Set<string>>={burst:new Set(),element:new Set(),company:new Set(),weaponType:new Set(),rank:new Set()};
 const squads=new Map<string,{slots:Squad;previous:Squad[]}>(calculators.map(({id})=>[id,{
  slots:[id,null,null,null,null],previous:[],
 }]));
 let selected:string|null=null;
 let catalogSortPending=false;
 const sortCatalog=mountNikkeCatalogSort(root,isCurrent,()=>{
  if(dragging())catalogSortPending=true;
  else renderCatalog();
 });

 const activePanel=()=>root.querySelector<HTMLDetailsElement>('.calculator-card[open]');
 const stateFor=(panel:HTMLDetailsElement)=>squads.get(panel.dataset.calculator!)!;
 const squadFor=(panel:HTMLDetailsElement)=>stateFor(panel).slots;
 const settings=calculatorSettings(root,panel=>invalidateTimeline(panel));
 const invalidateTimeline=mountCalculatorTimeline(root,byId,squadFor,isCurrent,settings);

 function renderSquad(panel:HTMLDetailsElement){
  const squad=squadFor(panel);
  const placed=squad.filter(Boolean).length;
  panel.querySelector('.calculator-count')!.textContent=`${placed} / 5명`;
  panel.querySelector<HTMLButtonElement>('[data-squad-action="reset"]')!.disabled=placed<=1;
  panel.querySelector<HTMLButtonElement>('[data-squad-action="undo"]')!.disabled=!stateFor(panel).previous.length;
  panel.querySelector('.squad-slots')!.innerHTML=squad.map((id,index)=>{
   const nikke=id?byId.get(id):undefined;
   const name=esc(nikke?.name??(index===0?calculators.find(calc=>calc.id===id)!.name:''));
   const portrait=nikke?`${nikkeImage(nikke)}${nikkeBadges(nikke)}<span class="slot-name">${name}</span>`:'';
   if(index===0)return `<div class="slot calculator-fixed-slot" aria-label="${name} 고정"><div class="slot-select">${portrait||name}</div><span class="calculator-fixed-label">고정</span></div>`;
   return `<div class="slot" data-calculator-drop="${index}"><button type="button" class="slot-select" draggable="false" data-calculator-slot="${index}" aria-label="${nikke?`${name} 배치 해제`:`${index+1}번 빈칸에 배치`}">${portrait||`<span class="slot-plus" aria-hidden="true">+</span><small aria-hidden="true">${index+1}</small>`}</button></div>`;
  }).join('');
  const changes=settings(panel);
  panel.querySelector('.calculator-gear-row')!.replaceChildren(...squad.map((id,index)=>{
   const member=id?byId.get(id):undefined;
   if(!member?.blablaNameCode)return document.createElement('span');
   const gear=document.createElement('button');
   gear.type='button';gear.dataset.position=String(index);
   gear.dataset.gear=String(member.blablaNameCode);
   gear.setAttribute('aria-label',member.name+' 육성 설정');
   gear.title=member.name+' 육성 설정';
   gear.classList.toggle('modified',!!changes[member.blablaNameCode]);
   gear.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 3-.6 2.1-1.5.9-2.1-.5-2.1 3.6 1.5 1.6v2.6l-1.5 1.6 2.1 3.6 2.1-.5 1.5.9.6 2.1h5l.6-2.1 1.5-.9 2.1.5 2.1-3.6-1.5-1.6v-2.6l1.5-1.6-2.1-3.6-2.1.5-1.5-.9-.6-2.1z"/><circle cx="12" cy="12" r="3"/></svg><span>설정</span>';
   return gear;
  }));
  if(panel.dataset.calculator==='liberalio'){
   const select=panel.querySelector<HTMLSelectElement>('[data-growth-target]')!;
   const previous=select.value;
   const members=squad.slice(1).flatMap(id=>id&&byId.has(id)?[byId.get(id)!]:[]);
   select.replaceChildren(new Option('니케 선택',''),...members.map(n=>new Option(n.name,n.id)));
   select.value=members.some(n=>n.id===previous)?previous:'';
   select.disabled=!members.length;
  }
  renderGoals(panel);
 }

 function renderGoals(panel:HTMLDetailsElement){
  const goals=panel.querySelector('.calculator-goals');
  if(!goals)return;
  const rotation=goals.querySelector<HTMLSelectElement>('[data-goal-mode]')!.value==='rotation';
  const first=goals.querySelector<HTMLSelectElement>('[data-goal-target="first"]')!;
  const second=goals.querySelector<HTMLSelectElement>('[data-goal-target="second"]')!;
  const candidates=squadFor(panel).slice(1)
   .map(id=>id?byId.get(id):undefined)
   .filter((nikke):nikke is Nikke=>!!nikke&&(!rotation||nikke.burst==='3'||nikke.burst==='0'));
  const placeholder=rotation?'3버스트 니케를 배치해 주세요':'니케를 배치해 주세요';
  goals.querySelector('[data-goal-label]')!.textContent=rotation?'첫 번째 목표 니케':'목표 니케';
  second.closest('label')!.hidden=!rotation;
  function updateOptions(select:HTMLSelectElement,exclude:string){
   const previous=select.value;
   const eligible=candidates.filter(nikke=>nikke.id!==exclude);
   const emptyLabel=eligible.length?'니케 선택':candidates.length?'다른 3버스트 니케를 배치해 주세요':placeholder;
   select.replaceChildren(new Option(emptyLabel,''),...eligible.map(nikke=>new Option(nikke.name,nikke.id)));
   select.value=eligible.some(nikke=>nikke.id===previous)?previous:'';
   select.disabled=!eligible.length;
  }
  updateOptions(first,rotation?second.value:'');
  if(rotation)updateOptions(second,first.value);
  else second.replaceChildren();
 }

 function renderCatalog(){
  const panel=activePanel();
  const used=new Set(panel?squadFor(panel):[]);
  if(selected&&used.has(selected))selected=null;
  const list=catalog.filter(nikke=>matchesNikke(nikke,search.value,filters)&&(!hidePlaced.checked||!used.has(nikke.id)));
  list.sort(sortCatalog);
  const scrollTop=grid.scrollTop;
  grid.innerHTML=list.length
   ?list.map(nikke=>catalogTile(nikke,selected===nikke.id,used.has(nikke.id)?'편성됨':undefined)).join('')
   :'<div class="no-nikkes">검색 조건에 맞는 니케가 없어요.<button type="button" data-action="clear-filters">검색과 필터 초기화</button></div>';
  grid.scrollTop=scrollTop;
  root.querySelector('#catalog-count')!.textContent=`${list.length}명 표시`;
  root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(button=>{
   const on=filters[button.dataset.filter!].has(button.dataset.value!);
   button.classList.toggle('selected',on);
   button.setAttribute('aria-pressed',String(on));
  });
  const count=Object.values(filters).reduce((sum,set)=>sum+set.size,0);
  root.querySelector('#filter-count')!.textContent=count?`${count}개 적용`:'';
  mobileSelection.textContent=selected?`${byId.get(selected)!.name} 선택됨`:'니케 선택 → 빈칸 클릭';
 }

 function selectNikke(id:string|null){
  selected=id;
  grid.querySelector('.selected-nikke')?.classList.remove('selected-nikke');
  grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
  const tile=id&&grid.querySelector<HTMLButtonElement>(`[data-add="${CSS.escape(id)}"]`);
  if(tile){
   tile.setAttribute('aria-pressed','true');
   tile.closest('.nikke-tile')?.classList.add('selected-nikke');
  }
  const name=id?byId.get(id)!.name:null;
  status.textContent=name?`${name} 선택됨 · 빈칸을 눌러 배치하세요.`:'니케 선택을 해제했어요.';
  mobileSelection.textContent=name?`${name} 선택됨`:'니케 선택 → 빈칸 클릭';
 }

 function applySquad(panel:HTMLDetailsElement,slots:Squad,remember=true){
  const state=stateFor(panel);
  if(remember){
   state.previous.push(state.slots);
   if(state.previous.length>40)state.previous.shift();
  }
  state.slots=slots;
  invalidateTimeline(panel);
  renderSquad(panel);
  renderCatalog();
 }

 function updateSlot(button:HTMLButtonElement,id:string|null){
  const panel=button.closest('details');
  if(!panel?.open)return;
  const squad=squadFor(panel),index=Number(button.dataset.calculatorSlot);
  if(!Number.isInteger(index)||index<1||index>=squad.length)return;
  const previous=squad[index];
  if(!previous&&!id){
   status.textContent='니케 목록에서 니케를 먼저 선택해 주세요.';
   return;
  }
  if(!previous&&id&&(!byId.has(id)||squad.includes(id)))return;
  const slots=squad.slice();
  slots[index]=previous?null:id;
  if(!previous)selected=null;
  applySquad(panel,slots);
  panel.querySelector<HTMLButtonElement>(`[data-calculator-slot="${index}"]`)?.focus();
  status.textContent=previous?`${byId.get(previous)!.name} 편성을 해제했어요.`:`${byId.get(id!)!.name} 배치 완료`;
 }

 root.querySelectorAll<HTMLDetailsElement>('.calculator-card').forEach(panel=>{
  renderSquad(panel);
  panel.addEventListener('toggle',()=>{
   if(panel.open||!activePanel()){
    renderCatalog();
    status.textContent=selected?`${byId.get(selected)!.name} 선택됨 · 빈칸을 눌러 배치하세요.`:'';
   }
  });
 });
 renderCatalog();

 const restoreCatalog=()=>layout.prepend(column);
 sheet.addEventListener('close',restoreCatalog);
 sheet.addEventListener('click',event=>{
  if(event.target===sheet&&event.clientY<sheet.getBoundingClientRect().top)sheet.close();
 });
 const layoutEvents=new AbortController();
 mobile.addEventListener('change',()=>{
  if(!mobile.matches&&sheet.open){sheet.close();restoreCatalog();}
 },{signal:layoutEvents.signal});
 window.addEventListener('hashchange',()=>{
  if(!isCurrent())layoutEvents.abort();
 },{once:true,signal:layoutEvents.signal});

 search.addEventListener('input',renderCatalog);
 hidePlaced.addEventListener('change',renderCatalog);
 root.querySelector('.calculator-goals')?.addEventListener('change',event=>{
  const panel=(event.currentTarget as HTMLElement).closest('details')!;
  renderGoals(panel);
 });
 root.addEventListener('click',event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if(!button||button.disabled)return;
  if(button.dataset.filter){
   const values=filters[button.dataset.filter],value=button.dataset.value!;
   if(values.has(value))values.delete(value);else values.add(value);
   renderCatalog();
  }
  if(button.dataset.add){
   selectNikke(selected===button.dataset.add?null:button.dataset.add);
   if(sheet.open)sheet.close();
  }
  if(button.dataset.calculatorSlot)updateSlot(button,selected);
  if(button.dataset.squadAction){
   const panel=button.closest('details');
   if(!panel?.open)return;
   if(button.dataset.squadAction==='reset'){
    const slots=squadFor(panel).map((id,index)=>index===0?id:null);
    applySquad(panel,slots);
    status.textContent='편성을 초기화했어요. 실행 취소로 되돌릴 수 있어요.';
   }else{
    const slots=stateFor(panel).previous.pop();
    if(!slots)return;
    applySquad(panel,slots,false);
    status.textContent='이전 편성으로 되돌렸어요.';
   }
   if(button.disabled)(panel.querySelector<HTMLButtonElement>('.calculator-actions button:enabled')??panel.querySelector('summary'))?.focus();
   return;
  }
  switch(button.dataset.action){
   case 'open-nikke-sheet':
    if(mobile.matches&&!sheet.open){sheetBody.append(column);sheet.showModal();}
    break;
   case 'close-nikke-sheet':
    sheet.close();
    break;
   case 'clear-filters':
    search.value='';
    hidePlaced.checked=false;
    Object.values(filters).forEach(values=>values.clear());
    renderCatalog();
    break;
  }
 });
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!sheet.open&&selected){
   event.preventDefault();
   selectNikke(null);
  }
 });

 const dragging=mountNikkeDrag<number>(root,{
  source:button=>{
   if(sheet.open)return null;
   if(button.dataset.add)return {id:button.dataset.add};
   const panel=button.closest<HTMLDetailsElement>('.calculator-card[open]');
   const from=Number(button.dataset.calculatorSlot);
   const id=panel&&squadFor(panel)[from];
   return id?{id,from}:null;
  },
  target:element=>element?.closest<HTMLElement>('.calculator-card[open] [data-calculator-drop]')??null,
  drop:(drop,{id,from})=>{
   const panel=drop.closest<HTMLDetailsElement>('.calculator-card[open]')!;
   const to=Number(drop.dataset.calculatorDrop);
   const slots=squadFor(panel).slice();
   if(from===to||(from===undefined&&slots.includes(id)))return;
   if(from!==undefined)slots[from]=slots[to];
   slots[to]=id;
   selected=null;
   applySquad(panel,slots);
   status.textContent=byId.get(id)!.name+' 배치 완료';
  },
  finish:()=>{if(catalogSortPending){catalogSortPending=false;renderCatalog();}},
 });
}
