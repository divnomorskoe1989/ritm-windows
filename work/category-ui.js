/* Синхронизация палитры с существующим полем цвета и формой категории. */
(()=>{
  const dialog=$('cat'), palette=$('colors'), color=$('color');
  const names=['Бирюзовый','Зелёный','Синий','Индиго','Фиолетовый','Розовый','Красный','Оранжевый','Жёлтый','Серый'];
  function preview(){
    dialog.style.setProperty('--sample',color.value);
    $('catHex').textContent=color.value.toUpperCase();
    for(const button of palette.children){
      button.setAttribute('aria-pressed',String(button.title===color.value));
    }
  }
  new MutationObserver(()=>{
    if(!dialog.open)return;
    $('catTitle').textContent=$('catName').value?'Изменить категорию':'Новая категория';
    Array.from(palette.children).forEach((b,i)=>b.setAttribute('aria-label',names[i]||b.title));
    preview();
  }).observe(dialog,{attributeFilter:['open']});
  color.addEventListener('input',preview);
  color.addEventListener('change',preview);
  dialog.addEventListener('click',event=>{
    if(palette.contains(event.target))preview();
    if(event.target.closest('#dropCat')&&$('ask').open){
      const confirm=$('yes'),caption=confirm.textContent;
      confirm.textContent='Удалить';
      $('ask').addEventListener('close',()=>{confirm.textContent=caption},{once:true});
    }
  });
})();
