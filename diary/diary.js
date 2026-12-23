(()=>{
'use strict';
const KEY='bookavy-planner-v2';
const $=s=>document.querySelector(s);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const parse=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const fmt=k=>new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(parse(k));
let state={};try{state=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
state.diary=state.diary&&typeof state.diary==='object'?state.diary:{};
state.diaryTitles=state.diaryTitles||{};
state.diaryThoughts=state.diaryThoughts||{};
state.diaryTomorrow=state.diaryTomorrow||{};
state.diaryMood=state.diaryMood||{};
state.diaryChecks=state.diaryChecks||{};
let selected=state.selectedDate||today(),timer;
const body=$('.v31_48'),title=$('.v31_38'),thought=$('.v31_53'),tomorrow=$('.v31_115'),mood=$('.v31_121');
const safe=(v)=>String(v||'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
/* Empty the exported sample blocks while preserving the notebook paper and editable writing surface. */
const cleanStyle=document.createElement('style');
cleanStyle.id='bookavy-empty-diary-spread';
cleanStyle.textContent=[
 '.v31_49,.v31_54{display:none!important}',
 '.v31_56,.v31_58,.v31_59,.v31_85,.v31_86,.v31_87,.v31_88,.v31_89,.v31_90,.v31_91,.v31_92,.v31_93,.v31_94,.v31_95{display:none!important}',
 '.v31_96,.v31_111,.v31_116{display:none!important}',
 '.v31_38:empty{display:none!important}',
 '.v31_48:empty:before,.v31_48:empty:after{content:none!important;display:none!important}'
].join('');
(document.head||document.documentElement).append(cleanStyle);

/* Constructor cleanup: remove the Text block option and use friendly emoji for square checkboxes. */
const constructorCleanup=document.createElement('style');
constructorCleanup.id='bookavy-constructor-emoji-cleanup';
constructorCleanup.textContent=[
 '.v31_156{display:none!important}',
 'input[type="checkbox"]{appearance:none!important;-webkit-appearance:none!important;display:inline-grid!important;place-items:center!important;width:22px!important;height:22px!important;border:0!important;background:transparent!important;cursor:pointer!important}',
 'input[type="checkbox"]::before{content:"😊";font-size:18px;line-height:1}',
 'input[type="checkbox"]:checked::before{content:"😄"}',
 '.v31_164 svg,.v31_172 svg{display:none!important}',
 '.v31_164::before{content:"📋";font-size:20px}',
 '.v31_172::before{content:"🖼️";font-size:20px}'
].join('');
(document.head||document.documentElement).append(constructorCleanup);
function removeTextBlockOption(){
 document.querySelectorAll('.v31_156').forEach(el=>{
  const row=el.closest('button,[role="button"],li')||el;
  row.style.setProperty('display','none','important');
  row.setAttribute('data-bookavy-text-block-removed','true');
 });
}
removeTextBlockOption();
const constructorObserver=new MutationObserver(removeTextBlockOption);
constructorObserver.observe(document.documentElement,{childList:true,subtree:true});
setTimeout(()=>constructorObserver.disconnect(),15000);

/* Compact the constructor after removing the Text option: eliminate its reserved blank row. */
function compactConstructor(){
 const root=findPanelByHeading('Конструктор');
 if(!root)return;
 const findCard=(label,minHeight,maxHeight)=>{
  const candidates=[...root.querySelectorAll('*')].filter(el=>{
   if(el.children.length>5)return false;
   const t=(el.textContent||'').replace(/\\s+/g,' ').trim();
   if(!t.includes(label))return false;
   const r=el.getBoundingClientRect();
   return r.width>180&&r.height>=minHeight&&r.height<=maxHeight;
  }).sort((x,y)=>x.getBoundingClientRect().height-y.getBoundingClientRect().height);
  return candidates[0]||null;
 };
 const list=findCard('Список',34,130);
 const image=findCard('Картинка',34,130);
 const records=findCard('Записи',120,280);
 [list,image,records].forEach(el=>{
  if(!el||el.dataset.bookavyCompacted==='1')return;
  el.dataset.bookavyCompacted='1';
  el.style.setProperty('transform','translateY(-72px)','important');
  el.style.setProperty('position','relative','important');
  el.style.setProperty('z-index','1','important');
 });
}
const compactObserver=new MutationObserver(compactConstructor);
compactObserver.observe(document.documentElement,{childList:true,subtree:true});
let compactTries=0;
const compactTimer=setInterval(()=>{compactConstructor();if(++compactTries>30)clearInterval(compactTimer)},250);
setTimeout(()=>compactObserver.disconnect(),12000);

/* Remove the empty ruled text block from the diary spread completely.
   The diary canvas stays available for user-added list and image blocks. */
const emptyTextBlockStyle=document.createElement('style');
emptyTextBlockStyle.id='bookavy-remove-empty-text-area-v2';
emptyTextBlockStyle.textContent=[
 '.v31_48,.v31_48[contenteditable="true"]{display:none!important;visibility:hidden!important}',
 '.v31_48 *{display:none!important}',
 '[data-bookavy-empty-writing-area="true"]{display:none!important}'
].join('');
(document.head||document.documentElement).append(emptyTextBlockStyle);
if(body){
 body.style.setProperty('display','none','important');
 body.contentEditable='false';
 body.setAttribute('aria-hidden','true');
 body.setAttribute('data-bookavy-empty-writing-area','true');
}

/* The exported page uses custom square SVG/div controls, not native checkbox inputs.
   Turn those controls into emoji while preserving their original click targets. */
function findPanelByHeading(label){
 const all=[...document.querySelectorAll('h1,h2,h3,h4,div,section,aside')];
 const heading=all.find(el=>el.children.length<3&&(el.textContent||'').trim()===label);
 if(!heading)return null;
 let node=heading;
 while(node&&node!==document.body){
  const r=node.getBoundingClientRect();
  if(r.width>240&&r.height>260)return node;
  node=node.parentElement;
 }
 return heading.parentElement;
}
function emojiSquareControls(){
 const roots=[findPanelByHeading('Конструктор'),findPanelByHeading('Записи')].filter(Boolean);
 roots.forEach(root=>{
  root.querySelectorAll('svg,div,span,i,label,button').forEach(el=>{
   if(el.dataset.bookavyEmojiSquare==='1')return;
   const r=el.getBoundingClientRect();
   if(r.width<8||r.width>25||r.height<8||r.height>25||Math.abs(r.width-r.height)>4)return;
   if(el.children.length&&el.tagName!=='SVG')return;
   const style=getComputedStyle(el);
   const pseudo=getComputedStyle(el,'::before');
   const hasSquare=pseudo.content!=='none'&&pseudo.content!=='normal' ||
    (style.borderStyle!=='none'&&parseFloat(style.borderWidth)>0) ||
    (el.tagName==='SVG');
   if(!hasSquare)return;
   let target=el;
   if(el.tagName==='SVG'){
    target=el.parentElement;
    if(!target||target.dataset.bookavyEmojiSquare==='1')return;
    el.style.setProperty('display','none','important');
   }
   if(target.children.length&&target.tagName!=='BUTTON'&&target.tagName!=='LABEL')return;
   target.dataset.bookavyEmojiSquare='1';
   target.style.setProperty('display','inline-flex','important');
   target.style.setProperty('align-items','center','important');
   target.style.setProperty('justify-content','center','important');
   target.style.setProperty('border','0','important');
   target.style.setProperty('background','transparent','important');
   target.style.setProperty('font-size','17px','important');
   target.style.setProperty('line-height','1','important');
   target.style.setProperty('min-width','20px','important');
   target.style.setProperty('min-height','20px','important');
   const marker=document.createElement('span');
   marker.className='bookavy-emoji-checkbox';
   marker.textContent=(target.getAttribute('aria-checked')==='true'||/checked|active|selected/i.test(target.className+' '+target.getAttribute('data-state')))?'😄':'😊';
   marker.style.cssText='display:inline-block;font-size:17px;line-height:1;pointer-events:none';
   target.append(marker);
  });
 });
}
emojiSquareControls();
const emojiObserver=new MutationObserver(()=>emojiSquareControls());
emojiObserver.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','aria-checked','data-state']});
setTimeout(()=>emojiObserver.disconnect(),30000);


function persist(){state.selectedDate=selected;localStorage.setItem(KEY,JSON.stringify(state));}
function saveFields(){if(!body)return;state.diary[selected]=body.innerText.trim();state.diaryTitles[selected]=title?.innerText.trim()||'';state.diaryThoughts[selected]=thought?.innerText.trim()||'';state.diaryTomorrow[selected]=tomorrow?.innerText.trim()||'';state.diaryMood[selected]=mood?.innerText.trim()||'';persist();}
function refresh(){
 const date=$('.v31_36');if(date)date.textContent=fmt(selected);
 const value=state.diary[selected]||'';
 if(body){body.textContent=value;body.contentEditable='true';body.setAttribute('role','textbox');body.setAttribute('aria-label','Текст записи');}
 if(title){title.textContent=state.diaryTitles[selected]||'';title.contentEditable='true';title.setAttribute('aria-label','Название записи');}
 if(thought){thought.textContent=state.diaryThoughts[selected]||'';thought.contentEditable='true';}
 if(tomorrow){tomorrow.textContent=state.diaryTomorrow[selected]||'';tomorrow.contentEditable='true';}
 if(mood){mood.textContent=state.diaryMood[selected]||'';mood.contentEditable='true';}
 const dates=Object.keys(state.diary).filter(k=>String(state.diary[k]||'').trim()).sort();
 const n=Math.max(1,dates.indexOf(selected)+1);
 const count=$('.v31_246');if(count)count.textContent='Запись '+n+' из '+Math.max(1,dates.length);
 const p1=$('.v31_55');if(p1)p1.textContent=String(n*2-1).padStart(2,'0');
 const p2=$('.v31_122');if(p2)p2.textContent=String(n*2).padStart(2,'0');
 document.querySelectorAll('.v31_100,.v31_105').forEach((el,i)=>{const done=!!(state.diaryChecks[selected]||[])[i];el.classList.toggle('diary-checked',done);el.setAttribute('aria-label',done?'Выполнено':'Не выполнено')});
}
function changeDay(delta){saveFields();const d=parse(selected);d.setDate(d.getDate()+delta);selected=key(d);refresh();persist();}
function route(label){const map={'Квесты':'home','Дневник':'Дневник','Цели':'Банк дел','Развитие':'Достижения','Магазин':'Призы','Гардероб':'Гардероб'};parent.postMessage({type:'bookavy-route',route:map[label]||'home'},location.origin);}
document.addEventListener('input',e=>{if(e.target.matches('.v31_38,.v31_48,.v31_53,.v31_115,.v31_121')){clearTimeout(timer);timer=setTimeout(saveFields,250)}});
document.addEventListener('click',e=>{
 const nav=e.target.closest('.v29_11>div');if(nav){const label=nav.querySelector('span')?.textContent?.trim();if(label){e.preventDefault();route(label)}return}
 const create=e.target.closest('.v31_18');if(create){saveFields();const t=today();if((state.diary[t]||'').trim()&&!confirm('На сегодня уже есть запись. Начать её заново?'))return;selected=t;state.diary[selected]='';state.diaryTitles[selected]='';state.diaryThoughts[selected]='';state.diaryTomorrow[selected]='';refresh();persist();body?.focus();return}
 if(e.target.closest('.v31_240')){changeDay(-1);return}
 if(e.target.closest('.v31_243')){changeDay(1);return}
 const task=e.target.closest('.v31_100,.v31_105');if(task){const i=task.classList.contains('v31_100')?0:1;state.diaryChecks[selected]=state.diaryChecks[selected]||[];state.diaryChecks[selected][i]=!state.diaryChecks[selected][i];refresh();persist();return}
 const addText=e.target.closest('.v31_156,.v31_164,.v31_172');if(addText){const label=addText.querySelector('span')?.textContent?.trim()||'Текст';const value=prompt(label==='Список'?'Добавить пункт списка':label==='Картинка'?'Подпись к картинке':'Добавить текст на страницу',label==='Список'?'Новое дело':'');if(value?.trim()&&body){body.focus();document.execCommand('insertText',false,(label==='Список'?'\n☐ ':'\n')+value.trim());saveFields()}return}
 const entry=e.target.closest('.v31_217,.v31_224,.v31_229,.v31_234');if(entry){const map={v31_217:'2026-12-16',v31_224:'2026-12-15',v31_229:'2026-12-14',v31_234:'2026-12-12'};const cls=[...entry.classList].find(x=>map[x]);if(cls){saveFields();selected=map[cls];refresh();persist()}return}
});
window.addEventListener('storage',e=>{if(e.key===KEY){try{state=JSON.parse(e.newValue||'{}');state.diary=state.diary||{};state.diaryTitles=state.diaryTitles||{};refresh()}catch{}}});
refresh();
})();