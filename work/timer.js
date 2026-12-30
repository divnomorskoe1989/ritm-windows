// The absolute end time survives suspension. Task switches split one countdown into segments.
const {renderTimer, startFocus, resetTimer, focusClock} = (() => {
  const labels = {work:'Фокус', rest:'Перерыв', long:'Длинный перерыв'};
  const minute = 60000;
  const span = phase => db.settings[phase] * minute;
  const titleOf = task => String(task?.title || '').slice(0, 1000);
  const tasks = () => [...allTasks(), ...(focusView.extraTasks?.() || [])];
  const pickTask = id => id && tasks().find(t => String(t.id) === id);
  const padded = v => String(v).padStart(2, '0');
  const active = t => t.deadline > 0 || t.paused;
  let lastDay, ready = false;

  function fresh(phase='work', count=0, taskId='', title='') {
    const total = span(phase);
    return {phase,count,taskId,title,total,left:total,deadline:0,paused:false};
  }
  function valid(t) {
    return t && typeof t.phase==='string' && Object.hasOwn(labels,t.phase) &&
      typeof t.title==='string' && typeof t.taskId==='string' &&
      Number.isInteger(t.total) && t.total>=minute && t.total<=180*minute && t.total%minute===0 &&
      Number.isInteger(t.left) && t.left>0 && t.left<=t.total &&
      (t.logged===undefined || Number.isSafeInteger(t.logged) && t.logged>=0) &&
      (t.session===undefined || typeof t.session==='string') &&
      Number.isSafeInteger(t.deadline) && t.deadline>=0 && t.deadline<=Date.now()+t.total &&
      typeof t.paused==='boolean' && !(t.paused && t.deadline) &&
      Number.isInteger(t.count) && t.count>=0 && t.count<=10;
  }
  function elapsed(t, now=Date.now()) {
    return t.total-(t.deadline ? Math.max(0,Math.min(t.total,t.deadline-now)) : t.left);
  }
  function state() {
    const t=db.timer || fresh(), spent=elapsed(t);
    return {mode:'pomo',phase:t.phase,running:!!t.deadline,paused:t.paused,
      segmentMs:t.phase==='work' ? Math.max(0,spent-(t.logged||0)) : 0,
      ms:t.total-spent,total:t.total,taskId:t.taskId,title:t.title,count:t.count};
  }
  // Each row describes only the unrecorded time on this task, never the entire interval again.
  function record(t, now=Date.now(), complete=false) {
    if (t.phase!=='work' || !active(t)) return;
    const spent=elapsed(t,now), ms=spent-(t.logged||0);
    if(ms<=0)return;
    t.session ||= uid();
    db.log.push({at:t.paused && Number.isFinite(t.pausedAt) ? t.pausedAt : now,
      minutes:ms/minute,taskId:t.taskId,title:t.title,session:t.session,complete});
    t.logged=spent;
  }
  // Tasks can share a completed session, but switching back never duplicates its count.
  function taskTotals(id) {
    const current=state(), finished=new Set(), sessions=new Set();
    let ms=current.taskId===id ? current.segmentMs : 0;
    for (const row of db.log) {
      const session=row.session||row;
      if(row.complete!==false)finished.add(session);
      if(row.taskId!==id)continue;
      ms+=Math.round(row.minutes*minute);
      sessions.add(session);
    }
    let pomos=0;
    for(const session of sessions)if(finished.has(session))pomos++;
    return {ms,pomos};
  }
  function updateDuration(t, live=false, now=Date.now()) {
    if ((t.deadline && !live) || t.total===span(t.phase)) return;
    const spent=elapsed(t,now);
    if (spent>=span(t.phase)) {
      record(t,now);
      Object.assign(t,fresh(t.phase,t.count,t.taskId,t.title),{logged:0,session:''});
      toast('Выбранная длительность уже прошла. Этап остановлен.');
      save();
      return;
    }
    t.total = span(t.phase);
    t.left = t.total - spent;
    if(t.deadline)t.deadline=now+t.left;
    save();
  }
  function configure(values) {
    if(expired())return false;
    const t=db.timer, now=Date.now(), settings={...db.settings};
    for(const name of ['work','rest','long','cycle']) {
      const field=$(name), value=values[name]===undefined ? settings[name] : values[name];
      if(!Number.isInteger(value)||value<Number(field.min)||value>Number(field.max)) {
        toast('Укажите целое число от '+field.min+' до '+field.max+'.');
        return false;
      }
      settings[name]=value;
    }
    if(active(t)&&elapsed(t,now)>=settings[t.phase]*minute) {
      toast('Укажите длительность больше уже прошедшего времени.');
      return false;
    }
    db.settings=settings;
    updateDuration(t,true,now);
    save();renderTimer();
    return true;
  }
  function setMinutes(value) {
    return configure({[db.timer.phase]:value});
  }
  function primeAudio(){focusSound.prime()}
  function next(complete) {
    const t = db.timer, focus = t.phase==='work';
    record(t,complete ? t.deadline : Date.now(),complete);
    let count = t.count;
    if (focus && complete) {
      count = Math.min(10, count+1);
    }
    const phase = focus ? (count>=db.settings.cycle ? 'long' : 'rest') : 'work';
    if (t.phase==='long' || (phase==='work' && count>=db.settings.cycle)) count = 0;
    db.timer = fresh(phase, count, t.taskId, t.title);
    save();
    renderTimer();
    if (complete) {
      focusSound.alarm(t.phase);
      toast(focus ? (phase==='long' ? 'Сессия завершена. Время длинного перерыва.' : 'Сессия завершена. Время отдохнуть.') : 'Перерыв окончен. Можно начать новую сессию.');
    }
  }
  function expired() {
    if (!db.timer?.deadline || db.timer.deadline>Date.now()) return false;
    next(true);
    return true;
  }
  function run() {
    primeAudio();
    if (expired()) return;
    const t = db.timer;
    const now = Date.now();
    if (t.deadline) {
      t.left = Math.max(1,Math.min(t.total,t.deadline-now));
      t.deadline = 0;
      t.paused = true;
      t.pausedAt = now;
      updateDuration(t);
    } else {
      t.deadline = now+t.left;
      t.paused = false;
      delete t.pausedAt;
    }
    save();
    renderTimer();
  }
  function resetTimer() {
    if (expired()) return;
    const t = db.timer || fresh();
    record(t);
    db.timer = fresh(t.phase,t.count,t.taskId,t.title);
    save();
    renderTimer();
  }
  function changeTask(id, start) {
    expired();
    const t=db.timer, target=pickTask(id);
    if(id&&!target){toast('Задача больше недоступна');renderTimer();return}
    if(start&&t.phase!=='work'){
      db.timer=fresh('work',t.phase==='long'?0:t.count,id,titleOf(target));
    }else if(t.taskId!==id){
      record(t);
      t.taskId=id;
      t.title=titleOf(target);
    }
    if(start&&!db.timer.deadline)run();
    else {save();renderTimer()}
  }
  function startFocus(id) {
    primeAudio();
    openFocus();
    if (!ready) renderTimer();
    changeTask(String(id ?? ''), true);
    focusView.tab(false);
  }
  function picker(t) {
    const select = $('pick'), current = today();
    const all = tasks().filter(x => !x.done || String(x.id)===t.taskId);
    all.sort((a,b) => Number(b.date===current)-Number(a.date===current) ||
      Number(a.date<current)-Number(b.date<current) || String(a.date).localeCompare(String(b.date)));
    const options = new DocumentFragment(), seen = new Set(['']);
    options.append(new Option('Без задачи',''));
    for (const task of all) {
      const id = String(task.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const title = titleOf(task);
      if (id===t.taskId) t.title = title;
      const d = String(task.date || '').split('-');
      const prefix = task.date===current ? 'Сегодня' : (d.length===3 ? d[2]+'.'+d[1] : '');
      const opt = new Option((prefix ? prefix+' · ' : '')+title, id);
      opt.title = title;
      options.append(opt);
    }
    if (t.taskId && !seen.has(t.taskId)) {
      if (active(t)) options.append(new Option(t.title || 'Задача недоступна',t.taskId));
      else {t.taskId=''; t.title='';}
    }
    select.replaceChildren(options);
    select.value = t.taskId;
    select.title = t.title || 'Задача для фокуса';
  }
  function duration(minutes) {
    const seconds=Math.round(minutes*60);
    if(seconds===0&&minutes>0)return 'меньше секунды';
    const m=Math.floor(seconds/60),s=seconds%60;
    return (m||!s?m+' мин':'')+(m&&s?' ':'')+(s?s+' с':'');
  }
  function history() {
    const records = $('records');
    records.replaceChildren();
    if (!db.log.length) {
      const p = document.createElement('p');
      p.textContent = 'Здесь появится время работы над задачами.';
      records.append(p);
    }
    const fmt = new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'});
    for (const item of [...db.log].reverse()) {
      if (!Number.isFinite(new Date(item?.at).getTime())) continue;
      const line = document.createElement('div'), detail = document.createElement('small');
      line.textContent = item.title || 'Без задачи';
      detail.textContent = fmt.format(new Date(item.at))+' · '+duration(item.minutes);
      line.append(document.createElement('br'),detail);
      records.append(line);
    }
    if (!$('log').open) $('log').showModal();
  }
  function total() {
    lastDay = today();
    const list = db.log.filter(x => Number.isFinite(x?.at) && key(new Date(x.at))===lastDay);
    const minutes = list.reduce((sum,x)=>sum+Number(x.minutes),0);
    const n = list.filter(x=>x.complete!==false).length, plural = n%100>=11 && n%100<=14 ? 'сессий' :
      n%10===1 ? 'сессия' : n%10>=2 && n%10<=4 ? 'сессии' : 'сессий';
    $('total').textContent = 'Сегодня '+n+' '+plural+' · '+duration(minutes);
  }
  function drawClock(t) {
    const ms=state().ms, s=Math.ceil(ms/1000);
    const time=padded(Math.floor(s/60))+':'+padded(s%60);
    const title = t.deadline ? time+' · '+labels[t.phase]+' · Ритм' : 'Ритм';
    if(document.title!==title)document.title=title;
    if ($('clock').textContent!==time || !$('tiny').textContent) {
      $('clock').textContent = time;
      $('clock').style.fontSize = time.length>5 ? '26px' : '';
      $('tiny').textContent = time;
    }
    $('progress').style.strokeDashoffset = String(100*(1-ms/t.total));
    focusView.paintClock();
  }
  function renderTimer() {
    if (!valid(db.timer)) db.timer = fresh();
    if (!Array.isArray(db.log)) db.log=[];
    ready = true;
    if (expired()) return;
    const t = db.timer;
    updateDuration(t);
    $('phase').textContent = labels[t.phase];
    $('run').innerHTML = t.deadline ? icon('pause')+'Пауза' : icon('play')+(t.paused ? 'Продолжить' : t.phase==='work'?'Начать фокус':'Начать отдых');
    $('run').style.paddingInline = t.paused ? '5px' : '';
    const dots = $('dots');
    dots.replaceChildren();
    for (let i=0;i<db.settings.cycle && i<10;i++) {
      const dot = document.createElement('i');
      if (i<t.count) dot.className = 'filled';
      dots.append(dot);
    }
    dots.title = 'Сессий в цикле: '+t.count+' из '+db.settings.cycle;
    picker(t); drawClock(t); total();
    if ($('log').open) history();
    focusView.refresh();
    focusSound.sync();
  }
  for (let i=0;i<60;i++) {
    const mark = document.createElementNS('http://www.w3.org/2000/svg','path');
    mark.setAttribute('d',i%5 ? 'M90 16v2' : 'M90 16v5');
    mark.setAttribute('transform','rotate('+(i*6)+' 90 90)');
    mark.setAttribute('stroke','currentColor');
    mark.setAttribute('opacity',i%5 ? '.25' : '.55');
    $('ticks').append(mark);
  }
  $('run').onclick = run;
  $('reset').onclick = resetTimer;
  function skip(){if(!expired())next(false)}
  $('skip').onclick = skip;
  $('pick').onchange = e => changeTask(e.target.value,false);
  $('history').onclick = $('total').onclick = history;
  function tick() {
    if (!ready || !db.timer || expired()) return;
    if (lastDay!==today()) renderTimer();
    else if (db.timer.deadline) drawClock(db.timer);
  }
  setInterval(tick,250);
  window.addEventListener('focus',tick);
  document.addEventListener('visibilitychange',tick);
  const focusClock={state,toggle:run,stop:resetTimer,skip,configure,setMinutes,taskTotals,select:id=>changeTask(String(id??''),false)};
  return {renderTimer, startFocus, resetTimer,focusClock};
})();
