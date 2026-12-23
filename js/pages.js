(() => {
'use strict';
const KEY='bookavy-planner-v2';
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={};
try{state=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
const defaults={xp:560,coins:2840,level:12,selectedDate:new Date().toISOString().slice(0,10),days:{},diary:{},ideas:[],goals:[],notes:{},inventory:[],equipped:'',purchases:[],rewards:[],selectedRewardId:null,rewardHistory:[]};
state={...defaults,...state};
const save=()=>localStorage.setItem(KEY,JSON.stringify(state));
state.bank=Array.isArray(state.bank)?state.bank:[];
state.rewards=Array.isArray(state.rewards)?state.rewards:[];
state.rewardHistory=Array.isArray(state.rewardHistory)?state.rewardHistory:[];
state.bankCategories=Array.isArray(state.bankCategories)?state.bankCategories:['Повседневное','Учёба','Здоровье','Творчество','Отдых'];
if(state.goals?.length){state.goals.forEach(g=>state.bank.push({id:'migrated-'+Date.now()+'-'+Math.random(),text:g.text,category:'Повседневное',xp:10}));state.goals=[];save();}
const dateObj=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const fmt=(k,o={day:'numeric',month:'long',year:'numeric'})=>new Intl.DateTimeFormat('ru-RU',o).format(dateObj(k));
const tasks=()=>state.days[state.selectedDate]||(state.days[state.selectedDate]=[]);
const catalog=[{id:'bow',name:'Бантик',price:120,icon:'🎀',kind:'Аксессуар'},{id:'hood',name:'Мягкое худи',price:260,icon:'🧥',kind:'Одежда'},{id:'star',name:'Звёздная заколка',price:180,icon:'⭐',kind:'Аксессуар'},{id:'socks',name:'Носочки с облаками',price:90,icon:'🧦',kind:'Одежда'},{id:'bag',name:'Сумочка-котик',price:340,icon:'🐱',kind:'Аксессуар'}];
let route='home',weekOffset=0,monthOffset=0,diaryFlip=0;
const nav=['Главная','Дневник','Банк дел','Достижения','Призы','Гардероб'];
const icons={'Главная':'🏠','Дневник':'📔','Банк дел':'🗂️','Достижения':'🌟','Призы':'🎁','Гардероб':'👗','Идеи':'💡'};
const shell=document.createElement('main');shell.className='bk-app-pages';shell.hidden=true;document.body.append(shell);
function toast(t){let n=$('.bk-page-toast');if(!n){n=document.createElement('div');n.className='bk-page-toast';document.body.append(n)}n.textContent=t;n.classList.add('show');clearTimeout(n._timer);n._timer=setTimeout(()=>n.classList.remove('show'),2100)}
function go(name){route=name;shell.hidden=name==='home';shell.classList.toggle('bk-diary-frame-mode',name==='Дневник');document.body.classList.toggle('bk-pages-active',name!=='home');if(name==='home')return;render();}
window.bookavyGo=go;
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.data?.type!=='bookavy-route')return;go(e.data.route||'home')});
window.addEventListener('storage',e=>{if(e.key!==KEY)return;try{state={...state,...JSON.parse(e.newValue||'{}')};if(route!=='home'&&route!=='Дневник')render()}catch{}});
function header(){return '<header class="bp-top"><a class="bp-brand" href="#" data-home><span class="bp-brand-mark">🌙</span><span><b>Bookavy</b><small>ЛУННАЯ ГЛАВА</small></span></a><div class="bp-top-right"><span class="bp-level">Уровень '+(state.level+Math.floor(state.xp/1000))+' · '+(state.xp%1000)+' XP</span><span class="bp-coins">✦ '+Number(state.coins).toLocaleString('ru-RU')+'</span></div></header>'}
function navBar(){return '<nav class="bp-nav">'+nav.map(n=>'<button data-route="'+n+'" class="'+(route===n?'active':'')+'"><i>'+icons[n]+'</i>'+n+'</button>').join('')+'</nav>'}
function layout(title,sub,content){shell.innerHTML=header()+'<section class="bp-heading"><div><p class="bp-eyebrow">ТВОЁ ПРОСТРАНСТВО</p><h1>'+title+'</h1><p>'+sub+'</p></div><span class="bp-sparkle">✧</span></section>'+content+navBar()}

