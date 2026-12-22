(() => {
'use strict';
const KEY='bookavy-planner-v2';
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const dayKey=d=>{const x=new Date(d);return [x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-')};
const today=new Date(); today.setHours(0,0,0,0);
const seedTasks=[
{id:'a1',title:'Выпить воды',xp:10,done:false},
{id:'a2',title:'Вечерний отдых',xp:10,done:false},
{id:'a3',title:'Почитать 10 минут',xp:15,done:false},
{id:'a4',title:'Занятие в академии',xp:30,done:true},
{id:'a5',title:'Нарисовать скетч',xp:20,done:true}
];
const defaults={xp:560,coins:2840,level:12,selectedDate:dayKey(today),days:{},diary:{},ideas:[],goals:[],notes:{},diaryCover:'#64418d',inventory:[],equipped:'',purchases:[]};
let state;
try{state={...defaults,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch(e){state={...defaults};}
if(!state.days[state.selectedDate]) state.days[state.selectedDate]=seedTasks.map(t=>({...t}));
let tasks=()=>state.days[state.selectedDate];
function save(){localStorage.setItem(KEY,JSON.stringify(state));}
function dateObj(key){const [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d);}
function shiftDate(n){const d=dateObj(state.selectedDate);d.setDate(d.getDate()+n);state.selectedDate=dayKey(d);if(!state.days[state.selectedDate])state.days[state.selectedDate]=[];renderTasks();showDate();if(typeof renderPaperNotes==='function')renderPaperNotes();save();}
function fmtDate(key,opts={weekday:'short',day:'numeric',month:'long'}){return new Intl.DateTimeFormat('ru-RU',opts).format(dateObj(key)).replace('.','');}
function toast(msg){const el=document.createElement('div');el.className='bk-toast';el.textContent=msg;document.body.append(el);setTimeout(()=>el.remove(),2300);}
// app.css is loaded once from index.html with a cache-busting version.
const board=$('.v1_644'),addButton=$('.v1_671');
if(!board||!addButton)return;
function applyDiaryCover(color){state.diaryCover=color;board.style.setProperty('--diary-cover',color);['.v1_645','.v1_647','.v1_654'].forEach(sel=>{const layer=$(sel,board);if(layer){layer.style.backgroundColor=color;layer.style.backgroundImage='none';}});save();}
// Remove only the exported sample task rows; preserve the original illustrated board.
['.v1_688','.v1_694','.v1_700','.v1_709','.v1_715','.v1_685','.v1_686','.v1_706','.v1_707'].forEach(s=> $$(s).forEach(e=>e.hidden=true));
const diaryTab=$('.v1_654',board);
if(diaryTab){
 const pencil=$('.v1_658',diaryTab);
 const palette=document.createElement('div');palette.className='bk-diary-palette';palette.hidden=true;
 const shades=[['Сиреневый','#64418d'],['Розовый','#c879a4'],['Голубой','#6f9fc0'],['Мятный','#78a991'],['Персиковый','#c98e75'],['Тёмно-лиловый','#49345f']];
 shades.forEach(([label,color])=>{const sw=document.createElement('button');sw.type='button';sw.className='bk-diary-swatch';sw.style.backgroundColor=color;sw.title=label;sw.setAttribute('aria-label',label);sw.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();applyDiaryCover(color);palette.querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b===sw));palette.hidden=true;});palette.append(sw);});
 palette.addEventListener('click',e=>e.stopPropagation());document.body.append(palette);
 if(pencil){
  pencil.setAttribute('role','button');pencil.tabIndex=0;pencil.title='Изменить цвет обложки дневника';pencil.setAttribute('aria-label','Изменить цвет обложки дневника');
  const togglePalette=e=>{e.preventDefault();e.stopPropagation();if(palette.hidden){const r=pencil.getBoundingClientRect();palette.style.left=Math.max(8,Math.min(window.innerWidth-150,r.left-18))+'px';palette.style.top=Math.min(window.innerHeight-110,r.bottom+8)+'px';palette.hidden=false;}else palette.hidden=true;};
  pencil.addEventListener('click',togglePalette);pencil.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();togglePalette(e);}});
 }
 document.addEventListener('click',e=>{if(!e.target.closest('.v1_658')&&!e.target.closest('.bk-diary-palette'))palette.hidden=true;});
 diaryTab.addEventListener('click',e=>{if(e.target.closest('.v1_658')||e.target.closest('.bk-diary-palette'))return;e.preventDefault();e.stopPropagation();if(window.bookavyGo)window.bookavyGo('Дневник');});
 applyDiaryCover(state.diaryCover||'#64418d');
}
const layer=document.createElement('div');layer.className='bk-task-layer';board.append(layer);
const openHead=document.createElement('div');openHead.className='bk-list-title';openHead.textContent='Открытые квесты';
const openList=document.createElement('div');openList.className='bk-task-list';
const doneHead=document.createElement('div');doneHead.className='bk-list-title';
const doneList=document.createElement('div');doneList.className='bk-task-list bk-done-list';
layer.append(openHead,openList,doneHead,doneList);

