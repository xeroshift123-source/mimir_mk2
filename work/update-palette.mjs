import fs from 'node:fs';
const theme=fs.readFileSync('src/theme.css','utf8');
const names=[...new Set([...theme.matchAll(/--ui-(?:color|background|border|bordercolor|bordertop|borderbottom|bordertopcolor|borderbottomcolor)-[0-9a-f]{6,8}/g)].map(m=>m[0]))];
let rules=[];
for(const name of names){
 const [,kind,hex]=name.match(/^--ui-(.+)-([0-9a-f]{6,8})$/); const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));const max=Math.max(...rgb),min=Math.min(...rgb),avg=rgb.reduce((a,b)=>a+b)/3;
 // Retain colored status tokens and text intended for orange actions.
 if(max-min>90||kind==='color'&&max<65)continue;
 let value;
 if(kind==='color')value=avg>190?'var(--text)':avg>140?'var(--text-secondary)':'var(--text-muted)';
 else if(kind==='background'){
  if(max>100)continue; // Preserve translucent overlays and game colors.
  value=avg<24?'var(--canvas)':avg<38?'var(--surface)':avg<55?'var(--surface-raised)':'var(--surface-hover)';
 }else value='var(--divider)';
 rules.push(` ${name}:${value};`);
}
fs.writeFileSync('src/palette.css',`/* Shared application colors. Game equipment, elements, tiers and image exports keep their own palettes. */
:root:root{
 --canvas:#141516;--surface:#1e2022;--surface-raised:#282b2e;--surface-hover:#32363a;
 --text:#f2f3f4;--text-secondary:#b8bdc3;--text-muted:#929aa3;--divider:#363b40;
 --accent:#ff922e;--accent-text:#ffab60;--accent-soft:#ff922e19;--on-accent:#281506;
 --lime:var(--accent);--muted:var(--text-muted);--line:var(--divider);
${rules.join('\n')}
}
:root:root[data-theme="light"]{
 --canvas:#f7f8fa;--surface:#eceef1;--surface-raised:#e3e6ea;--surface-hover:#d9dee4;
 --text:#24282d;--text-secondary:#505963;--text-muted:#626d79;--divider:#d3d8df;
 --accent-text:#a84b00;--accent-soft:#ff922e1c;
}
:root body{background:var(--canvas);color:var(--text)}
:root .header nav :is(.active,.nav-current){color:var(--accent-text);border-bottom-color:var(--accent)}
:root .hero h1 em{color:var(--accent-text)}
:root .hero p{color:var(--text-secondary)}
:root .hero-actions .primary,:root .primary{background:var(--accent);color:var(--on-accent)}
:root .primary:hover{background:#ffac5f}
:root .hero-actions .text-button{background:var(--surface-raised);color:var(--text);border-radius:8px}
:root .hero-actions .text-button:hover{background:var(--surface-hover)}
:root .theme-toggle{background:var(--surface);color:var(--text-secondary);border:0}
:root .theme-toggle:hover{background:var(--surface-raised)}
:root .sync-strip,:root .tool-card,:root .tool-card:first-child{background:var(--surface);border:0;box-shadow:none}
:root .tool-card:hover,:root .tool-card:first-child:hover{background:var(--surface-raised)}
:root .tool-card h3,:root .sync-strip h2{color:var(--text)}
:root .tool-card p,:root .sync-strip p{color:var(--text-secondary)}
:root .tool-icon,:root .sync-strip .strip-icon{color:var(--accent-text)}
:root .sync-strip .strip-icon,:root .sync-strip>button{background:var(--accent-soft);color:var(--accent-text);border:0}
:root .raid-carousel,:root .raid-slide{background:var(--surface);color:var(--text)}
:root .raid-filters,:root .raid-slide .raid-elements{background:var(--surface-raised)}
:root .raid-filter,:root .raid-filter-label,:root .raid-slide .raid-period{color:var(--text-secondary)}
:root .raid-filter:has(input:checked){background:var(--surface-hover);color:var(--text)}
:root .raid-carousel select{background:var(--canvas);color:var(--text)}
:root .library-deck,:root .tier-row,:root .tier-empty{background:var(--surface)}
:root .library-controls :is(input,select){background:var(--surface-raised);color:var(--text)}
:root .tier-add-row{background:var(--accent-soft);color:var(--accent-text)}
:root .tier-title-input{color:var(--text)}
:root :is(.library-conditions>button,#selected-nikkes button){color:var(--accent-text)}
:root :is(input,textarea)::placeholder{color:var(--text-muted);opacity:1}
:root :is(button,a,input,select,textarea,summary):focus-visible{outline:2px solid var(--accent-text);outline-offset:3px}
:root ::selection{background:var(--accent);color:var(--on-accent)}
`);
const main=fs.readFileSync('src/main.ts','utf8');fs.writeFileSync('src/main.ts',main.replace("import './account.css';","import './account.css';\nimport './palette.css';"));