function syncHomeReward(){
 const reward=(state.rewards||[]).find(x=>x.id===state.selectedRewardId);
 const title=$('.v1_635'),sub=$('.v1_636'),amount=$('.v1_637'),pct=$('.v1_638'),fill=$('.v1_640'),left=$('.v1_641'),art=$('.v1_632'),label=$('.v1_634');
 if(!title||!sub||!amount||!pct||!fill||!left||!art)return;
 const balance=Math.max(0,Number(state.coins)||0);
 if(!reward){if(label)label.textContent='Моя награда';title.textContent='Выбери свой приз';sub.textContent='Добавь желанную награду в разделе «Призы» и копи монеты.';amount.textContent=balance.toLocaleString('ru-RU')+' монет';pct.textContent='—';fill.style.width='0%';left.textContent='Приз ещё не выбран';art.textContent='🎁';art.style.display='grid';art.style.placeItems='center';art.style.fontSize='38px';return}
 const price=Math.max(1,Number(reward.price)||1),progress=Math.min(100,Math.round(balance/price*100)),remaining=Math.max(0,price-balance);
 if(label)label.textContent='Коплю на';title.textContent=reward.name;sub.textContent=reward.description||'Выполняй квесты, чтобы приблизить свою награду.';
 amount.textContent=balance.toLocaleString('ru-RU')+' / '+price.toLocaleString('ru-RU')+' монет';pct.textContent=progress+'%';fill.style.width=progress+'%';left.textContent=remaining?'Осталось '+remaining.toLocaleString('ru-RU')+' монет':'Уже можно забрать приз!';
 art.textContent=reward.icon||'🎁';art.style.display='grid';art.style.placeItems='center';art.style.fontSize='38px';
}

