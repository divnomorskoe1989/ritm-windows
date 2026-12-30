// All audio stays inside Web Audio. No files, microphone, system volume changes or network.
const focusSound=(()=>{
  const ambient={off:'Тишина',rain:'Дождь',city:'Город',hang:'Ханг',surf:'Прибой'};
  const alarms={off:'Без сигнала',gong:'Гонг',bell:'Колокольчик',click:'Щелчок'};
  const durations={rain:'3:00',city:'2:52',hang:'2:45',surf:'3:00'};
  const symbols={
    off:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
    rain:'M6 14a4 4 0 0 1-.7-7.9 6.5 6.5 0 0 1 12.1 1 3.5 3.5 0 0 1 .6 6.9M8 16l-1 3m6-3-1.6 5M18 16l-1 3',
    hang:'M2 14c1-5 5-7 10-7s9 2 10 7H2zm1 0q1 5 9 5t9-5M9 7q.5-2 3-2t3 2M7 11h1m3-1h2m3 1h1',
    city:'M2 21h20M4 21V9h5m0 12V3h8v18m0-10h4v10M12 7h2m-2 4h2m-2 4h2',
    surf:'M2 8q2-3 5 0t5 0t5 0t5 0M2 13q2-3 5 0t5 0t5 0t5 0M2 18q2-3 5 0t5 0t5 0t5 0',
    gong:'M2 4h20M5 4v17m14 0V4m-7 0v3M12 7a6 6 0 1 0 .01 0M12 13h.05',
    bell:'M4 17h16l-2-3v-4a6 6 0 0 0-12 0v4zM10 20q2 2 4 0M12 2v2',
    click:'M12 12l8 3-4 1 3 4-2 1-3-4-1 4zM12 3v4m-7-2 3 3m-6 4h4m-1 7 3-3m11-11-3 3'
  };
  const dialog=document.createElement('dialog');
  dialog.id='fsDialog';
  dialog.setAttribute('aria-labelledby','fsTitle');
  function group(kind,label,options) {
    const key=kind.toLowerCase();
    return `<fieldset><legend>${label}</legend><div class="fsOptions">${Object.entries(options)
      .map(([id,name])=>`<button type="button" data-${key}="${id}" aria-pressed="false">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[id]}"/></svg>${name}</button>`).join('')}</div>
      <div class="row fsLevel"><button type="button" id="fs${kind}Preview" aria-pressed="false"></button>
      <input type="range" min="0" max="100" step="1" id="fs${kind}Volume" aria-label="Громкость · ${label}">
      <output for="fs${kind}Volume" id="fs${kind}Value"></output></div></fieldset>`;
  }
  dialog.innerHTML=`<form>
    <div class="row"><h2 id="fsTitle">Звуки Помодоро</h2><button class="icon push" type="button" id="fsClose" aria-label="Закрыть">${icon('x')}</button></div>
    <div class="fsModes" role="group" aria-label="Этап таймера"><button type="button" id="fsWork">Фокус</button><button type="button" id="fsRest">Перерыв</button></div>
    ${group('Ambient','Фоновый звук',ambient)}
    ${group('Alarm','Сигнал в конце этапа',alarms)}
    <div role="status" id="fsError" hidden></div>
    <div class="row actions"><button class="push" id="fsCancel" type="button">Отмена</button><button class="primary" id="fsSave" type="submit">Сохранить</button></div>
  </form>`;
  dialog.querySelector('legend').insertAdjacentHTML('beforeend','<span id="fsSpan"></span>');
  document.body.append(dialog);
  const gainValue=vol=>(vol/100)**1.5;
  const volume=(v,fallback)=>Number.isInteger(v)&&v>=0&&v<=100?v:fallback;
  function prefs(phase=db.timer?.phase){
    const s=db.settings,rest=phase==='rest'||phase==='long';
    const bg=rest?s.restAmbient:s.focusAmbient, signal=rest?s.restAlarm:s.focusAlarm;
    const fallback=rest?'bell':'gong';
    return {
      ambient:bg==='street'?'hang':Object.hasOwn(ambient,bg)?bg:'off',
      alarm:!s.sound?'off':s.focusAlarm==='off'&&s.restAlarm==='off'?fallback:Object.hasOwn(alarms,signal)?signal:fallback,
      ambientVolume:volume(rest?s.restAmbientVolume:s.ambientVolume,32),
      alarmVolume:volume(rest?s.restAlarmVolume:s.alarmVolume,55)
    };
  }

  // Decode only the selected sound, keeping a single cached buffer.
  const recordings=/*RECORDINGS*/{};
  const tau=Math.PI*2,noise=()=>2*Math.random()-1;
  let cached;
  function scene(ctx,name){
    if(cached?.name!==name)cached={name,buffer:prepare(ctx,name)};
    return cached.buffer;
  }
  async function prepare(ctx,name){
    if(Object.hasOwn(recordings,name)){
      const encoded=recordings[name];
      const data=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
      return new OfflineAudioContext(2,1,32000).decodeAudioData(data.buffer);
    }
    const rate=24000,n=rate*180,buffer=ctx.createBuffer(2,n,rate),out=[];
    const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
    for(let c=0;c<2;c++){
      const a=new Float32Array(n+rate);
      let hiss=0,body=0,low=0,level=1;
      for(let i=0;i<a.length;i++){
        if(i%524288===0)await yieldUI();
        const x=noise();
        hiss+=.60*(x-hiss);body+=.105*(x-body);low+=.015*(x-low);
        if(i%128===0){
          const t=i/rate+c*.075;
          level=name==='surf' ? .24+.67*(.5+.5*Math.sin(.83*t+.56*Math.sin(.38*t)))**1.8+.15*Math.sin(1.7*t)**2
            :.88+.09*Math.sin(.47*t)+.06*Math.sin(1.41*t);
        }
        a[i]=level*(name==='rain' ? .19*hiss+.18*body+.11*low : .14*hiss+.55*body+.76*low);
      }
      out.push(a);
    }
    if(name==='rain'){
      // Short, independently panned impacts with an upward pitch bend.
      let nextYield=0;
      for(let i=0;i<n+rate-2400;i+=80+Math.floor(Math.random()*840)){
        if(i>=nextYield){await yieldUI();nextYield=i+300000}
        const pan=Math.random(),speed=tau*(510+Math.random()*2400)/rate;
        const decay=.993+.0058*Math.random();
        let amp=.024+.18*Math.random()**4,phase=0;
        for(let j=0;j<2400&&amp>.0001;j++){
          phase+=speed*(1+j*.00024);
          const v=amp*(Math.sin(phase)+.28*noise())*Math.min(1,j/16);
          out[0][i+j]+=v*(1-pan);out[1][i+j]+=v*pan;amp*=decay;
        }
      }
    }
    out.forEach((a,c)=>{
      for(let i=0;i<rate;i++){
        const f=i/rate;
        a[i]=(a[i]*f+a[n+i]*(1-f))/Math.sqrt(f*f+(1-f)*(1-f));
      }
      buffer.getChannelData(c).set(a.subarray(0,n));
    });
    return buffer;
  }
  // A single struck object per cue, modelled with inharmonic decaying resonances.
  function strike(ctx,name){
    const rate=44100,sec=name==='gong'?3.8:name==='bell'?2.15:.115;
    const b=ctx.createBuffer(1,Math.ceil(rate*sec),rate),a=b.getChannelData(0);
    const partials=name==='gong'?[[231,.29,.94],[232.4,.15,.78],[359,.14,.68],[537,.1,.61],[819,.075,.46],[1219,.05,.22],[1915,.035,.15]]
      :name==='bell'?[[857,.28,.46],[861,.125,.4],[1849,.12,.32],[2923,.075,.19],[4154,.04,.14]]
      :[[724,.32,.024],[1363,.18,.013],[2356,.08,.008]];
    for(const [hz,amp,decay] of partials){
      let v=amp;
      const k=Math.exp(-1/(rate*decay)),step=tau*hz/rate;
      for(let i=0;i<a.length&&v>.00001;i++,v*=k)a[i]+=Math.sin(step*i)*v;
    }
    const attack=name==='gong' ? .024 : name==='bell' ? .004 : .0008;
    for(let i=0;i<a.length;i++){
      if(i<rate*.06)a[i]+=noise()*(name==='click' ? .32 : .07)*Math.exp(-i/(rate*.008));
      a[i]*=Math.min(1,i/(rate*attack),(a.length-i)/(rate*.032));
    }
    return b;
  }

  let ctx,bg,preview,cue,draft,stages,previewKind='';
  function prime(){
    try{
      if(!ctx||ctx.state==='closed')ctx=new AudioContext();
      if(ctx.state!=='running')ctx.resume().catch(()=>{});
      return ctx;
    }catch{return null}
  }
  function play(name,vol,background,onend){
    const audio=ctx,source=audio.createBufferSource(),gain=audio.createGain();
    let stopped=false,started=false;
    const track={name,
      volume(v){
        vol=v;
        if(!started||stopped)return;
        gain.gain.cancelAndHoldAtTime(audio.currentTime);
        gain.gain.setTargetAtTime(gainValue(v),audio.currentTime,.025);
      },
      stop(){
        if(stopped)return;
        stopped=true;
        if(!started)return;
        gain.gain.cancelAndHoldAtTime(audio.currentTime);
        gain.gain.linearRampToValueAtTime(0,audio.currentTime+.045);
        source.stop(audio.currentTime+.05);
      }
    };
    function start(buffer){
      // A pause, cancelled preview or phase change may precede decoding.
      if(stopped)return;
      const loop=background&&!onend,t=db.timer;
      if(loop&&!(t?.deadline>Date.now()))return;
      source.buffer=buffer;
      source.loop=loop;
      source.connect(gain);gain.connect(audio.destination);
      source.onended=()=>{source.disconnect();gain.disconnect();onend?.(track)};
      const now=audio.currentTime;
      gain.gain.setValueAtTime(background?0:gainValue(vol),now);
      if(background)gain.gain.linearRampToValueAtTime(gainValue(vol),now+.18);
      const elapsed=loop?Math.max(0,t.total-(t.deadline-Date.now()))/1000:0;
      source.start(now,elapsed%buffer.duration);
      started=true;
    }
    if(!background)start(strike(audio,name));
    else scene(audio,name).then(start).catch(()=>{
      if(stopped)return;
      if(cached?.name===name)cached=null;
      const msg='Не удалось воспроизвести фон «'+ambient[name]+'». Выберите другой звук.';
      if(dialog.open){$('fsError').textContent=msg;$('fsError').hidden=false}
      else toast(msg);
      onend?.(track);
    });
    return track;
  }
  function sync(){
    const s=prefs(),t=db.timer;
    const running=t?.deadline>Date.now(),active=running&&s.ambient!=='off'&&s.ambientVolume>0;
    // A resumed countdown may be restored with no ambience and no new button press.
    if(running&&s.alarm!=='off'&&s.alarmVolume)prime();
    if(bg&&(!active||bg.name!==s.ambient)){bg.stop();bg=null}
    if(active&&!bg&&!preview&&prime())bg=play(s.ambient,s.ambientVolume,true);
    bg?.volume(preview?0:s.ambientVolume);
    $('fcSound').classList.toggle('fsOn',!!bg);
    $('fcSound').title='Звуки Помодоро · '+ambient[s.ambient]+' · '+alarms[s.alarm];
  }
  function alarm(phase){
    endPreview();
    const s=prefs(phase);
    if(s.alarm==='off'||!s.alarmVolume)return;
    try{
      if(!prime()||ctx.state!=='running'){bridge?.postMessage('alarm');return}
      cue?.stop();
      cue=play(s.alarm,s.alarmVolume,false,track=>{if(cue===track)cue=null});
      bridge?.postMessage('flash');
    }catch{bridge?.postMessage('alarm')}
  }
  function draw(){
    const duration=durations[draft.ambient];
    $('fsSpan').textContent=duration?' · '+duration+' до повтора':'';

    $('fsWork').setAttribute('aria-pressed',draft===stages.work);
    $('fsRest').setAttribute('aria-pressed',draft===stages.rest);
    for(const kind of ['Ambient','Alarm']){
      const key=kind.toLowerCase(),disabled=draft[key]==='off',playing=previewKind===kind;
      const level=$('fs'+kind+'Volume'),button=$('fs'+kind+'Preview');
      dialog.querySelectorAll('[data-'+key+']').forEach(el=>el.setAttribute('aria-pressed',el.dataset[key]===draft[key]));
      level.value=draft[key+'Volume'];level.disabled=disabled;
      $('fs'+kind+'Value').value=level.value+'%';
      button.disabled=disabled||!+level.value;
      button.setAttribute('aria-pressed',playing);
      button.innerHTML=playing?icon('pause')+'Стоп':icon('play')+'Слушать';
    }
  }
  function endPreview(){
    if(!preview)return;
    preview.stop();preview=null;previewKind='';sync();draw();
  }
  for(const kind of ['Ambient','Alarm']){
    const key=kind.toLowerCase();
    dialog.querySelectorAll('[data-'+key+']').forEach(el=>el.onclick=()=>{
      endPreview();$('fsError').hidden=true;draft[key]=el.dataset[key];draw();
    });
    $('fs'+kind+'Volume').oninput=e=>{
      const v=draft[key+'Volume']=+e.target.value;
      if(previewKind===kind){if(v)preview.volume(v);else endPreview()}
      draw();
    };
    $('fs'+kind+'Preview').onclick=()=>{
      const stop=previewKind===kind;
      endPreview();if(stop)return;
      $('fsError').hidden=true;
      if(!prime()){
        $('fsError').textContent='Не удалось включить звук. Проверьте устройство вывода.';
        $('fsError').hidden=false;return;
      }
      cue?.stop();cue=null;
      previewKind=kind;
      preview=play(draft[key],draft[key+'Volume'],kind==='Ambient',track=>{
        if(preview!==track)return;
        preview=null;previewKind='';sync();draw();
      });
      sync();draw();
    };
  }
  $('fcSound').onclick=()=>{
    stages={work:prefs('work'),rest:prefs('rest')};
    draft=db.timer?.phase==='work'?stages.work:stages.rest;
    $('fsError').hidden=true;draw();dialog.showModal();
  };
  $('fsWork').onclick=()=>{endPreview();draft=stages.work;draw()};
  $('fsRest').onclick=()=>{endPreview();draft=stages.rest;draw()};
  $('fsCancel').onclick=$('fsClose').onclick=()=>dialog.close();
  dialog.onclose=endPreview;
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const before={...db.settings},{work,rest}=stages;
    Object.assign(db.settings,{focusAmbient:work.ambient,focusAlarm:work.alarm,
      ambientVolume:work.ambientVolume,alarmVolume:work.alarmVolume,
      restAmbient:rest.ambient,restAlarm:rest.alarm,
      restAmbientVolume:rest.ambientVolume,restAlarmVolume:rest.alarmVolume,
      sound:work.alarm!=='off'||rest.alarm!=='off'});
    if(!save()){
      db.settings=before;
      $('fsError').textContent='Не удалось сохранить параметры звука.';
      $('fsError').hidden=false;return;
    }
    prime();endPreview();dialog.close();sync();
  };
  document.addEventListener('pointerdown',()=>{if(ctx?.state==='suspended')prime()},true);
  document.addEventListener('keydown',()=>{if(ctx?.state==='suspended')prime()},true);
  return {prime,sync,alarm};
})();