/* Home-screen reward picker: expand the reward card in place. */
const rewardCard=$('.v1_631');
if(rewardCard){
 const rewardPanel=document.createElement('div');rewardPanel.className='bk-home-reward-panel';rewardPanel.hidden=true;document.body.append(rewardPanel);
 const readPlanner=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch{return {}}};
 const money=n=>Number(n||0).toLocaleString('ru-RU');
 function refreshRewardCard(){
  const data=readPlanner(),list=Array.isArray(data.rewards)?data.rewards:[],chosen=list.find(x=>x.id===data.selectedRewardId);
  const title=$('.v1_635'),label=$('.v1_634'),sub=$('.v1_636'),amount=$('.v1_637'),pct=$('.v1_638'),fill=$('.v1_640'),left=$('.v1_641'),art=$('.v1_632');
  const coins=Number(data.coins??state.coins??0);
  if(!chosen){if(label)label.textContent='Моя награда';if(title)title.textContent='Выбери свой приз';if(sub)sub.textContent=list.length?'Нажми, чтобы выбрать награду.':'Создай награду в разделе «Призы».';if(amount)amount.textContent=money(coins)+' монет';if(pct)pct.textContent='—';if(fill)fill.style.width='0%';if(left)left.textContent='Награда ещё не выбрана';if(art)art.textContent='🎁';}
  else{const price=Math.max(1,Number(chosen.price)||1),progress=Math.min(100,Math.round(coins/price*100)),remaining=Math.max(0,price-coins);if(label)label.textContent='МОЯ ЦЕЛЬ';if(title)title.textContent=chosen.name;if(sub)sub.textContent=coins>=price?'Можно приобрести прямо сейчас ✨':'Ещё '+money(remaining)+' монет до покупки';if(amount)amount.textContent=money(coins)+' / '+money(price)+' монет';if(pct)pct.textContent=progress+'%';if(fill)fill.style.width=progress+'%';if(left)left.textContent=coins>=price?'Можно приобрести прямо сейчас':'Не хватает '+money(remaining)+' монет';if(art)art.textContent=chosen.icon||'🎁';}
 }
 function showRewardPicker(){
  const data=readPlanner(),list=Array.isArray(data.rewards)?data.rewards:[],selected=data.selectedRewardId;
  rewardPanel.innerHTML='<div class="bk-home-reward-head"><b>Выбери награду</b><button type="button" aria-label="Закрыть">×</button></div>';
  const close=rewardPanel.querySelector('button');close.addEventListener('click',e=>{e.stopPropagation();rewardPanel.hidden=true;});
  if(!list.length){const empty=document.createElement('p');empty.className='bk-home-reward-empty';empty.textContent='Пока нет наград. Создай свою первую награду!';rewardPanel.append(empty);const add=document.createElement('button');add.type='button';add.className='bk-home-reward-create';add.textContent='＋ Создать награду';add.addEventListener('click',e=>{e.stopPropagation();rewardPanel.hidden=true;if(window.bookavyGo)window.bookavyGo('Призы');});rewardPanel.append(add);}
  else list.forEach(item=>{const b=document.createElement('button');b.type='button';b.className='bk-home-reward-option'+(item.id===selected?' selected':'');const icon=document.createElement('span');icon.className='bk-home-reward-icon';icon.textContent=item.icon||'🎁';const info=document.createElement('span');info.className='bk-home-reward-info';const name=document.createElement('b');name.textContent=item.name||'Моя награда';const price=document.createElement('small');price.textContent='✦ '+money(item.price)+' монет';info.append(name,price);const mark=document.createElement('i');mark.textContent=item.id===selected?'✓':'›';b.append(icon,info,mark);b.addEventListener('click',e=>{e.stopPropagation();const fresh=readPlanner();fresh.selectedRewardId=item.id;localStorage.setItem(KEY,JSON.stringify({...fresh}));state.selectedRewardId=item.id;window.dispatchEvent(new CustomEvent('bookavy-reward-selected',{detail:{id:item.id}}));refreshRewardCard();rewardPanel.hidden=true;});rewardPanel.append(b);});
  const r=rewardCard.getBoundingClientRect();rewardPanel.style.left=Math.max(12,Math.min(window.innerWidth-340,r.left+r.width/2-160))+'px';rewardPanel.style.top=Math.min(window.innerHeight-80,r.bottom+10)+'px';rewardPanel.hidden=false;
 }
 rewardCard.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(rewardPanel.hidden)showRewardPicker();else rewardPanel.hidden=true;});
 rewardPanel.addEventListener('click',e=>e.stopPropagation());
 document.addEventListener('click',e=>{if(!e.target.closest('.v1_631')&&!e.target.closest('.bk-home-reward-panel'))rewardPanel.hidden=true;});
 window.addEventListener('resize',()=>{rewardPanel.hidden=true;});
 refreshRewardCard();
}