function empty(text){return '<div class="bp-empty"><span>✧</span><p>'+text+'</p></div>'}
function questsPage(){
 const list=tasks(),open=list.filter(t=>!t.done),done=list.filter(t=>t.done),pct=list.length?Math.round(done.length/list.length*100):0;
 layout('Квесты','Маленькие шаги тоже считаются. Выбирай посильные задачи и отмечай сделанное.', '<section class="bp-panel bp-quest-summary"><div><b>Прогресс дня</b><p>'+done.length+' из '+list.length+' квестов завершено</p></div><strong>'+pct+'%</strong><div class="bp-progress"><span style="width:'+pct+'%"></span></div><div class="bp-date-controls"><button data-day="-1">‹</button><b>'+fmt(state.selectedDate,{weekday:'long',day:'numeric',month:'long'})+'</b><button data-day="1">›</button><button data-today>Сегодня</button></div></section><section class="bp-panel"><div class="bp-section-head"><h2>Открытые квесты</h2><button class="bp-primary" data-add-task>＋ Добавить квест</button></div><div class="bp-task-list">'+(open.map(t=>'<article class="bp-task"><button class="bp-check" data-toggle="'+esc(t.id)+'"></button><span>'+esc(t.title)+'</span><small>+'+t.xp+' XP</small><button class="bp-icon-btn" data-edit="'+esc(t.id)+'" aria-label="Изменить">✎</button><button class="bp-icon-btn" data-delete="'+esc(t.id)+'" aria-label="Удалить">×</button></article>').join('')||empty('На сегодня пока нет открытых квестов. Можно просто отдохнуть или добавить один небольшой шаг.'))+'</div></section><section class="bp-panel"><div class="bp-section-head"><h2>Завершённые</h2><span class="bp-count">'+done.length+'</span></div><div class="bp-task-list">'+(done.map(t=>'<article class="bp-task is-done"><button class="bp-check checked" data-toggle="'+esc(t.id)+'">✓</button><span>'+esc(t.title)+'</span><small>+'+t.xp+' XP</small></article>').join('')||empty('Здесь появятся выполненные квесты.'))+'</div></section>');
}
function noteCardHtml(note,index){return '<article class="bp-diary-note" data-diary-note="'+esc(note.id)+'" style="--stack:'+index+';--note-paper:'+esc(note.color||'#fffdf0')+'"><div class="bp-diary-note-head"><b>Заметка</b><button class="bp-note-trash" type="button" data-note-trash="'+esc(note.id)+'" aria-label="В корзину">×</button></div><p>'+esc(note.text||'Пустая заметка')+'</p><small class="bp-note-hint">Нажми, чтобы развернуть</small></article>'}
function diaryPage(){
 shell.innerHTML='<iframe class="bk-figma-diary-frame" title="Дневник Bookavy" src="./diary/index.html?v=20261223-footer-cleanup1"></iframe>'+navBar();return;
 const keys=Object.keys(state.diary).filter(k=>state.diary[k]?.trim()).sort();const k=state.selectedDate;const dayNotes=Array.isArray(state.notes?.[k])?state.notes[k]:[];const trash=Array.isArray(state.notesTrash)?state.notesTrash:[];const d=dateObj(k);const shift=new Date(d);shift.setDate(d.getDate()+diaryFlip*7);
 const days=Array.from({length:7},(_,i)=>{const x=new Date(shift);x.setDate(shift.getDate()-((shift.getDay()+6)%7)+i);const id=key(x);return '<button class="bp-calendar-day '+(id===k?'active':'')+'" data-select-date="'+id+'"><small>'+new Intl.DateTimeFormat('ru-RU',{weekday:'short'}).format(x)+'</small><b>'+x.getDate()+'</b>'+(state.diary[id]?' <i>•</i>':'')+'</button>'}).join('');
 layout('Дневник','Личные страницы, заметки и воспоминания. Записи остаются привязаны к выбранной дате.', '<section class="bp-diary-layout"><article class="bp-book"><div class="bp-book-spine"></div><div class="bp-book-page"><div class="bp-book-top"><span>ЛУННЫЙ ДНЕВНИК</span><span>'+fmt(k,{day:'numeric',month:'long',year:'numeric'})+'</span></div><label class="bp-label" for="bp-diary-text">Страница дня</label><textarea id="bp-diary-text" placeholder="Что сегодня хочется запомнить? Можно записать событие, мысль, маленькую победу или просто пару слов…">'+esc(state.diary[k]||'')+'</textarea><div class="bp-book-footer"><span>Страница '+(keys.indexOf(k)+1||1)+'</span><button class="bp-primary" data-save-diary>Сохранить страницу</button></div></div></article><aside class="bp-side-panel"><h2>Календарь записей</h2><div class="bp-week-nav"><button data-week="-1">‹</button><b>'+fmt(key(shift),{month:'long',year:'numeric'})+'</b><button data-week="1">›</button></div><div class="bp-week-grid">'+days+'</div><p class="bp-hint">Точки отмечают дни, в которых уже есть записи.</p><h3>Последние страницы</h3>'+(keys.slice(-5).reverse().map(x=>'<button class="bp-recent-entry" data-select-date="'+x+'"><span>'+fmt(x)+'</span><small>'+esc(state.diary[x].slice(0,55))+'</small></button>').join('')||'<p class="bp-hint">Пока дневник пуст — первая страница ждёт тебя.</p>')+'</aside><section class="bp-diary-note-shelf"><div class="bp-shelf-title"><h3>Заметки этого дня</h3><span>'+dayNotes.length+'</span></div><div class="bp-diary-note-stack">'+(dayNotes.map((n,i)=>noteCardHtml(n,i)).join('')||'<p class="bp-hint">В этот день заметок пока нет.</p>')+'</div><div class="bp-trash-panel"><h3>Корзина</h3>'+(trash.length?trash.map(n=>'<article class="bp-trash-item"><span><b>'+esc(n.text||'Пустая заметка')+'</b><small>'+fmt(n.date||k,{day:'numeric',month:'short',year:'numeric'})+'</small></span><button data-note-restore="'+esc(n.id)+'">Вернуть</button><button data-note-permanent="'+esc(n.id)+'">Удалить навсегда</button></article>').join(''):'<p class="bp-hint">Корзина пуста.</p>')+'</div></section></section>');
}
function goalsPage(){
 const bank=state.bank||[],cats=state.bankCategories||[];
 const rows=bank.map(t=>'<article class="bp-bank-item"><div><b>'+esc(t.text)+'</b><small>'+esc(t.category||'Без категории')+' · '+Number(t.xp||0)+' XP</small></div><button class="bp-primary" data-bank-to-day="'+esc(t.id)+'">＋ В квесты</button><button class="bp-icon-btn" data-bank-delete="'+esc(t.id)+'">×</button></article>').join('')||empty('Банк пока пуст. Добавь первое дело.');
 layout('Банк дел','Идеи на будущее. Разложи их по категориям и добавляй в квесты, когда будешь готова.', '<section class="bp-panel"><div class="bp-section-head"><h2>Банк дел</h2><span class="bp-count">'+bank.length+'</span></div><div class="bp-goal-form"><input id="bp-new-bank" placeholder="Название дела..."><input id="bp-new-bank-xp" type="number" min="0" value="10"><select id="bp-new-bank-cat">'+cats.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select><button class="bp-primary" data-add-bank>Добавить</button></div><div class="bp-bank-tools"><input id="bp-bank-search" placeholder="Поиск по названию"><select id="bp-bank-filter"><option value="">Все категории</option>'+cats.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select><select id="bp-bank-sort"><option value="default">Сначала добавленные</option><option value="title">По алфавиту</option><option value="xp-high">Больше XP</option><option value="xp-low">Меньше XP</option></select></div><div class="bp-bank-list">'+rows+'</div><div class="bp-category-form"><input id="bp-new-bank-cat-name" placeholder="Новая категория"><button class="bp-primary" data-add-bank-cat>＋ Категория</button></div></section>');
}
function developmentPage(){
 const all=Object.values(state.days||{}).flat(),completed=all.filter(t=>t.done).length,days=Object.keys(state.days||{}).length;
 const achievements=[['Первый шаг','Выполнить первый квест',completed>=1],['Пять маленьких побед','Завершить 5 квестов',completed>=5],['Коллекционер идей','Сохранить 3 идеи',(state.ideas||[]).length>=3],['Первая запись','Заполнить страницу дневника',Object.values(state.diary||{}).some(x=>x.trim())]];
 layout('Достижения','Твой путь складывается из действий, которые ты уже совершила.', '<section class="bp-panel bp-level-card"><div><span class="bp-eyebrow">ТЕКУЩИЙ УРОВЕНЬ</span><strong class="bp-big-number">'+(state.level+Math.floor(state.xp/1000))+'</strong><p>'+(state.xp%1000)+' / 1000 XP до следующего уровня</p><div class="bp-progress"><span style="width:'+(state.xp%1000)/10+'%"></span></div></div><div class="bp-level-star">✧</div></section><section class="bp-stats-grid">'+[['Всего опыта',state.xp+' XP'],['Монеты',Number(state.coins).toLocaleString('ru-RU')+' ✦'],['Квестов выполнено',completed],['Дней с активностью',days]].map(x=>'<article class="bp-stat-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></article>').join('')+'</section><section class="bp-panel"><h2>Коллекция достижений</h2><div class="bp-achievements">'+achievements.map(a=>'<article class="bp-achievement '+(a[2]?'unlocked':'')+'"><span>'+(a[2]?'✦':'◇')+'</span><div><b>'+a[0]+'</b><small>'+a[1]+'</small></div><i>'+(a[2]?'Получено':'Ещё впереди')+'</i></article>').join('')+'</div></section>');
}

