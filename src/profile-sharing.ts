import type {AccountProfile,RawProfile} from '../shared/account';
import {firebaseFunctionsBase} from './firebase-config';

export interface ProfileShareSettings {shareId:string|null}
type ShareAction='status'|'enable'|'disable';
type PublicProfile=Pick<AccountProfile,'scores'|'elementScores'|'nikkeComparisons'|'coopScores'|'bufferRanks'>&{
 profile:RawProfile;
 updatedAt:string;
 representativeBadgeId?:string|null;
};

export async function readSharedProfile(shareId:string):Promise<AccountProfile&Pick<PublicProfile,'representativeBadgeId'>>{
 const url=new URL('mimirProfileSharing',firebaseFunctionsBase);
 url.searchParams.set('shareId',shareId);
 const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});
 if(response.status===404)throw Error('공유 프로필을 찾을 수 없어요. 비공개이거나 링크가 변경됐을 수 있어요.');
 if(!response.ok)throw Error('공유 프로필을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
 const {data}=await response.json() as {data:PublicProfile};
 return {...data,account:{id:'',nickname:data.profile.nickname,server:'',updatedAt:data.updatedAt,selected:false},scoreStatus:'saved'};
}

export async function shareSettings(openId:string,action:ShareAction='status'):Promise<ProfileShareSettings>{
 const {firebaseProfileShareSettings}=await import('./firebase-client');
 return firebaseProfileShareSettings(openId,action);
}

export const profileShareUrl=(id:string)=>new URL('/profile/'+id,location.origin).href;

export async function mountProfileShareSettings(section:HTMLElement,account:{id:string;nickname:string;server:string}){
 section.innerHTML='<h2>육성 프로필 공개 설정</h2><p class="union-settings-account"></p><form><fieldset disabled aria-label="육성 프로필 공개 범위"><label><input type="radio" name="profile-sharing" value="disable"> 비공개</label><label><input type="radio" name="profile-sharing" value="enable"> 링크 공개</label><button class="primary" type="submit" disabled>저장</button></fieldset><p role="status"></p></form><p>링크를 아는 사람이 지휘관 닉네임, 마지막 동기화 일시, 니케 육성과 스코어를 볼 수 있어요.</p>';
 section.querySelector('.union-settings-account')!.textContent=account.nickname+' · '+account.server+' 서버';
 const form=section.querySelector('form')!;
 const status=form.querySelector<HTMLElement>('[role=status]')!;
 const fieldset=form.querySelector('fieldset')!;
 const button=form.querySelector('button')!;
 const privateOption=form.querySelector<HTMLInputElement>('[value=disable]')!;
 const publicOption=form.querySelector<HTMLInputElement>('[value=enable]')!;
 let saved:ProfileShareSettings;
 function setSaved(settings:ProfileShareSettings){
  saved=settings;
  privateOption.checked=!saved.shareId;
  publicOption.checked=!!saved.shareId;
  button.disabled=true;
 }
 async function load(){
  status.textContent='공개 설정을 확인하는 중…';
  try{
   setSaved(await shareSettings(account.id));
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
 }
 form.onchange=()=>{
  button.disabled=publicOption.checked===!!saved.shareId;
  status.textContent='';
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(fieldset.disabled||button.disabled)return;
  const action=publicOption.checked?'enable':'disable';
  fieldset.disabled=true;
  button.disabled=true;
  status.textContent='저장했어요.';
  try{
   setSaved(await shareSettings(account.id,action));
  }catch{
   setSaved(saved);
   status.textContent='저장을 확인하지 못해 이전 설정으로 되돌렸어요. 다시 시도해 주세요.';
  }finally{
   fieldset.disabled=false;
  }
 };
 await load();
}