const xpEl=$('.v1_609'),levelEl=$('.v1_608'),coinEl=$('.v1_616'),dateEl=$('.v1_628');
const progressText=$('.v1_676'),progressPercent=$('.v1_677'),openCount=$('.v1_687'),doneCount=$('.v1_708'),taskCountLabel=$('.v1_670'),progressPanel=$('.v1_674');
let progressSegments=null;
if(progressPanel){
 // Replace the exported static sample bars with live segments driven by the selected day.
 ['.v1_675','.v1_678','.v1_679','.v1_680','.v1_681','.v1_682','.v1_683','.v1_684'].forEach(s=>$(s,progressPanel)?.remove());
 progressSegments=document.createElement('div');progressSegments.className='bk-progress-segments';progressSegments.setAttribute('aria-label','Прогресс выполнения квестов');
 for(let i=0;i<5;i++){const track=document.createElement('div');track.className='bk-progress-segment';const fill=document.createElement('div');fill.className='bk-progress-segment-fill';track.append(fill);progressSegments.append(track);}
 progressPanel.append(progressSegments);
}
function taskWord(n){const n10=n%10,n100=n%100;return n100>=11&&n100<=14?'заданий':n10===1?'задание':n10>=2&&n10<=4?'задания':'заданий';}
function stats(){
 const xpInto=state.xp%1000,level=state.level+Math.floor(state.xp/1000);
 if(xpEl)xpEl.textContent=xpInto+' / 1000 XP';if(levelEl)levelEl.textContent='Уровень '+level;if(coinEl)coinEl.textContent=state.coins.toLocaleString('ru-RU');
 const done=tasks().filter(t=>t.done).length,total=tasks().length,pct=total?Math.round(done/total*100):0;
 if(progressText)progressText.textContent='Пройдено '+done+' из '+total+' квестов';
 if(progressPercent)progressPercent.textContent=pct+'%';
 if(taskCountLabel)taskCountLabel.textContent=total+' '+taskWord(total)+' на сегодня';
 if(progressSegments)Array.from(progressSegments.children).forEach((segment,index)=>{const amount=Math.max(0,Math.min(100,pct*5-index*100));segment.firstElementChild.style.width=amount+'%';});
 if(openCount)openCount.textContent=total-done;if(doneCount)doneCount.textContent=done;
}
function makeTask(t){
 const row=document.createElement('div');row.className='bk-task'+(t.done?' is-done':'');
 const check=document.createElement('button');check.className='bk-check';check.textContent=t.done?'★':'☆';check.title=t.done?'Вернуть квест':'Завершить квест';check.onclick=()=>toggle(t.id);
 const name=document.createElement('span');name.className='bk-task-name';name.textContent=t.title;
 const reward=document.createElement('span');reward.className='bk-reward';reward.textContent='+'+t.xp+' XP';
 row.append(check,name,reward);
 const tools=document.createElement('div');tools.className='bk-task-tools';
 if(!t.done){const edit=document.createElement('button');edit.textContent='✎';edit.title='Изменить';edit.onclick=()=>editTask(t.id);const del=document.createElement('button');del.textContent='×';del.title='Удалить';del.onclick=()=>removeTask(t.id);tools.append(edit,del);}
 row.append(tools);return row;
}
function renderTasks(){
 openList.replaceChildren();doneList.replaceChildren();
 const a=tasks().filter(t=>!t.done),b=tasks().filter(t=>t.done);
 a.forEach(t=>openList.append(makeTask(t)));b.forEach(t=>doneList.append(makeTask(t)));
 doneHead.style.top=(27+a.length*49)+'px';doneList.style.top=(54+a.length*49)+'px';
 const contentHeight=72+a.length*49+b.length*47;layer.style.height=Math.max(311,contentHeight)+'px';board.style.height='533px';
 stats();save();
}
function toggle(id){const t=tasks().find(x=>x.id===id);if(!t)return;t.done=!t.done;
 const delta=t.done?1:-1;state.xp=Math.max(0,state.xp+delta*t.xp);state.coins=Math.max(0,state.coins+delta*Math.max(5,Math.round(t.xp/2)));
 renderTasks();toast(t.done?'Квест выполнен! +'+t.xp+' XP ✨':'Квест снова открыт');}