function shopPage(){
 const rewards=state.rewards||[],selected=state.selectedRewardId;
 layout('Призы','Создавай собственные награды за свои маленькие и большие победы. Выбирай, на что копить монеты.',
 '<section class="bp-shop-balance"><span>ТВОИ МОНЕТЫ</span><b>✦ '+Number(state.coins).toLocaleString('ru-RU')+'</b></section>'+
 '<section class="bp-panel bp-reward-create"><div class="bp-section-head"><h2>Добавить свой приз</h2><span class="bp-count">Твоя награда</span></div>'+
 '<div class="bp-reward-form"><input id="bp-reward-name" maxlength="70" placeholder="Например: поход в кино, новая книга...">'+
 '<input id="bp-reward-price" type="number" min="1" max="1000000" placeholder="Сколько монет?" inputmode="numeric">'+
 '<input id="bp-reward-icon" maxlength="4" placeholder="🎁" aria-label="Эмодзи для приза">'+
 '<input id="bp-reward-description" maxlength="120" placeholder="Небольшое описание (необязательно)">'+
 '<button class="bp-primary" data-reward-add>＋ Создать приз</button></div></section>'+
 '<section class="bp-panel"><div class="bp-section-head"><h2>Мои призы</h2><span class="bp-count">'+rewards.length+'</span></div>'+
 '<div class="bp-reward-grid">'+(rewards.map(r=>'<article class="bp-reward-card '+(selected===r.id?'is-selected':'')+'"><div class="bp-reward-icon">'+esc(r.icon||'🎁')+'</div><div class="bp-reward-info"><h3>'+esc(r.name)+'</h3><p>'+esc(r.description||'Твоя личная награда')+'</p><b>✦ '+Number(r.price).toLocaleString('ru-RU')+' монет</b></div>'+
 (selected===r.id?'<span class="bp-reward-selected">Выбрано для накопления</span>':'<button class="bp-primary" data-reward-select="'+esc(r.id)+'">Копить на этот приз</button>')+
 '<button class="bp-reward-delete" data-reward-delete="'+esc(r.id)+'" aria-label="Удалить приз">×</button></article>').join('')||empty('Пока нет призов. Добавь то, чем захочется себя порадовать!'))+'</div></section>'+
 (state.rewardHistory.length?'<section class="bp-panel"><h2>Полученные призы</h2><div class="bp-reward-history">'+state.rewardHistory.slice(0,8).map(r=>'<p>🎀 '+esc(r.name)+' <small>· '+fmt(r.date,{day:"numeric",month:"short"})+'</small></p>').join('')+'</div></section>':''));
}
function wardrobePage(){
 const owned=catalog.filter(x=>(state.inventory||[]).includes(x.id));
 layout('Гардероб','Собирай сочетания и выбирай детали, которые нравятся именно сегодня.', '<section class="bp-wardrobe-layout"><div class="bp-avatar-stage"><span class="bp-avatar-glow"></span><div class="bp-avatar-placeholder">♡<strong>♡</strong><small>ТВОЙ ПЕРСОНАЖ</small></div><p>Здесь появится визуальная примерка вещей на персонаже.</p></div><div class="bp-panel bp-wardrobe-items"><h2>Мои вещи</h2><p class="bp-hint">Купленные предметы доступны здесь.</p>'+(owned.map(x=>'<button class="bp-wardrobe-item '+(state.equipped===x.id?'equipped':'')+'" data-equip="'+x.id+'"><span>'+x.icon+'</span><b>'+x.name+'</b><small>'+(state.equipped===x.id?'Надето':'Надеть')+'</small></button>').join('')||empty('Пока здесь пусто. Загляни в магазин за первой вещью.'))+'</div></section>');
}
function ideasPage(){
 layout('Идеи','Место для задумок, вдохновения и мыслей, к которым хочется вернуться.', '<section class="bp-panel"><div class="bp-goal-form"><input id="bp-new-idea" placeholder="Записать новую идею…"><button class="bp-primary" data-add-idea>Сохранить</button></div><div class="bp-idea-grid">'+((state.ideas||[]).map((x,i)=>'<article class="bp-idea-card"><span>✧</span><p>'+esc(x.text)+'</p><button data-idea-delete="'+i+'">Удалить</button></article>').join('')||empty('Пока ни одной идеи. Пусть здесь будет безопасное место для любых черновиков.'))+'</div></section>');
}
function render(){if(route==='Квесты'){go('home');return}else if(route==='Дневник')diaryPage();else if(route==='Банк дел')goalsPage();else if(route==='Достижения')developmentPage();else if(route==='Призы')shopPage();else if(route==='Гардероб')wardrobePage();else if(route==='Идеи')ideasPage();}
shell.addEventListener('click',e=>{
 const diaryNote=e.target.closest('[data-diary-note]');if(diaryNote&&!e.target.closest('button')){const was=diaryNote.classList.contains('expanded');shell.querySelectorAll('.bp-diary-note.expanded').forEach(n=>n.classList.remove('expanded'));if(!was)diaryNote.classList.add('expanded');return}
 const b=e.target.closest('button,a');if(!b)return;
 if(b.hasAttribute('data-home')){e.preventDefault();go('home');return}
 if(b.dataset.route){go(b.dataset.route==='Главная'?'home':b.dataset.route);return}
 if(b.dataset.day){const d=dateObj(state.selectedDate);d.setDate(d.getDate()+Number(b.dataset.day));state.selectedDate=key(d);save();render();return}
 if(b.hasAttribute('data-today')){state.selectedDate=key(new Date());save();render();return}
 if(b.hasAttribute('data-add-task')){const name=prompt('Название квеста');if(name?.trim()){tasks().push({id:'q'+Date.now(),title:name.trim(),xp:15,done:false});save();render()}return}
 if(b.dataset.toggle){const t=tasks().find(x=>x.id===b.dataset.toggle);if(t){t.done=!t.done;state.xp=Math.max(0,state.xp+(t.done?1:-1)*t.xp);state.coins=Math.max(0,state.coins+(t.done?1:-1)*Math.max(5,Math.round(t.xp/2)));save();render();toast(t.done?'Квест выполнен!':'Квест снова открыт')}return}
 if(b.dataset.edit){const t=tasks().find(x=>x.id===b.dataset.edit);const v=prompt('Название квеста',t?.title||'');if(t&&v?.trim()){t.title=v.trim();save();render()}return}
 if(b.dataset.delete){if(confirm('Удалить квест?')){state.days[state.selectedDate]=tasks().filter(x=>x.id!==b.dataset.delete);save();render()}return}
 if(b.hasAttribute('data-save-diary')){state.diary[state.selectedDate]=$('#bp-diary-text').value;save();toast('Страница сохранена');render();return}
 if(b.dataset.noteTrash){if(confirm('Отправить заметку в корзину?')){const list=Array.isArray(state.notes?.[state.selectedDate])?state.notes[state.selectedDate]:[];const note=list.find(n=>n.id===b.dataset.noteTrash);if(note){state.notesTrash=state.notesTrash||[];state.notesTrash.unshift({...note,date:state.selectedDate,deletedAt:Date.now()});state.notes[state.selectedDate]=list.filter(n=>n.id!==note.id);save();render();}}return}
 if(b.dataset.noteRestore){const note=(state.notesTrash||[]).find(n=>n.id===b.dataset.noteRestore);if(note){const date=note.date||state.selectedDate;state.notes[date]=Array.isArray(state.notes[date])?state.notes[date]:[];const restored={...note};delete restored.date;delete restored.deletedAt;state.notes[date].push(restored);state.notesTrash=state.notesTrash.filter(n=>n.id!==b.dataset.noteRestore);save();render();}return}
 if(b.dataset.notePermanent){if(confirm('Удалить заметку навсегда?')){state.notesTrash=(state.notesTrash||[]).filter(n=>n.id!==b.dataset.notePermanent);save();render();}return}
 if(b.dataset.week){diaryFlip+=Number(b.dataset.week);render();return}
 if(b.dataset.selectDate){state.selectedDate=b.dataset.selectDate;save();render();window.dispatchEvent(new CustomEvent('bookavy-date-change',{detail:{date:state.selectedDate}}));return}
  if(b.hasAttribute('data-add-bank')){const name=$('#bp-new-bank'),xp=$('#bp-new-bank-xp'),cat=$('#bp-new-bank-cat');if(name.value.trim()){state.bank=state.bank||[];state.bank.push({id:'bank-'+Date.now(),text:name.value.trim(),category:cat.value,xp:Math.max(0,Number(xp.value)||0)});save();render()}return}
 if(b.hasAttribute('data-add-bank-cat')){const name=$('#bp-new-bank-cat-name');if(name.value.trim()){state.bankCategories=state.bankCategories||[];if(!state.bankCategories.includes(name.value.trim()))state.bankCategories.push(name.value.trim());save();render()}return}
 if(b.dataset.bankToDay){const item=(state.bank||[]).find(x=>x.id===b.dataset.bankToDay);if(item){tasks().push({id:'quest-'+Date.now(),title:item.text,xp:item.xp||10,done:false});state.bank=state.bank.filter(x=>x.id!==item.id);save();render();toast('Дело добавлено в квесты дня')}return}
 if(b.dataset.bankDelete){state.bank=(state.bank||[]).filter(x=>x.id!==b.dataset.bankDelete);save();render();return}
 if(b.hasAttribute('data-add-bank')){const i=$('#bp-new-bank');if(i.value.trim()){state.bank.push({id:'bank-'+Date.now(),text:i.value.trim(),category:$('#bp-new-bank-cat').value,xp:Math.max(0,Number($('#bp-new-bank-xp').value)||0)});save();render()}return}
 if(b.hasAttribute('data-add-bank-cat')){const i=$('#bp-new-bank-cat-name');if(i.value.trim()&&!state.bankCategories.includes(i.value.trim())){state.bankCategories.push(i.value.trim());save();render()}return}
 if(b.dataset.bankToDay){const item=state.bank.find(x=>x.id===b.dataset.bankToDay);if(item){tasks().push({id:'quest-'+Date.now(),title:item.text,xp:item.xp||10,done:false});state.bank=state.bank.filter(x=>x.id!==item.id);save();render();toast('Дело добавлено в квесты дня')}return}
 if(b.dataset.bankDelete){state.bank=state.bank.filter(x=>x.id!==b.dataset.bankDelete);save();render();return}
 
 
 if(b.hasAttribute('data-reward-add')){
  const name=$('#bp-reward-name'),price=$('#bp-reward-price'),icon=$('#bp-reward-icon'),desc=$('#bp-reward-description'),cost=Math.round(Number(price.value));
  if(!name.value.trim()||!Number.isFinite(cost)||cost<1){toast('Укажи название приза и стоимость от 1 монеты');return}
  state.rewards.unshift({id:'reward-'+Date.now(),name:name.value.trim(),price:cost,icon:icon.value.trim()||'🎁',description:desc.value.trim()});
  save();render();toast('Твой приз добавлен!');return
 }
 if(b.dataset.rewardSelect){state.selectedRewardId=b.dataset.rewardSelect;save();render();syncHomeReward();toast('Теперь копим на этот приз!');return}
 if(b.dataset.rewardDelete){if(confirm('Удалить этот приз?')){state.rewards=state.rewards.filter(x=>x.id!==b.dataset.rewardDelete);if(state.selectedRewardId===b.dataset.rewardDelete)state.selectedRewardId=null;save();render();syncHomeReward()}return}
 if(b.dataset.buy){return}
 if(b.dataset.equip){state.equipped=b.dataset.equip;save();render();toast('Образ обновлён');return}
 if(b.hasAttribute('data-add-idea')){const i=$('#bp-new-idea');if(i.value.trim()){state.ideas.unshift({id:Date.now(),text:i.value.trim()});save();render()}return}
 if(b.dataset.ideaDelete!==undefined){state.ideas.splice(Number(b.dataset.ideaDelete),1);save();render();return}
});
shell.addEventListener('input',e=>{
 if(!e.target.matches('#bp-bank-search,#bp-bank-filter,#bp-bank-sort'))return;
 const q=$('#bp-bank-search').value.toLowerCase(),cat=$('#bp-bank-filter').value,sort=$('#bp-bank-sort').value;
 let list=(state.bank||[]).filter(t=>(!cat||t.category===cat)&&t.text.toLowerCase().includes(q));
 if(sort==='title')list.sort((a,b)=>a.text.localeCompare(b.text,'ru'));
 if(sort==='xp-high')list.sort((a,b)=>b.xp-a.xp);
 if(sort==='xp-low')list.sort((a,b)=>a.xp-b.xp);
 const host=$('.bp-bank-list');
 if(host)host.innerHTML=list.map(t=>'<article class="bp-bank-item"><div><b>'+esc(t.text)+'</b><small>'+esc(t.category||'Без категории')+' · '+Number(t.xp||0)+' XP</small></div><button class="bp-primary" data-bank-to-day="'+esc(t.id)+'">＋ В квесты</button><button class="bp-icon-btn" data-bank-delete="'+esc(t.id)+'">×</button></article>').join('')||empty('Ничего не найдено.');
});
document.addEventListener('click',e=>{if(e.target.closest('.v1_617')){e.preventDefault();e.stopImmediatePropagation();go('Призы');return}const item=e.target.closest('.v1_746 > div');if(!item)return;const label=item.querySelector('span')?.textContent?.trim();if(!label)return;e.preventDefault();e.stopImmediatePropagation();go(label) },true);
document.addEventListener('keydown',e=>{const item=e.target.closest?.('.v1_746 > div');if(item&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();const label=item.querySelector('span')?.textContent?.trim();if(label)go(label==='Главная'?'home':label)}},true);
document.addEventListener('click',e=>{if(e.target.closest('.v1_738')){e.preventDefault();e.stopImmediatePropagation();go('Гардероб')}},true);
window.addEventListener('bookavy-reward-selected',e=>{state.selectedRewardId=e.detail?.id||null;save();});
syncHomeReward();
})();
