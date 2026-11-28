import {readCommanderCharacters} from './account-client';
import type {RawCharacter} from '../shared/account';

const fields=[
 ['limit','돌파 · 코어',0,10],['bond','호감도',1,40],['cube','큐브 레벨',0,15],
 ['head','머리 강화',0,5],['torso','몸통 강화',0,5],['arm','팔 강화',0,5],['leg','다리 강화',0,5],
] as const;
type Values=Record<string,number>;
function current(character:RawCharacter|undefined,key:string){
 if(!character)return undefined;
 if(key==='limit')return character.grade+character.core;
 if(key==='bond')return character.bondLevel;
 if(key==='cube')return character.harmonyCube?.level??15;
 return character.equipment.find(item=>item.slot===key)?.level;
}
function label(key:string,value:number){
 if(key==='limit')return value>3?'3돌파 +'+(value-3)+'코어':value+'돌파';
 return String(value);
}
export function calculatorSettings(root:HTMLElement,onApply:(panel:HTMLDetailsElement)=>void){
 const drafts=new WeakMap<HTMLDetailsElement,Map<number,Values>>();
 const dialog=document.createElement('dialog');
 dialog.className='calculator-settings';
 dialog.setAttribute('aria-label','니케 육성 설정');
 root.append(dialog);
 const reset=()=>{dialog.close();root.querySelectorAll<HTMLDetailsElement>('.calculator-card').forEach(panel=>{
  drafts.delete(panel);
  panel.querySelectorAll('[data-gear]').forEach(el=>el.classList.remove('modified'));
 });};
 const events=new AbortController();
 document.addEventListener('mimir-account-changed',reset,{signal:events.signal});
 window.addEventListener('hashchange',()=>events.abort(),{once:true});
 root.addEventListener('click',async event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-gear]');
  const panel=button?.closest<HTMLDetailsElement>('.calculator-card');
  if(!button||!panel)return;
  const code=Number(button.dataset.gear);
  const values=drafts.get(panel)??new Map<number,Values>();
  dialog.innerHTML='<form method="dialog"><header class="gear-heading"><h3></h3></header><div class="gear-fields"></div><div class="gear-actions"><button type="button" data-reset>현재 육성으로</button><button value="cancel">취소</button><button value="apply" class="primary" disabled>선택 완료</button></div></form>';
  dialog.querySelector('h3')!.textContent=button.getAttribute('aria-label');
  dialog.returnValue='';
  dialog.showModal();
  const form=dialog.querySelector('form')!;
  const character=(await readCommanderCharacters().catch(()=>[])).find(row=>row.name_code===code);
  if(!dialog.open||!form.isConnected)return;
  const body=form.querySelector<HTMLElement>('.gear-fields')!;
  const image=button.closest('.calculator-squad')?.querySelector<HTMLImageElement>('.squad-slots>.slot:nth-child('+((Number(button.dataset.position)||0)+1)+') .slot-select img');
  if(image){const portrait=image.cloneNode(false) as HTMLImageElement;portrait.className='gear-portrait';form.querySelector('.gear-heading')!.prepend(portrait);}
  const controls=new Map<string,()=>void>();
  const pending:Values={...values.get(code)};
  for(const [key,title,min,max] of fields){
   const wrap=document.createElement('div'),caption=document.createElement('label'),value=document.createElement('output');
   wrap.className='gear-field gear-'+key;
   const base=current(character,key);
   const display=()=>pending[key]??base;
   caption.textContent=title.replace(' 강화','');
   wrap.append(caption);
   let refresh:()=>void;
   if(key==='cube'||key==='limit'||key==='bond'){
    const slider=document.createElement('input');
    slider.type='range';slider.min=String(min);slider.max=String(max);slider.step='1';
    slider.id='gear-range-'+key;caption.htmlFor=slider.id;
    slider.disabled=base===undefined;
    slider.oninput=()=>{pending[key]=Number(slider.value);refresh();};
    wrap.append(value,slider);
    refresh=()=>{const n=display();slider.value=String(n??min);value.textContent=n===undefined?'—':label(key,n);};
   }else{
    const step=(delta:number)=>{
     const btn=document.createElement('button');
     btn.type='button';btn.textContent=delta<0?'−':'+';
     btn.setAttribute('aria-label',title+(delta<0?' 감소':' 증가'));
     btn.onclick=()=>{pending[key]=Math.max(min,Math.min(max,(display()??0)+delta));refresh();};
     return btn;
    };
    const minus=step(-1),plus=step(1);
    wrap.append(minus,value,plus);
    refresh=()=>{const n=display();value.textContent=n===undefined?'—':String(n);minus.disabled=n===undefined||n<=min;plus.disabled=n===undefined||n>=max;};
   }
   controls.set(key,refresh);refresh();body.append(wrap);
  }
  form.querySelector<HTMLButtonElement>('[value="apply"]')!.disabled=false;
  form.querySelector('[data-reset]')!.addEventListener('click',()=>{for(const key of Object.keys(pending))delete pending[key];controls.forEach(refresh=>refresh());});
  form.onsubmit=e=>{
   if((e.submitter as HTMLButtonElement)?.value!=='apply')return;
   const changes:Values={};
   for(const [key,value] of Object.entries(pending))if(value!==current(character,key))changes[key]=value;
   if(Object.keys(changes).length)values.set(code,changes);else values.delete(code);
   drafts.set(panel,values);
   button.classList.toggle('modified',values.has(code));
   onApply(panel);
  };
 });
 return (panel:HTMLDetailsElement)=>Object.fromEntries(drafts.get(panel)??[]);
}
