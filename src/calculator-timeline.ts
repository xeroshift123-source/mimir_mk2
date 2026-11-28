import {accountReady,accountSession,isTestAccount,usesFirebase} from './account-client';
import type {Nikke} from './deck-model';

interface Timeline {
 calc_version:string;
 duration:number;
 total:number;
 damage:Record<number,{total:number}>;
 bursts:{casts:{step:number;nikke:number;t:number}[]}[];
 buffs:{name:string;caster:number;target:number|'enemy';uptime:number}[];
 picks:{caster:number;buff:string;chosen:number[];bursts:number[];dealer:number|null;kind:'top'|'low';ranking:{nikke:number;atk:number;base:number}[]}[];
}

const number=new Intl.NumberFormat('ko-KR');
function line(tag:string,value:string){
 const element=document.createElement(tag);
 element.textContent=value;
 return element;
}

export function mountCalculatorTimeline(
 root:HTMLElement,
 byId:Map<string,Nikke>,
 squadFor:(panel:HTMLDetailsElement)=>(string|null)[],
 isCurrent:()=>boolean,
 settings:(panel:HTMLDetailsElement)=>Record<string,Record<string,number>>,
){
 const saved=new WeakMap<HTMLDetailsElement,{result:Timeline;team:Nikke[]}>();
 const revisions=new WeakMap<HTMLDetailsElement,number>();
 function invalidate(panel:HTMLDetailsElement){
  saved.delete(panel);
  revisions.set(panel,(revisions.get(panel)??0)+1);
  panel.querySelector('[data-timeline-result]')!.replaceChildren();
 }
 function render(panel:HTMLDetailsElement,title:string,result:Timeline,team:Nikke[]){
  const name=(code:number)=>team.find(nikke=>nikke.blablaNameCode===code)?.name??String(code);
  const caster=team[0].blablaNameCode;
  const section=document.createElement('section');
  if(panel.dataset.calculator==='liberalio'){
   section.append(line('h3',team.some(n=>settings(panel)[n.blablaNameCode!])?'변경한 육성':title));
   const isCalmDepth=(effect:string)=>/^차분한 수심(?: \d+)?$/.test(effect);
   const selected=panel.querySelector<HTMLSelectElement>('[data-growth-target]')?.value;
   const target=selected?byId.get(selected)?.blablaNameCode:undefined;
   const misses=new Map<string,{cycles:Set<number>;outside:boolean}>();
   const groups=new Map<string,{names:string;cycles:Set<number>;outside:boolean}>();
   for(const pick of result.picks){
    if(pick.caster!==caster||!isCalmDepth(pick.buff)||!pick.chosen.length)continue;
    const codes=[...pick.chosen].sort((a,b)=>a-b);
    const key=codes.join(',');
    const group=groups.get(key)??{names:codes.map(name).join(', '),cycles:new Set<number>(),outside:false};
       for(const cycle of pick.bursts)group.cycles.add(cycle);
    if(!pick.bursts.length)group.outside=true;
    groups.set(key,group);
    if(target===undefined||pick.chosen.includes(target))continue;
    const rank=pick.ranking?.find(row=>row.nikke===target);
    const cutoff=pick.ranking?.find(row=>row.nikke===pick.chosen.at(-1));
    let adjustment='이 주기의 대상 후보에 없어요';
    if(rank){
     adjustment='공격력 차이를 확인할 수 없어요';
     if(pick.kind==='low'&&cutoff&&Number.isFinite(rank.atk)&&Number.isFinite(cutoff.atk)&&rank.base>0){
      const gap=Math.max(0,rank.atk-cutoff.atk);
      // Crossing the cutoff avoids relying on the game's tie-break order.
      const points=(base:number)=>number.format((Math.floor(gap/base*10000)+1)/100);
      const lower=name(target)+' −'+points(rank.base)+'%p';
      adjustment=cutoff.nikke===caster&&cutoff.base>0
       ?'리버렐리오 오버공증 +'+points(cutoff.base)+'%p 또는 '+lower
       :lower+' · 리버렐리오 공증을 올려도 이 주기의 대상은 바뀌지 않아요';
     }
    }
    const miss=misses.get(adjustment)??{cycles:new Set<number>(),outside:false};
    for(const cycle of pick.bursts)miss.cycles.add(cycle);
    if(!pick.bursts.length)miss.outside=true;
    misses.set(adjustment,miss);
   }
   function timingLabel(cycles:Set<number>,outside:boolean){
    const ordered=[...cycles].sort((a,b)=>a-b);
    const fullCycle=ordered.length>0&&ordered.length===result.bursts.length;
    return [fullCycle?'모든 버스트 주기':ordered.length?ordered.join(', ')+'주기':'',outside?'풀 버스트 외':''].filter(Boolean).join(' · ');
   }
   for(const {names,cycles,outside} of groups.values()){
    const timing=timingLabel(cycles,outside);
    section.append(line('p',`차분한 수심 → ${names}${timing?' · '+timing:''}`));
   }
   if(target!==undefined){
    for(const [adjustment,{cycles,outside}] of misses){
     section.append(line('p',timingLabel(cycles,outside)+' · '+adjustment));
    }
   }
   if(!groups.size){
    const recipients=new Set(result.buffs.flatMap(buff=>
     buff.caster===caster&&typeof buff.target==='number'&&isCalmDepth(buff.name)?[buff.target]:[]));
    section.append(line('p',recipients.size
     ?'차분한 수심 → '+[...recipients].map(name).join(', ')
     :'차분한 수심을 받은 니케가 없어요.'));
   }
   return section;
  }
  section.append(line('h3','미란다 버프 대상'));
  const target=(key:string)=>byId.get(panel.querySelector<HTMLSelectElement>(`[data-goal-target="${key}"]`)?.value??'')?.blablaNameCode;
  const first=target('first'),second=target('second');
  const rotation=panel.querySelector<HTMLSelectElement>('[data-goal-mode]')?.value==='rotation';
  const picks=result.picks.filter(row=>row.caster===caster);
  const rows=new Map<string,Map<string,Set<number>>>();
  section.classList.add('miranda-results');
  function timing(cycles:Set<number>){
   const values=[...cycles].filter(Boolean).sort((a,b)=>a-b);
   const count=result.bursts.length;
   let label='';
   if(values.length===count&&count)label='전체 주기';
   else if(values.length===1)label=values[0]+'주기';
   else if(values.length){
    const step=values[1]-values[0];
    const regular=values.every((v,i)=>i===0||v-values[i-1]===step);
    if(regular&&step===1)label=values[0]+'–'+values.at(-1)+'주기';
    else if(regular&&step===2&&values[0]<=2&&values.at(-1)!>=count-1)label=values[0]===1?'홀수 주기':'짝수 주기';
    else label=values.join(', ')+'주기';
   }
   return [label,cycles.has(0)?'풀 버스트 외':''].filter(Boolean).join(' · ');
  }
  for(const pick of picks){
   for(const cycle of pick.bursts.length?pick.bursts:[0]){
    const dealer=result.bursts[cycle-1]?.casts.find(cast=>cast.step===3)?.nikke;
    const goal=rotation?(dealer===first||dealer===second?dealer:undefined):first;
    const adjustments:string[]=[];
    if(goal!==undefined){
     if(!pick.chosen.includes(goal)){
      const candidate=pick.ranking?.find(row=>row.nikke===goal);
      const cutoff=pick.ranking?.find(row=>row.nikke===pick.chosen.at(-1));
      if(!candidate)adjustments.push('이번 주기의 대상 후보에 없음');
      else if(cutoff&&candidate.base>0&&pick.kind==='top'){
       const gap=Math.max(0,cutoff.atk-candidate.atk);
       const points=(base:number)=>number.format((Math.floor(gap*10000/base)+1)/100)+'%p';
       adjustments.push(name(goal)+' +'+points(candidate.base));
       const next=pick.ranking.filter(row=>!pick.chosen.includes(row.nikke))[0];
       if(next?.nikke===goal&&cutoff.base>0&&candidate.atk>0)
        adjustments.push(name(cutoff.nikke)+' −'+points(cutoff.base));
      }
     }
    }
    const group=rows.get(pick.buff)??new Map<string,Set<number>>();
    rows.set(pick.buff,group);
    const key=JSON.stringify([pick.chosen,goal??null,adjustments]);
    const cycles=group.get(key)??new Set<number>();
    cycles.add(cycle);
    group.set(key,cycles);
   }
  }
  for(const [buff,group] of rows){
   section.append(line('h4',buff));
   for(const [key,cycles] of group){
    const [recipients,goal,adjustments]=JSON.parse(key) as [number[],number|null,string[]];
    const row=line('div','');
    row.className='buff-result-row';
    const heading=line('div','');
    heading.className='buff-row-heading';
    heading.append(line('strong',timing(cycles)));
    if(goal!==null){
     const received=recipients.includes(goal);
     const status=line('span',name(goal)+(received?' 목표 달성':' 미수혜'));
     status.className=received?'buff-hit':'buff-miss';
     heading.append(status);
    }
    const people=line('div','');
    people.className='buff-people';
    people.append(line('small','받은 니케'));
    for(const code of recipients){
     const person=line('span','');
     const nikke=team.find(n=>n.blablaNameCode===code);
     if(nikke?.imageUrl){
      const image=document.createElement('img');
      image.src='/'+nikke.imageUrl;
      image.alt='';
      person.append(image);
     }
     person.append(line('strong',name(code)));
     people.append(person);
    }
    if(!recipients.length)people.append(line('strong','없음'));
    row.append(heading,people);
    if(adjustments.length){
     const adjustment=line('div','');
     adjustment.className='buff-adjustment';
     adjustment.append(line('small',adjustments[0].includes('%p')?'필요 오버공증':'대상 조건'));
     const values=line('div','');
     adjustments.forEach((value,index)=>{
      if(index)values.append(line('small','또는'));
      values.append(line('b',value));
     });
     adjustment.append(values);
     row.append(adjustment);
    }
    section.append(row);
   }
  }

  if(!rows.size)section.append(line('p','이번 전투에 미란다의 버프 대상 선정 기록이 없어요.'));
  return section;
 }

 root.addEventListener('change',event=>{
  const input=event.target as HTMLElement;
  const panel=input.closest<HTMLDetailsElement>('.calculator-card');
  if(panel&&input.matches('[data-goal-mode],[data-goal-target],[data-growth-target]')){
   const cached=saved.get(panel);
   if(cached)panel.querySelector('[data-timeline-result]')!.replaceChildren(render(panel,'현재 육성',cached.result,cached.team));
  }
 });
 root.addEventListener('calculator-draft-reset',event=>{
  const panel=(event.target as HTMLElement).closest<HTMLDetailsElement>('.calculator-card');
  if(panel)invalidate(panel);
 });
 const events=new AbortController();
 for(const event of ['mimir-account-changed','mimir-account-profile-changed']){
  document.addEventListener(event,()=>root.querySelectorAll<HTMLDetailsElement>('.calculator-card').forEach(invalidate),{signal:events.signal});
 }
 window.addEventListener('hashchange',()=>events.abort(),{once:true});
 root.addEventListener('click',async event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-calculate]');
  const panel=button?.closest<HTMLDetailsElement>('.calculator-card');
  if(!button||button.disabled||!panel?.open)return;
  invalidate(panel);
  const revision=revisions.get(panel);
  const output=panel.querySelector<HTMLElement>('[data-timeline-result]')!;
  const current=()=>isCurrent()&&revisions.get(panel)===revision;
  const team=squadFor(panel).filter((id):id is string=>id!==null).map(id=>byId.get(id));
  button.disabled=true;
  output.textContent='편성을 계산하고 있어요.';
  try{
   await accountReady;
   if(!current())return;
   const openId=(accountSession.accounts.find(account=>account.selected)??accountSession.accounts[0])?.id;
   if(!openId||!accountSession.user)throw Error('로그인하고 지휘관을 연동해 주세요.');
   if(!usesFirebase||isTestAccount())throw Error('실제 Firebase 연동 계정에서 계산할 수 있어요.');
   if(!team.every((nikke):nikke is Nikke=>!!nikke&&Number.isSafeInteger(nikke.blablaNameCode)))throw Error('연동 코드가 없는 니케가 편성되어 있어요.');
   const {calculateFirebaseTimeline}=await import('./firebase-client');
   if(!current())return;
   const codes=team.map(nikke=>nikke.blablaNameCode!);
   const changes=Object.fromEntries(Object.entries(settings(panel)).filter(([code])=>codes.includes(Number(code))));
   const modified=Object.keys(changes).length>0;
   const {baseline,settingsApplied}=await calculateFirebaseTimeline({openId,team:codes,...(modified?{settings:changes}:{})});
   if(modified&&!settingsApplied)throw Error('육성 설정을 지원하는 계산 함수 배포가 필요해요.');
   if(!current())return;
   saved.set(panel,{result:baseline,team});
   output.replaceChildren(render(panel,'현재 육성',baseline,team));
  }catch(error){
   if(current())output.textContent=error instanceof Error?error.message:'계산하지 못했어요.';
  }finally{button.disabled=false;}
 });
 return invalidate;
}
