import fs from 'node:fs';
const p='src/builder.ts';let s=fs.readFileSync(p,'utf8');
s=s.replace('<div class="mobile-builder-nav"><button data-action="jump-slots">↑ 스쿼드 보기</button><span id="mobile-target"></span><button data-action="jump-catalog">니케 선택 ↓</button></div>','<div class="mobile-builder-nav"><button data-action="open-nikke-sheet" aria-haspopup="dialog" aria-controls="builder-nikke-sheet"><span class="builder-sheet-grip" aria-hidden="true"></span><span>니케 목록 열기</span><small id="mobile-target"></small></button></div>');
const anchor=" root.querySelector('.builder-layout')!.prepend(catalogColumn);";
s=s.replace(anchor,anchor+`
 // Reuse one catalog so search, filters and scroll position survive sheet toggles.
 const sheet=document.createElement('dialog');sheet.id='builder-nikke-sheet';sheet.className='builder-nikke-sheet';sheet.setAttribute('aria-label','니케 목록');
 sheet.innerHTML='<header class="builder-sheet-heading"><button type="button" data-action="close-nikke-sheet" aria-label="니케 목록 닫기"><span class="builder-sheet-grip" aria-hidden="true"></span>닫기</button></header>';
 root.querySelector('.builder-page')!.append(sheet);
 const mobileLayout=window.matchMedia('(max-width:800px)');
 const sheetBody=document.createElement('div');sheetBody.className='builder-sheet-body';sheet.append(sheetBody);
 const openSheet=()=>{if(!mobileLayout.matches||sheet.open)return;sheetBody.append(catalogColumn);sheet.showModal();};
 const restoreCatalog=()=>{root.querySelector('.builder-layout')?.prepend(catalogColumn);};
 sheet.addEventListener('close',restoreCatalog);
 sheet.addEventListener('click',event=>{if(event.target===sheet){const r=sheet.getBoundingClientRect();if(event.clientY<r.top||event.clientY>r.bottom||event.clientX<r.left||event.clientX>r.right)sheet.close();}});
 sheet.addEventListener('cancel',event=>event.stopPropagation());
 const layoutEvents=new AbortController();
 mobileLayout.addEventListener('change',()=>{if(!isCurrent()){layoutEvents.abort();return;}if(!mobileLayout.matches&&sheet.open){sheet.close();restoreCatalog();}},{signal:layoutEvents.signal});
 window.addEventListener('hashchange',()=>{if(sheet.open)sheet.close();layoutEvents.abort();},{once:true,signal:layoutEvents.signal});
`);
s=s.replace("if(b.dataset.add){selectedNikke=", "if(b.dataset.action==='open-nikke-sheet')openSheet();\n  if(b.dataset.action==='close-nikke-sheet')sheet.close();\n  if(b.dataset.add){selectedNikke=");
s=s.replace("renderWorkspace();renderCatalog();toast(selectedNikke?", "renderWorkspace();renderCatalog();if(sheet.open)sheet.close();toast(selectedNikke?");
s=s.replace('선택됨 · 오른쪽 빈칸을 눌러 배치하세요.', '선택됨 · 스쿼드의 빈칸을 눌러 배치하세요.');
s=s.replace('왼쪽 목록에서 니케를 먼저 선택해 주세요.', '니케 목록에서 니케를 먼저 선택해 주세요.');
s=s.replace("if(e.key==='Escape'&&selectedNikke)","if(e.key==='Escape'&&!sheet.open&&selectedNikke)");
fs.writeFileSync(p,s);
fs.appendFileSync('src/builder.css',`\n/* Mobile uses the original squad-first layout and a reusable catalog sheet. */
.builder-nikke-sheet{width:100%;max-width:none;height:70dvh;max-height:calc(100dvh - env(safe-area-inset-top) - 12px);margin:auto 0 0;padding:0;box-sizing:border-box;border:0;border-radius:16px 16px 0 0;background:var(--surface);color:var(--text);overflow:hidden}
.builder-nikke-sheet[open]{display:flex;flex-direction:column}
.builder-nikke-sheet::backdrop{background:#0006}
.builder-sheet-heading{flex:none;display:flex;justify-content:center}
.builder-sheet-heading button{display:flex;align-items:center;gap:16px;min-height:36px;padding:6px 18px;background:none;color:inherit;font-size:12px}
.builder-sheet-grip{display:block;width:40px;height:4px;background:var(--text-muted);border-radius:4px}
.builder-sheet-body{flex:1;min-height:0;overflow:hidden;padding-bottom:env(safe-area-inset-bottom)}
.builder-page .builder-nikke-sheet .catalog-column{display:flex;flex-direction:column;height:100%;min-height:0;position:static;padding:0 14px;box-sizing:border-box}
.builder-page .builder-nikke-sheet .catalog-column>.catalog-title{flex:none;margin-bottom:6px}
.builder-page .builder-nikke-sheet .catalog-panel{flex:1;min-height:0;max-height:none;padding:10px;overflow-y:auto;overscroll-behavior:contain}
.builder-nikke-sheet .catalog-panel>*{flex-shrink:0}
.builder-page .builder-nikke-sheet .nikke-grid{flex:1;min-height:100px;max-height:none;grid-auto-rows:max-content;align-content:start;overflow-y:auto;overscroll-behavior:contain}
@media(max-width:800px){
 .builder-page{padding-bottom:calc(100px + env(safe-area-inset-bottom))}
 .builder-page .builder-layout>.catalog-column{display:none}
 .builder-page .mobile-builder-nav{position:fixed;inset:auto 0 0;z-index:20;margin:0;padding:0 0 env(safe-area-inset-bottom);border:0;background:var(--surface);box-shadow:0 -2px 12px #0002}
 .builder-page .mobile-builder-nav>button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;width:100%;min-height:64px;padding:8px 12px;border:0;border-radius:0;background:transparent;color:var(--text);font-size:13px}
 .builder-page .mobile-builder-nav small{font-size:11px;color:var(--accent-text,var(--text-muted))}
}
@media print{.builder-nikke-sheet,.builder-page .mobile-builder-nav{display:none!important}}
`);
fs.appendFileSync('AGENTS.md','\n- 모바일 덱빌더(800px 이하)는 스쿼드를 기본 화면으로 표시한다. 하단 고정 버튼에서 화면 높이 70%의 니케 목록을 열고 선택하면 닫는다. 선택은 유지하며 사용자가 누른 빈칸에 배치한다. 검색·필터 상태는 목록을 닫아도 유지한다.\n');
