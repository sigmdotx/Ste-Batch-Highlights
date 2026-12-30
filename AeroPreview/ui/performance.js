'use strict';
const visualPreferences=(()=>{
  const key='steam-highlights.visual.v1';
  const validCover=value=>['dynamic','fixed','steam'].includes(value)?value:'dynamic';
  let saved;
  try {saved=JSON.parse(localStorage.getItem(key));} catch {/* Usar los valores iniciales. */}
  let enabled=saved?.performance===true;
  let preferred=validCover(saved?.cover);
  const cover=()=>enabled?'steam':preferred;

  function syncMotion(){
    const root=document.documentElement;
    root.toggleAttribute('data-performance',enabled);
    root.toggleAttribute('data-background',enabled&&(document.hidden||!document.hasFocus()));
  }
  document.addEventListener('visibilitychange',syncMotion);
  window.addEventListener('blur',syncMotion);
  window.addEventListener('focus',syncMotion);
  syncMotion();

  function save(performance,selection){
    const previous=cover();
    const next={performance,cover:validCover(selection)};
    localStorage.setItem(key,JSON.stringify(next));
    enabled=next.performance;
    preferred=next.cover;
    syncMotion();
    return previous!==cover();
  }

  return {cover,save,get enabled(){return enabled;},get preferred(){return preferred;}};
})();
