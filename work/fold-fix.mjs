import fs from 'node:fs';const p='src/my-nikke.ts';let s=fs.readFileSync(p,'utf8');s=s.replace(" const mobileDetails=window.matchMedia('(max-width:800px)');",` const profilePage=root.querySelector<HTMLElement>('.my-page')!;
 // One content-width decision drives both the layout and detail-sheet behavior.
 const hasInlineDetail=()=>profilePage.clientWidth>=640;`);
s=s.replace(" const onDetailBreakpoint=()=>{if(!mobileDetails.matches&&detailSheet.open)detailSheet.close();};mobileDetails.addEventListener('change',onDetailBreakpoint);",` const onDetailBreakpoint=()=>{
  const inline=hasInlineDetail();profilePage.classList.toggle('has-inline-detail',inline);
  if(inline&&detailSheet.open){detailSheet.close();restoreDetail();}
 };
 const detailLayoutResize=new ResizeObserver(onDetailBreakpoint);detailLayoutResize.observe(profilePage);onDetailBreakpoint();`);
s=s.replace("mobileDetails.removeEventListener('change',onDetailBreakpoint);",'detailLayoutResize.disconnect();');
s=s.replace('if(mobileDetails.matches)openDetailSheet(b);','if(!hasInlineDetail())openDetailSheet(b);');
fs.writeFileSync(p,s);
fs.appendFileSync('src/my-nikke.css',`\n/* Fold/tablet detail layout follows the available content width, including gutters. */
.my-page .my-layout{grid-template-columns:minmax(0,1fr);gap:16px}
.my-page .my-layout>.my-detail{display:none}
.my-page.has-inline-detail .my-layout{grid-template-columns:minmax(0,1.9fr) minmax(330px,1fr)}
.my-page.has-inline-detail .my-layout>.my-detail{display:block;position:sticky;top:20px;max-height:calc(100dvh - 40px);min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.my-page .my-detail{max-width:100%;box-sizing:border-box}
.my-page .detail-tab-panel{min-width:0;overflow-wrap:anywhere}
.my-page .detail-tabs{min-width:0;flex-wrap:wrap}
.my-page .detail-tabs button{white-space:normal;overflow-wrap:anywhere}
.my-page .detail-basic-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
.my-page .detail-coop-main{flex-wrap:wrap}
.my-page .detail-nikke-badges{flex-wrap:wrap}
`);
fs.appendFileSync('AGENTS.md','\n- 내 니케의 좌우 상세 배치는 실제 .my-page 콘텐츠 폭 640px 이상에서 사용한다. 그보다 좁으면 상세 하단 창을 사용하며 CSS 배치와 클릭 동작의 기준을 일치시킨다. 옆에 고정되는 상세 패널은 뷰포트 높이 안에서 별도로 세로 스크롤할 수 있어야 한다.\n');
