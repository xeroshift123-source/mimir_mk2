import {loadingMarkup} from './loading';
import {saveBadgeDisplay} from './badge-save';
import definitions from './data/achievement-badges.json';
import type {Nikke} from './deck-model';
import type {Growth} from './profile-data';
import type {BadgeState} from '../shared/achievements';
import {api,accountSession,isTestAccount,usesFirebase} from './account-client';
import {buildRecap} from './recap-data';
import {showRepresentativeBadge} from './representative-badge';
import type {RecapContext,RecapCard} from './recap-data';
import './commander-journey.css';
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const pendingBadgeSaves=new Map<string,Promise<void>>(),badgeDrafts=new Map<string,string[]>();
let cachedBadges:{userId:string;request:Promise<BadgeState>}|undefined;
const readBadges=()=>{const userId=accountSession.user?.id??'';if(!cachedBadges||cachedBadges.userId!==userId){const request=api<BadgeState>('/badges');cachedBadges={userId,request};void request.catch(()=>{if(cachedBadges?.request===request)cachedBadges=undefined;});}return cachedBadges.request;};
document.addEventListener('mimir-account-changed',()=>{cachedBadges=undefined;});
document.addEventListener('mimir-badges-changed',event=>{const detail=(event as CustomEvent<{userId:string;state:BadgeState}>).detail;cachedBadges=detail?.userId===accountSession.user?.id?{userId:detail.userId,request:Promise.resolve(detail.state)}:undefined;});
function badgeSaveStatus(message:string,phase:string){document.querySelector('.badge-save-status')?.remove();const node=document.createElement('div');node.className='badge-save-status';node.setAttribute('role',phase==='failed'?'alert':'status');const text=document.createElement('span');text.textContent=message;node.append(text);if(phase==='failed'){const close=document.createElement('button');close.textContent='닫기';close.onclick=()=>node.remove();node.append(close);}document.body.append(node);if(phase==='saved')window.setTimeout(()=>node.remove(),4500);}
document.addEventListener('mimir-account-changed',()=>document.querySelector('.badge-save-status')?.remove());
function dialog(title:string){const d=document.createElement('dialog');d.className='journey-dialog';d.setAttribute('aria-label',title);d.innerHTML=`<header><h2>${title}</h2><button data-close aria-label="닫기">×</button></header><div class="journey-body"></div>`;document.body.append(d);d.querySelector('[data-close]')!.addEventListener('click',()=>d.close());d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;}
export async function loadRepresentativeBadge(root:HTMLElement,catalog?:Nikke[]){
 const userId=accountSession.user?.id;
 if(!userId)return;
 const request=readBadges();
 try{
  const {representativeBadgeId:id}=await request;
  const isCurrent=()=>root.isConnected&&accountSession.user?.id===userId&&cachedBadges?.request===request;
  await showRepresentativeBadge(root,id,isCurrent,catalog);
 }catch{/* Keep the default avatar if badges fail to load. */}
}
export async function showBadges(catalog:Nikke[],demo=false){
 const d=dialog('나의 뱃지'),body=d.querySelector<HTMLElement>('.journey-body')!;body.innerHTML=loadingMarkup("뱃지를 불러오는 중…");
 let state:BadgeState={unlocks:[],displayedBadgeIds:[]};
 try{if(!demo){const pending=pendingBadgeSaves.get(accountSession.user?.id??'');if(pending)await pending.catch(()=>{});state=await readBadges();}}catch(e){body.textContent=(e as Error).message;return;}
 if(!d.isConnected)return;
 const items=[...definitions,...state.unlocks.filter(u=>u.id.startsWith('worldcup_')).flatMap(u=>{const n=catalog.find(n=>u.id==='worldcup_'+n.id);return n?[{id:u.id,name:'최애의 아이',condition:'나의 정실 · '+n.name,comment:'내 아내임.',image:'/'+n.imageUrl}]:[];}),...state.unlocks.filter(u=>u.id.startsWith('ultimate_')).flatMap(u=>{const n=catalog.find(n=>n.blablaNameCode===Number(u.id.slice(9)));return n?[{id:u.id,name:'최강의 '+n.name,condition:'이 니케는 정말 최강입니다...',comment:'최강의 니케입니다!',image:'/'+n.imageUrl}]:[];})];
 const earned=new Map(state.unlocks.map(u=>[u.id,u.acquiredAt]));const displayLimit=10;let selected=[...(badgeDrafts.get(accountSession.user?.id??'')??state.displayedBadgeIds)],filter='all',notice='',busy=false;
 const pending=(id:string)=>!usesFirebase&&(['thousand_days','fashionista','battle_data'].includes(id)||id.startsWith('first_class_'));
 const userId=accountSession.user?.id;
 const canChooseRepresentative=usesFirebase&&!demo&&!isTestAccount();
 let activeBadge='';
 const showcase=()=>selected.map(id=>{
  const badge=items.find(b=>b.id===id);
  if(!badge)return '';
  const active=activeBadge===id,isRepresentative=state.representativeBadgeId===id;
  return `<div class="badge-showcase-item ${isRepresentative?'is-representative':' '} ${active?'is-active':''}"><button class="badge-showcase-select" data-select-showcase="${esc(id)}" aria-pressed="${active}" aria-label="${esc(badge.name)}${isRepresentative?' · 대표 뱃지':''}" ${busy?'disabled':''}><img src="${esc(badge.image)}" alt=""/></button>${active?`<button class="badge-showcase-remove" data-remove-showcase="${esc(id)}" aria-label="${esc(badge.name)} 전시 해제" ${busy?'disabled':''}>×</button>`:''}${active&&canChooseRepresentative?`<button class="badge-showcase-representative" data-mark-representative="${esc(id)}" aria-label="${esc(badge.name)} ${isRepresentative?'대표 해제':'대표 뱃지로 설정'}" ${busy?'disabled':''}>${isRepresentative?'대표 해제':'대표'}</button>`:isRepresentative?'<span class="badge-showcase-representative">대표</span>':''}</div>`;
 }).join('')||'<span>획득한 뱃지를 눌러 전시하세요.</span>';
 async function saveRepresentative(representative:string|null){
  if(!userId||accountSession.user?.id!==userId||!canChooseRepresentative)return;
  busy=true;notice='대표 뱃지를 저장하고 있어요.';render();
  try{
   const saved=await api<{representativeBadgeId:string|null}>('/badges/representative',{badgeId:representative||null});
   if(accountSession.user?.id!==userId)return;
   state={...state,representativeBadgeId:saved.representativeBadgeId};
   notice='대표 뱃지를 저장했어요.';
   document.dispatchEvent(new CustomEvent('mimir-badges-changed',{detail:{userId,state}}));
  }catch(error){notice=(error as Error).message;}
  finally{busy=false;if(d.isConnected)render();}
 }
 const render=()=>{body.innerHTML=`${demo||isTestAccount()?'<p class="journey-note">테스트 데이터 · 실제 획득 기록은 저장하지 않습니다.</p>':''}<p>획득 ${earned.size}개 · 전시 ${selected.length}/${displayLimit}</p><div class="badge-showcase" aria-label="전시할 뱃지">${showcase()}</div><div class="journey-tools"><button data-filter="all" aria-pressed="${filter==='all'}">전체</button><button data-filter="earned" aria-pressed="${filter==='earned'}">획득</button><button data-save ${busy||demo||JSON.stringify(selected)===JSON.stringify(state.displayedBadgeIds)?'disabled':''}>${busy?loadingMarkup('저장 중…'):'전시 저장'}</button></div><p class="journey-notice" role="status">${esc(notice)}</p><div class="achievement-grid">${items.filter(b=>filter!=='earned'||earned.has(b.id)).map(b=>{const unlocked=earned.has(b.id);const frame=b as typeof definitions[number];return `<button class="achievement ${unlocked?'earned':''}" data-toggle="${esc(b.id)}" aria-pressed="${selected.includes(b.id)}" ${!unlocked||busy?'disabled':''}><span class="achievement-art"><img src="${esc(b.image)}" alt="" loading="lazy" style="transform:scale(${frame.imageScale??1});object-position:${50+(frame.focusX??0)*50}% ${50+(frame.focusY??0)*50}%"/></span><strong>${esc(b.name)}</strong><span>${unlocked?esc(b.condition):'???'}</span><small>${unlocked?'획득 · '+new Date(earned.get(b.id)!).toLocaleDateString('ko-KR'):pending(b.id)?'조건 데이터 연동 대기':'미획득'}</small>${unlocked?`<em>${esc(b.comment)}</em>`:''}</button>`;}).join('')}${filter==='earned'&&earned.size===0?'<p>아직 획득한 뱃지가 없어요.</p>':''}</div>`;};
 body.addEventListener('click',e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button');if(!b||busy)return;if(b.dataset.selectShowcase){activeBadge=b.dataset.selectShowcase;render();body.querySelector<HTMLButtonElement>('[data-select-showcase="'+CSS.escape(activeBadge)+'"]')?.focus();return;}if(b.dataset.removeShowcase){selected=selected.filter(id=>id!==b.dataset.removeShowcase);activeBadge='';render();body.querySelector<HTMLButtonElement>('[data-select-showcase], [data-filter]')?.focus();return;}if(b.dataset.markRepresentative){void saveRepresentative(state.representativeBadgeId===b.dataset.markRepresentative?null:b.dataset.markRepresentative);return;}if(b.dataset.filter){filter=b.dataset.filter;render();}if(b.dataset.toggle&&earned.has(b.dataset.toggle)){const id=b.dataset.toggle;if(selected.includes(id)){selected=selected.filter(x=>x!==id);if(activeBadge===id)activeBadge='';}else if(selected.length<displayLimit)selected.push(id);else notice=`뱃지는 최대 ${displayLimit}개까지 전시할 수 있어요.`;render();}if(b.hasAttribute('data-save')&&!demo){const savingUser=accountSession.user?.id;if(!savingUser)return;if(pendingBadgeSaves.has(savingUser)){notice='이전 변경을 저장 중이에요.';render();return;}const ids=[...selected];busy=true;badgeDrafts.set(savingUser,ids);
 const work=saveBadgeDisplay(state,ids,{persist:badgeIds=>api('/badges/display',{badgeIds}),isCurrent:()=>accountSession.user?.id===savingUser,apply:(next,phase,error)=>{state=next;notice=phase==='pending'?'화면에 반영했어요. 저장 중…':phase==='saved'?'전시 뱃지를 저장했어요.':'저장하지 못해 이전 전시로 되돌렸어요. '+error+' 선택은 유지됩니다. 다시 저장해 주세요.';badgeSaveStatus(notice,phase);if(phase==='saved')badgeDrafts.delete(savingUser);document.dispatchEvent(new CustomEvent('mimir-badges-changed',{detail:{userId:savingUser,state:next,phase,message:notice}}));if(d.isConnected)render();}}).catch(()=>{}).finally(()=>{pendingBadgeSaves.delete(savingUser);busy=false;if(d.isConnected)render();});pendingBadgeSaves.set(savingUser,work);d.close();
 }});render();
}
export async function loadBadgeShowcase(root:HTMLElement,catalog:Nikke[]){
 try{const state=await readBadges();if(!root.isConnected)return;root.replaceChildren();for(const id of state.displayedBadgeIds){const b=definitions.find(b=>b.id===id),n=catalog.find(n=>id==='ultimate_'+n.blablaNameCode||id==='worldcup_'+n.id);if(!b&&!n)continue;const img=document.createElement('img');img.src=b?.image??'/'+n!.imageUrl;img.alt=b?.name??(id.startsWith('worldcup_')?'최애의 아이 · ':'최강의 ')+n!.name;img.title=img.alt;root.append(img);}if(!root.childElementCount)root.textContent='전시한 뱃지가 없어요. 뱃지 관리에서 선택해 주세요.';}catch{if(root.isConnected)root.textContent='뱃지를 불러오지 못했어요.';}
}
function recapSvg(card:RecapCard,demo:boolean,current:number,total:number,image=card.image??''){
 const eyebrow=card.eyebrow??'TOGETHER WITH NIKKE',accent=card.accent??'#ffe6a0',ink=card.textColor??'#ffffff';
 const ctx=document.createElement('canvas').getContext('2d')!;
 const lines=(value:string,size:number,width:number)=>{ctx.font='900 '+size+'px "Malgun Gothic","Noto Sans KR",sans-serif';const result:string[]=[];for(const para of value.split('\n')){let line='';for(const ch of para){if(line&&ctx.measureText(line+ch).width-(size===42?(line.length)*1.8:0)>width){result.push(line);line='';}line+=ch;}result.push(line);}return result;};
 const title=lines(card.title,42,525),detailY=124+title.length*51.24+28;
 let pillY=detailY,pillX=54;const pills=card.detail?card.detail.split('\n').map(value=>{const wrapped=lines(value,14,442);ctx.font='800 14px "Malgun Gothic","Noto Sans KR",sans-serif';const width=Math.min(470,Math.max(...wrapped.map(line=>ctx.measureText(line).width))+28),height=wrapped.length*19+18;if(pillX+width>524){pillX=54;pillY+=47;}const svg='<rect x="'+pillX+'" y="'+pillY+'" width="'+width+'" height="'+height+'" rx="'+height/2+'" fill="'+ink+'" fill-opacity="'+(ink==='#ffffff'?'.13':'.08')+'" stroke="'+accent+'" stroke-opacity=".5"/>'+wrapped.map((line,i)=>'<text x="'+(pillX+14)+'" y="'+(pillY+23+i*19)+'" font-size="14" font-weight="800">'+esc(line)+'</text>').join('');pillX+=width+9;return svg;}).join(''):'';
 const stops=card.colors.map((color,i)=>'<stop offset="'+(card.colors.length===3?[0,.52,1][i]:i/(card.colors.length-1))+'" stop-color="'+color+'"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 720 1080" width="720" height="1080"><defs><linearGradient id="bg" x2="1" y2="1">'+stops+'</linearGradient><linearGradient id="fade"><stop stop-color="black"/><stop offset=".05" stop-color="white" stop-opacity=".05"/><stop offset=".15" stop-color="white" stop-opacity=".25"/><stop offset=".28" stop-color="white" stop-opacity=".6"/><stop offset=".4" stop-color="white" stop-opacity=".9"/><stop offset=".48" stop-color="white"/><stop offset="1" stop-color="white"/></linearGradient><mask id="portrait-mask"><rect x="316" y="278" width="440" height="810" fill="url(#fade)"/></mask><linearGradient id="veil"><stop stop-color="'+card.colors[0]+'" stop-opacity=".96"/><stop offset=".45" stop-color="'+card.colors[0]+'" stop-opacity=".72"/><stop offset=".78" stop-color="'+card.colors[0]+'" stop-opacity="'+(image?'.02':'.18')+'"/></linearGradient><clipPath id="edge"><rect width="720" height="1080" rx="32"/></clipPath></defs><g clip-path="url(#edge)"><rect width="720" height="1080" fill="url(#bg)"/><g fill="none" stroke="'+accent+'" stroke-width="2" opacity=".18"><circle cx="660" cy="80" r="150"/><circle cx="665" cy="80" r="75"/><path d="M30 987.5h190" stroke-width="5" transform="rotate(-6.875 125 987.5)"/></g>'+(image?'<image href="'+esc(image)+'" x="316" y="278" width="440" height="810" preserveAspectRatio="xMaxYMax meet" mask="url(#portrait-mask)"/>':'')+'<rect width="720" height="1080" fill="url(#veil)"/><g font-family="Malgun Gothic,Noto Sans KR,sans-serif" font-weight="900" fill="'+ink+'"><path d="M54 63h36" stroke="'+accent+'" stroke-width="4"/><text x="102" y="69" fill="'+accent+'" font-size="15" letter-spacing="1.8">'+eyebrow+'</text>'+title.map((line,i)=>'<text x="54" y="'+(164+i*51.24)+'" font-size="42" letter-spacing="-1.8">'+esc(line)+'</text>').join('')+pills+'<text x="54" y="1030" font-size="18" letter-spacing="2">MIMIR</text><text x="674" y="1030" text-anchor="end" font-size="14" opacity=".82">'+current+' / '+total+'</text></g></g></svg>';
}
export async function recapImage(card:RecapCard,_nickname:string,demo:boolean,current=1,total=1):Promise<Blob>{
 await document.fonts.ready;
 let embedded='';if(card.image){const response=await fetch(card.image);if(!response.ok)throw Error('캐릭터 이미지를 불러오지 못했어요.');const blob=await response.blob();embedded=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('이미지를 읽지 못했어요.'));reader.readAsDataURL(blob);});}
 const svg=recapSvg(card,demo,current,total,embedded),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 try{const img=new Image();img.src=url;await img.decode();const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1620;const ctx=canvas.getContext('2d');if(!ctx)throw Error('이미지를 만들 수 없어요.');ctx.drawImage(img,0,0,1080,1620);return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('저장 이미지를 만들지 못했어요.')),'image/png'));}finally{URL.revokeObjectURL(url);}
}
const recapIcon=(name:string)=>{
 const paths:Record<string,string>={prev:'<path d="m14 6-6 6 6 6"/>',next:'<path d="m10 6 6 6-6 6"/>',copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',save:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
};
export function showRecap(roster:Growth[],seed:string,nickname:string,demo=false,skipped=0,context:RecapContext={}){
 const cards=buildRecap(roster,seed,context),d=dialog('나의 리캡'),body=d.querySelector<HTMLElement>('.journey-body')!;let index=0,saving=false,notice='';
 const render=()=>{const c=cards[index];body.innerHTML=`<p class="journey-note">${demo?'합성 데이터 예시 · ':''}${esc(nickname)} · 현재 저장된 육성 정보${skipped?' · 정보 미수집 '+skipped+'명 제외':''}</p>${c?`<article class="recap-card">${recapSvg(c,demo,index+1,cards.length)}</article><div class="recap-toolbar" role="toolbar" aria-label="리캡 카드 이동과 이미지 내보내기"><div class="recap-navigation"><button data-prev title="이전 카드" aria-label="이전 카드" ${index===0||saving?'disabled':''}>${recapIcon('prev')}</button><span aria-live="polite">${index+1}<i>/</i>${cards.length}</span><button data-next title="다음 카드" aria-label="다음 카드" ${index===cards.length-1||saving?'disabled':''}>${recapIcon('next')}</button></div><div class="recap-export"><button data-copy title="이미지 복사" aria-label="이미지 복사" ${saving?'disabled':''}>${recapIcon('copy')}</button><button data-download title="이미지 저장" aria-label="이미지 저장" ${saving?'disabled':''}>${recapIcon('save')}</button></div></div>`:'<p>리캡을 만들 수 있는 육성 정보가 없어요.</p>'}<p class="recap-notice" role="status">${saving?loadingMarkup(notice):esc(notice)}</p>`;};
 body.addEventListener('click',e=>{
  const b=(e.target as HTMLElement).closest('button');if(!b||saving)return;
  if(b.hasAttribute('data-prev')){index=Math.max(0,index-1);render();}
  if(b.hasAttribute('data-next')){index=Math.min(cards.length-1,index+1);render();}
  const copy=b.hasAttribute('data-copy');
  if(copy||b.hasAttribute('data-download')){
   if(copy&&(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')){notice='이 브라우저에서는 이미지 복사를 지원하지 않아요. 저장 버튼을 이용해 주세요.';render();return;}
   const card=cards[index],page=index;saving=true;notice=copy?'이미지 복사 중…':'이미지 생성 중…';render();
   const result=recapImage(card,nickname,demo,page+1,cards.length);
   const work=copy?navigator.clipboard.write([new ClipboardItem({'image/png':result})]).then(()=>{notice='이미지를 복사했어요.';}):result.then(blob=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`MIMIR-리캡-${demo?'예시-':''}${page+1}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);notice='이미지를 저장했어요.';});
   void result.catch(()=>{});
   void work.catch(e=>{notice=copy?'이미지를 복사하지 못했어요. 클립보드 권한을 확인하거나 저장 버튼을 이용해 주세요.':e.message;}).finally(()=>{saving=false;if(d.isConnected)render();});
  }
 });
 d.addEventListener('keydown',e=>{if(!saving&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();index=Math.max(0,Math.min(cards.length-1,index+(e.key==='ArrowRight'?1:-1)));render();}});render();
}