function addTask(){const title=prompt('Название квеста:');if(!title?.trim())return;const xp=Number(prompt('Награда в XP','10'));tasks().push({id:'t'+Date.now(),title:title.trim().slice(0,100),xp:Number.isFinite(xp)&&xp>0?Math.min(500,Math.round(xp)):10,done:false});renderTasks();toast('Квест добавлен');}
function editTask(id){const t=tasks().find(x=>x.id===id);if(!t)return;const title=prompt('Название квеста',t.title);if(title?.trim()){t.title=title.trim().slice(0,100);renderTasks();}}
function removeTask(id){if(!confirm('Удалить этот квест?'))return;state.days[state.selectedDate]=tasks().filter(t=>t.id!==id);renderTasks();}
addButton.setAttribute('role','button');addButton.tabIndex=0;addButton.onclick=addTask;addButton.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();addTask();}};
const dateNav=$('.v1_625');if(dateNav){const prev=$('.v1_626',dateNav),next=$('.v1_629',dateNav);if(prev)prev.onclick=()=>shiftDate(-1);if(next)next.onclick=()=>shiftDate(1);}
function showDate(){if(dateEl)dateEl.textContent=fmtDate(state.selectedDate);}
function modal(title,body,wide=false){
 closeModal();const shade=document.createElement('div');shade.className='bk-modal-shade';shade.innerHTML='<section class="bk-modal'+(wide?' bk-modal-wide':'')+'" role="dialog" aria-modal="true"><header><h2></h2><button class="bk-close" aria-label="Закрыть">×</button></header><div class="bk-modal-content"></div></section>';
 $('h2',shade).textContent=title;$('.bk-modal-content',shade).append(body);document.body.append(shade);
 $('.bk-close',shade).onclick=closeModal;shade.addEventListener('click',e=>{if(e.target===shade)closeModal();});document.addEventListener('keydown',escClose,{once:true});return shade;
}
function escClose(e){if(e.key==='Escape')closeModal();}
function closeModal(){$('.bk-modal-shade')?.remove();}
function button(label,fn,cls='bk-button'){const b=document.createElement('button');b.className=cls;b.textContent=label;b.onclick=fn;return b;}
function field(placeholder,value=''){const i=document.createElement('input');i.className='bk-input';i.placeholder=placeholder;i.value=value;return i;}
function area(placeholder,value=''){const a=document.createElement('textarea');a.className='bk-input bk-area';a.placeholder=placeholder;a.value=value;return a;}
function empty(msg){const p=document.createElement('p');p.className='bk-empty';p.textContent=msg;return p;}
function diary(){
 const box=document.createElement('div');const key=state.selectedDate;const nav=document.createElement('div');nav.className='bk-inline-nav';nav.append(button('‹',()=>{shiftDate(-1);closeModal();diary();},'bk-round'),Object.assign(document.createElement('strong'),{textContent:fmtDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}),button('›',()=>{shiftDate(1);closeModal();diary();},'bk-round'));
 const entry=area('Что сегодня хочется сохранить в памяти?',state.diary[key]||'');entry.rows=8;const hint=document.createElement('small');hint.textContent='Записи сохраняются отдельно для каждой даты.';
 const saveBtn=button('Сохранить страницу',()=>{state.diary[key]=entry.value;save();toast('Страница сохранена');});
 const week=document.createElement('div');week.className='bk-week';const d=dateObj(key);const monday=new Date(d);monday.setDate(d.getDate()-(d.getDay()+6)%7);
 for(let i=0;i<7;i++){const day=new Date(monday);day.setDate(monday.getDate()+i);const k=dayKey(day);const b=button(new Intl.DateTimeFormat('ru-RU',{weekday:'short'}).format(day)+' '+day.getDate(),()=>{state.selectedDate=k;if(!state.days[k])state.days[k]=[];save();renderTasks();closeModal();diary();},'bk-day'+(k===key?' active':''));week.append(b);}
 box.append(nav,week,entry,hint,saveBtn);modal('Дневник',box,true);
}
function ideas(){
 const box=document.createElement('div'),form=document.createElement('div');form.className='bk-form-row';const input=field('Новая идея…');form.append(input,button('Добавить',()=>{if(input.value.trim()){state.ideas.unshift({id:Date.now(),text:input.value.trim()});save();closeModal();ideas();}}));
 const list=document.createElement('div');list.className='bk-card-list';state.ideas.forEach((idea,i)=>{const card=document.createElement('article');card.className='bk-mini-card';const p=document.createElement('p');p.textContent=idea.text;card.append(p,button('Удалить',()=>{state.ideas.splice(i,1);save();closeModal();ideas();},'bk-text-button'));list.append(card);});
 box.append(form,list);if(!state.ideas.length)list.append(empty('Здесь будут храниться идеи, которые не хочется потерять.'));modal('Идеи',box,true);
}
function goals(){
 const box=document.createElement('div'),form=document.createElement('div');form.className='bk-form-row';const input=field('Например: закончить иллюстрацию');form.append(input,button('Добавить цель',()=>{if(input.value.trim()){state.goals.push({id:Date.now(),text:input.value.trim(),done:false});save();closeModal();goals();}}));
 const list=document.createElement('div');list.className='bk-card-list';state.goals.forEach((g,i)=>{const card=document.createElement('article');card.className='bk-mini-card';const label=document.createElement('label');label.className='bk-goal';const check=document.createElement('input');check.type='checkbox';check.checked=g.done;check.onchange=()=>{g.done=check.checked;save();};const text=document.createElement('span');text.textContent=g.text;if(g.done)text.className='bk-strike';label.append(check,text);card.append(label,button('Удалить',()=>{state.goals.splice(i,1);save();closeModal();goals();},'bk-text-button'));list.append(card);});
 box.append(form,list);if(!state.goals.length)list.append(empty('Добавь цель, к которой можно возвращаться постепенно.'));modal('Цели',box,true);
}
const catalog=[{id:'bow',name:'Бантик',price:120,desc:'Маленький аксессуар'},{id:'hood',name:'Мягкое худи',price:260,desc:'Уютная одежда'},{id:'star',name:'Звёздная заколка',price:180,desc:'Для особенного настроения'}];
function shop(){
 const box=document.createElement('div'),balance=document.createElement('p');balance.className='bk-balance';balance.textContent='Твой баланс: '+state.coins.toLocaleString('ru-RU')+' ✦';box.append(balance);
 const list=document.createElement('div');list.className='bk-shop-grid';catalog.forEach(item=>{const card=document.createElement('article');card.className='bk-shop-item';const icon=document.createElement('div');icon.className='bk-item-icon';icon.textContent=item.id==='bow'?'🎀':item.id==='hood'?'🧥':'⭐';const h=document.createElement('h3');h.textContent=item.name;const p=document.createElement('p');p.textContent=item.desc;const owned=state.inventory.includes(item.id);const b=button(owned?'Уже куплено':item.price+' ✦',()=>{if(owned)return;if(state.coins<item.price){toast('Пока не хватает монет');return;}state.coins-=item.price;state.inventory.push(item.id);save();stats();closeModal();shop();toast('Покупка добавлена в гардероб');});card.append(icon,h,p,b);list.append(card);});box.append(list);modal('Магазин',box,true);
}
function wardrobe(){
 const box=document.createElement('div');const p=document.createElement('p');p.className='bk-balance';p.textContent='Мой гардероб';box.append(p);
 const options=[{id:'',name:'Без аксессуара'}].concat(catalog.filter(x=>state.inventory.includes(x.id)));
 options.forEach(item=>{const b=button((state.equipped===item.id?'✓ ':'')+item.name,()=>{state.equipped=item.id;save();closeModal();wardrobe();toast('Образ обновлён');},'bk-wardrobe-option');box.append(b);});
 if(!state.inventory.length)box.append(empty('Пока гардероб пуст. Загляни в магазин за первым аксессуаром.'));
 modal('Гардероб',box);
}
function noteItems(){
 const value=state.notes?.[state.selectedDate];
 if(Array.isArray(value)){
  state.noteCanvasV2Dates=state.noteCanvasV2Dates||{};if(!state.noteCanvasV2Dates[state.selectedDate]){value.forEach(n=>{n.x=(Number(n.x)||0)+936;n.y=(Number(n.y)||0)+719;});state.noteCanvasV2Dates[state.selectedDate]=true;save();}
  return value;
 }
 if(typeof value==='string'&&value.trim())return [{id:'legacy-'+state.selectedDate,text:value,x:Math.max(20,($('.v1_481')?.clientWidth||1440)-320),y:540}];
 return [];
}
function saveNoteItems(items){state.notes=state.notes||{};state.notes[state.selectedDate]=items;save();}
function editNoteDesign(item){
 const box=document.createElement('div'),hint=document.createElement('p');
 hint.className='bk-design-hint';hint.textContent='Выбери бумагу и узор для этой заметки.';
 const input=area('Твоя маленькая мысль…',item.text||'');input.rows=5;
 const choices=[
  {id:'cream',name:'Кремовая',color:'#fffdf0',pattern:'lined',emoji:'📜'},
  {id:'pink',name:'Розовая',color:'#ffe5ef',pattern:'dots',emoji:'🌸'},
  {id:'lavender',name:'Лавандовая',color:'#eee6ff',pattern:'dots',emoji:'✧'},
  {id:'mint',name:'Мятная',color:'#e5f5e8',pattern:'grid',emoji:'🍃'},
  {id:'blue',name:'Голубая',color:'#e5f2ff',pattern:'grid',emoji:'☁️'},
  {id:'peach',name:'Персиковая',color:'#ffeadc',pattern:'plain',emoji:'🍑'}
 ];
 const grid=document.createElement('div');grid.className='bk-note-design-grid';
 let selected=choices.find(x=>x.id===(item.design||'cream'))||choices.find(x=>x.color===(item.color||'#fffdf0'))||choices[0];
 const preview=document.createElement('div');preview.className='bk-note-design-preview';
 const paint=choice=>{selected=choice;preview.style.setProperty('--note-paper',choice.color);preview.dataset.notePattern=choice.pattern;preview.textContent=choice.emoji+'  Пример твоей заметки';grid.querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b.dataset.design===choice.id));};
 choices.forEach(choice=>{const b=document.createElement('button');b.type='button';b.className='bk-note-design-option';b.dataset.design=choice.id;b.style.setProperty('--swatch',choice.color);b.innerHTML='<span class="bk-note-design-swatch">'+choice.emoji+'</span><span>'+choice.name+'</span>';b.addEventListener('click',()=>paint(choice));grid.append(b);});
 paint(selected);
 const saveBtn=button('Сохранить оформление',()=>{item.text=input.value;item.color=selected.color;item.design=selected.id;item.pattern=selected.pattern;delete item.editOnCreate;saveNoteItems(noteItems());closeModal();renderPaperNotes();toast('Заметка обновлена ✨');});
 const cancelBtn=button('Отмена',closeModal,'bk-text-button');
 const actions=document.createElement('div');actions.className='bk-note-design-actions';actions.append(cancelBtn,saveBtn);
 box.append(hint,input,grid,preview,actions);modal('Оформление заметки',box,true);input.focus();
}
function renderPaperNotes(){
 const holder=$('.v1_741');if(!holder)return;
 holder.innerHTML='';holder.classList.add('bk-note-holder');
 const notes=noteItems();
 // Keep saved notes inside the visible note column after layout/resolution changes.
 const cardW=260,cardH=150,gap=14,maxX=Math.max(0,holder.clientWidth-cardW),maxY=Math.max(0,holder.clientHeight-cardH);
 let changed=false;
 notes.forEach((note,index)=>{
  const x=Number(note.x),y=Number(note.y);
  if(!Number.isFinite(x)||x<0||x>maxX||!Number.isFinite(y)||y<0||y>maxY){
   note.x=0;note.y=Math.min(maxY,index*(cardH+gap));changed=true;
  }
 });
 if(changed)saveNoteItems(notes);
 const create=document.createElement('button');create.className='bk-note-create';create.type='button';create.innerHTML='<span class="bk-note-create-icon" aria-hidden="true">📒</span><span class="bk-note-create-plus" aria-hidden="true">＋</span>';create.setAttribute('aria-label','Создать новую заметку');create.title='Создать новую заметку';create.addEventListener('click',()=>{const list=noteItems();list.push({id:'note-'+Date.now(),text:'',color:'#fffdf0',x:0,y:Math.min(Math.max(0,holder.clientHeight-150),list.length*164),editOnCreate:true});saveNoteItems(list);renderPaperNotes();const editors=holder.querySelectorAll('[data-note-edit]');const editor=editors[editors.length-1];if(editor)editor.click();});
 holder.append(create);
 const base=holder.getBoundingClientRect();
 notes.forEach((item,index)=>{
  const card=document.createElement('article');card.className='bk-paper-card';card.dataset.noteId=item.id;card.dataset.noteDesign=item.design||'cream';card.dataset.notePattern=item.pattern||({cream:'lined',pink:'dots',lavender:'dots',mint:'grid',blue:'grid',peach:'plain'}[item.design||'cream']||'lined');
  card.style.left=(Number(item.x)||0)+'px';card.style.top=(Number(item.y)||0)+'px';
  const head=document.createElement('div');head.className='bk-paper-head';
  const title=document.createElement('span');title.textContent='Заметка';
  const paletteBtn=document.createElement('button');paletteBtn.type='button';paletteBtn.className='bk-note-palette-toggle';paletteBtn.textContent='🎨';paletteBtn.title='Цвет заметки';
  const pencil=document.createElement('button');pencil.type='button';pencil.className='bk-note-pencil';pencil.textContent='✎';pencil.title='Редактировать заметку';pencil.dataset.noteEdit='1';
  const remove=document.createElement('button');remove.type='button';remove.className='bk-note-remove';remove.textContent='×';remove.title='Отправить заметку в корзину';
  head.append(title,paletteBtn,pencil,remove);
  remove.addEventListener('click',e=>{e.stopPropagation();if(!confirm('Отправить заметку в корзину?'))return;state.notesTrash=state.notesTrash||[];state.notesTrash.unshift({...item,date:state.selectedDate,deletedAt:Date.now()});state.notes[state.selectedDate]=noteItems().filter(n=>n.id!==item.id);save();renderPaperNotes();});
  const palette=document.createElement('div');palette.className='bk-note-palette';palette.hidden=true;
  const colors=[['Кремовый','#fffdf0'],['Розовый','#ffe5ef'],['Лавандовый','#eee6ff'],['Мятный','#e5f5e8'],['Голубой','#e5f2ff'],['Персиковый','#ffeadc']];
  colors.forEach(([label,color])=>{const swatch=document.createElement('button');swatch.type='button';swatch.className='bk-note-swatch';swatch.title=label;swatch.setAttribute('aria-label',label);swatch.style.backgroundColor=color;swatch.addEventListener('click',()=>{item.color=color;card.style.setProperty('--note-paper',color);saveNoteItems(noteItems());palette.querySelectorAll('.bk-note-swatch').forEach(b=>b.classList.toggle('selected',b===swatch));});palette.append(swatch);});
  paletteBtn.addEventListener('click',()=>{palette.hidden=!palette.hidden;});
  card.style.setProperty('--note-paper',item.color||'#fffdf0');card.dataset.noteDesign=item.design||'cream';card.dataset.notePattern=item.pattern||({cream:'lined',pink:'dots',lavender:'dots',mint:'grid',blue:'grid',peach:'plain'}[item.design||'cream']||'lined');
  if(item.editOnCreate)palette.hidden=false;
  const body=document.createElement('div');body.className='bk-paper-text';body.textContent=item.text||'Нажми на карандаш, чтобы написать заметку';
  card.append(head,palette,body);holder.append(card);
  pencil.addEventListener('click',()=>editNoteDesign(item));
  const startDrag=e=>{
   if(e.button!==undefined&&e.button!==0)return;
   if(e.target.closest('button,textarea,input'))return;
   e.preventDefault();
   const sx=e.clientX,sy=e.clientY;
   const startLeft=parseFloat(card.style.left)||0,startTop=parseFloat(card.style.top)||0;
   const rect=holder.getBoundingClientRect();
   const scaleX=rect.width/(holder.offsetWidth||rect.width)||1;
   const scaleY=rect.height/(holder.offsetHeight||rect.height)||1;
   const pointerId=e.pointerId;
   card.classList.add('dragging');
   const move=ev=>{
    if(pointerId!==undefined&&ev.pointerId!==pointerId)return;
    const dx=(ev.clientX-sx)/scaleX,dy=(ev.clientY-sy)/scaleY;
    const maxX=Math.max(0,holder.clientWidth-card.offsetWidth);
    const maxY=Math.max(0,holder.clientHeight-card.offsetHeight);
    card.style.left=Math.max(0,Math.min(maxX,startLeft+dx))+'px';
    card.style.top=Math.max(0,Math.min(maxY,startTop+dy))+'px';
   };
   const stop=ev=>{
    if(ev&&pointerId!==undefined&&ev.pointerId!==pointerId)return;
    window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',stop);
    window.removeEventListener('pointercancel',stop);
    card.classList.remove('dragging');
    const list=noteItems(),found=list.find(n=>n.id===item.id);
    if(found){found.x=parseFloat(card.style.left)||0;found.y=parseFloat(card.style.top)||0;saveNoteItems(list);}
   };
   window.addEventListener('pointermove',move,{passive:false});
   window.addEventListener('pointerup',stop);
   window.addEventListener('pointercancel',stop);
  };
  card.addEventListener('pointerdown',startDrag);
 });
}
function quickNote(){
 const box=document.createElement('div'),key=state.selectedDate;const note=area('Быстрая мысль, напоминание или набросок идеи…',state.notes[key]||'');note.rows=5;
 box.append(note,button('Сохранить заметку',()=>{state.notes[key]=note.value;save();toast('Заметка сохранена');closeModal();}),button('Перенести в «Идеи»',()=>{if(note.value.trim()){state.ideas.unshift({id:Date.now(),text:note.value.trim()});state.notes[key]='';save();toast('Заметка перенесена в идеи');closeModal();}}));modal('Заметка',box);
}
function development(){const box=document.createElement('div');const p=document.createElement('p');p.textContent='Твой путь складывается из небольших действий. Здесь будут собираться статистика и достижения.';const cards=document.createElement('div');cards.className='bk-stats-grid';[['Уровень',state.level+Math.floor(state.xp/1000)],['Всего XP',state.xp],['Монеты',state.coins],['Квестов выполнено',Object.values(state.days).flat().filter(t=>t.done).length]].forEach(([a,b])=>{const c=document.createElement('div');c.className='bk-stat';c.innerHTML='<small></small><strong></strong>';$('small',c).textContent=a;$('strong',c).textContent=b;cards.append(c);});box.append(p,cards);modal('Развитие',box);}
function navClick(label){({ 'Главная':()=>{closeModal();window.scrollTo({top:0,behavior:'smooth'});}, 'Квесты':()=>{closeModal();window.scrollTo({top:0,behavior:'smooth'});},'Дневник':diary,'Цели':goals,'Развитие':development,'Магазин':shop,'Гардероб':wardrobe })[label]?.();}
$$('.v1_746 > div').forEach(el=>{el.setAttribute('role','button');el.tabIndex=0;const label=$('span',el)?.textContent?.trim();el.addEventListener('click',()=>navClick(label));el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();navClick(label);}});});
$('.v1_738')?.addEventListener('click',wardrobe);

