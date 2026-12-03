import './union-page.css';
type Settings = {average:boolean;individual:boolean};
export async function mountUnionSettings(root:HTMLElement,account:{id:string;nickname:string;server:string},api:<T>(path:string,body:unknown)=>Promise<T>){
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
 form.onchange=()=>{
  button.disabled=average.checked===saved.average&&individual.checked===saved.individual;
  status.textContent='';
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(fieldset.disabled||button.disabled)return;
  const settings={average:average.checked,individual:individual.checked};
  fieldset.disabled=true;
  button.disabled=true;
  status.textContent='저장했어요.';
  try{
   const {data}=await api<{data:Settings}>('/union/settings',{openId:account.id,settings});
   setSaved(data);
   document.dispatchEvent(new Event('mimir-union-settings-changed'));
  }catch{
   setSaved(saved);
   status.textContent='저장을 확인하지 못해 이전 설정으로 되돌렸어요. 다시 시도해 주세요.';
  }finally{fieldset.disabled=false;}
 };
 await load();
}
