type Source<T>={id:string;from?:T};
const sourceSelector='[data-add],[data-slot],[data-calculator-slot]';

export function mountNikkeDrag<T>(root:HTMLElement,options:{
 source:(button:HTMLButtonElement)=>Source<T>|null;
 target:(element:Element|null)=>HTMLElement|null;
 drop:(target:HTMLElement,source:Source<T>)=>void;
 finish:()=>void;
}){
 let drag:{source:Source<T>;button:HTMLButtonElement;x:number;y:number;pointer:number;ghost?:HTMLElement}|null=null;
 let target:HTMLElement|null=null;
 let suppressClick=false;
 function highlight(next:HTMLElement|null){
  if(next===target)return;
  target?.classList.remove('drop-ready');
  target=next;
  target?.classList.add('drop-ready');
 }
 function clear(){
  if(!drag)return;
  drag.ghost?.remove();
  drag.button.classList.remove('drag-origin');
  drag=null;
  highlight(null);
  options.finish();
 }
 function dropAt(event:PointerEvent){
  const next=options.target(document.elementFromPoint(event.clientX,event.clientY));
  return next&&root.contains(next)?next:null;
 }
 root.addEventListener('click',event=>{
  if(!suppressClick)return;
  suppressClick=false;
  event.preventDefault();
  event.stopImmediatePropagation();
 },true);
 root.addEventListener('pointerdown',event=>{
  if(drag||event.button!==0||event.pointerType==='touch')return;
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>(sourceSelector);
  if(!button||button.disabled)return;
  const source=options.source(button);
  if(!source)return;
  drag={source,button,x:event.clientX,y:event.clientY,pointer:event.pointerId};
  button.setPointerCapture(event.pointerId);
 });
 root.addEventListener('pointermove',event=>{
  if(!drag||drag.pointer!==event.pointerId)return;
  if(!drag.ghost){
   if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<=6)return;
   drag.button.classList.add('drag-origin');
   const ghost=drag.button.cloneNode(true) as HTMLElement;
   ghost.className='nikke-add pointer-ghost';
   for(const key of ['data-add','data-slot','data-calculator-slot'])ghost.removeAttribute(key);
   ghost.style.width=drag.button.getBoundingClientRect().width+'px';
   ghost.tabIndex=-1;
   ghost.setAttribute('aria-hidden','true');
   root.append(ghost);
   drag.ghost=ghost;
  }
  event.preventDefault();
  drag.ghost.style.left=event.clientX+'px';
  drag.ghost.style.top=event.clientY+'px';
  highlight(dropAt(event));
 });
 root.addEventListener('pointerup',event=>{
  if(!drag||drag.pointer!==event.pointerId)return;
  const {source,ghost}=drag;
  const drop=ghost?dropAt(event):null;
  clear();
  if(!ghost)return;
  event.preventDefault();
  suppressClick=true;
  window.setTimeout(()=>{suppressClick=false;},0);
  if(drop)options.drop(drop,source);
 });
 for(const event of ['pointercancel','lostpointercapture'] as const){
  root.addEventListener(event,input=>{if(input.pointerId===drag?.pointer)clear();});
 }
 root.addEventListener('dragstart',event=>{
  if((event.target as HTMLElement).closest(sourceSelector))event.preventDefault();
 });
 return ()=>drag!==null;
}
