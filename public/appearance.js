// Read before sign-in so the login screen and player pages use the same palette.
window.appAppearance=(()=>{
  const key='slotzo:appearance';
  let dark=true;
  try{ dark=localStorage.getItem(key)!=='light' }catch{}
  function apply(){
    document.body.classList.toggle('dark',dark);
    document.querySelector('meta[name="theme-color"]').content=dark?'#08090b':'#f6f8ff';
    document.querySelectorAll('[data-palette]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.palette==='dark')===dark)));
    const login=document.getElementById('loginTheme');
    if(login)login.textContent=dark?'☀ Light mode':'☾ Neon mode';
  }
  function choose(value){
    dark=value==='dark';
    try{localStorage.setItem(key,value)}catch{}
    apply();
  }
  function controls(){
    return '<div class="palette" role="group" aria-label="Appearance">'+
      ['dark','light'].map((value,i)=>`<button type="button" data-palette="${value}" aria-pressed="${dark===(i===0)}" onclick="appAppearance.choose(this.dataset.palette)">${i?'☀ Light':'☾ Neon black'}</button>`).join('')+'</div>';
  }
  apply();
  document.addEventListener('DOMContentLoaded',apply);
  return {choose,controls,get dark(){return dark},switchMode:()=>choose(dark?'light':'dark')};
})();
