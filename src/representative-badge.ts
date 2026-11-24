import definitions from './data/achievement-badges.json';
import type {Nikke} from './deck-model';

let catalogRequest:Promise<Nikke[]>|undefined;
async function badgeImage(id:string,catalog?:Nikke[]){
 const badge=definitions.find(item=>item.id===id);
 if(badge)return {src:badge.image,name:badge.name};
 const worldcup=id.startsWith('worldcup_');
 if(!worldcup&&!id.startsWith('ultimate_'))return;
 const entries=catalog??await (catalogRequest??=fetch('/data/nikkes.json').then((response):Promise<Nikke[]>=>{
  if(!response.ok)throw Error('니케 정보를 불러오지 못했어요.');
  return response.json();
 }).catch(error=>{catalogRequest=undefined;throw error;}));
 const nikke=entries.find(item=>worldcup?id==='worldcup_'+item.id:id==='ultimate_'+item.blablaNameCode);
 if(nikke)return {src:'/'+nikke.imageUrl,name:(worldcup?'최애의 아이 · ':'최강의 ')+nikke.name};
}

export async function showRepresentativeBadge(root:HTMLElement,id:string|null|undefined,active=()=>root.isConnected,catalog?:Nikke[]){
 if(!active())return;
 root.querySelector('.representative-badge-image')?.remove();
 root.classList.remove('has-representative-badge');
 if(!id)return;
 try{
  const badge=await badgeImage(id,catalog);
  if(!badge||!active())return;
  const image=new Image();
  image.className='representative-badge-image';
  if(id.startsWith('ultimate_'))image.classList.add('representative-badge-portrait');
  image.alt=badge.name;
  image.title=badge.name;
  image.onload=()=>{
   if(!active())return;
   root.querySelector('.representative-badge-image')?.remove();
   root.append(image);
   root.classList.add('has-representative-badge');
  };
  image.src=badge.src;
 }catch{/* Leave the default avatar visible. */}
}