$('.v1_617')?.addEventListener('click',shop);
$('.v1_642')?.addEventListener('click',shop);
function fitCanvas(){
 const canvas=$('.v1_481');if(!canvas)return;
 if(window.innerWidth<=900){const scale=window.innerWidth/1440;canvas.style.width='1440px';canvas.style.transform='scale('+scale+')';canvas.style.transformOrigin='top left';document.body.style.height=Math.ceil(924*scale)+'px';}
 else{canvas.style.transform='none';canvas.style.width='100%';document.body.style.height='auto';}
}
window.addEventListener('resize',fitCanvas);fitCanvas();
renderTasks();showDate();stats();
renderPaperNotes();
window.addEventListener('bookavy-date-change',renderPaperNotes);
const viewport=document.createElement('div');viewport.className='bk-quest-viewport';viewport.setAttribute('tabindex','0');board.append(viewport);layer.remove();viewport.append(layer);openHead.style.top='-17px';openList.style.top='11px';
const slider=document.createElement('input');slider.type='range';slider.className='bk-quest-range';slider.min='0';slider.max='0';slider.step='1';slider.value='0';slider.setAttribute('orient','vertical');slider.setAttribute('aria-label','Прокрутка доски квестов');slider.title='Прокрутить доску квестов';board.append(slider);
const syncSlider=()=>{const max=Math.max(0,viewport.scrollHeight-viewport.clientHeight);slider.max=String(max);slider.value=String(Math.min(max,viewport.scrollTop));slider.hidden=max===0;};
slider.addEventListener('input',()=>{viewport.scrollTop=Number(slider.value);});
slider.addEventListener('change',()=>{viewport.scrollTop=Number(slider.value);});
viewport.addEventListener('scroll',()=>{slider.value=String(Math.min(Number(slider.max)||0,viewport.scrollTop));});
if('ResizeObserver'in window){const ro=new ResizeObserver(syncSlider);ro.observe(viewport);ro.observe(layer);}
if('MutationObserver'in window)new MutationObserver(syncSlider).observe(layer,{childList:true,subtree:true,attributes:true});
syncSlider();
})();