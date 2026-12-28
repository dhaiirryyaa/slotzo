const form=document.querySelector('#login'), submit=form.querySelector('.enter'), noticeBox=form.querySelector('#notice'), secret=form.elements.password
let signupMode=false
let installPrompt
window.slotzoInstall=async()=>{
 if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return true}
 alert(/iphone|ipad|ipod/i.test(navigator.userAgent)?'Tap Share, then Add to Home Screen.':'Open your browser menu and choose Install app or Add to Home screen.')
 return false
}
window.addEventListener('beforeinstallprompt', event => {
 event.preventDefault(); installPrompt=event
 const button=document.createElement('button'); button.type='button'; button.className='installApp'; button.textContent='＋ Install Slotzo';
 button.onclick=async()=>{button.disabled=true;await window.slotzoInstall();button.remove()}
 form.append(button)
})
async function authRequest(body){
 const response=await fetch('/api/session',body?{method:'POST',headers:{'X-Slotzo':'1','Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Sign-in failed.')
 return data
}
function enterSite(player){
 if(!player.account){
   if(player.googleClientId)loadGoogle(player.googleClientId)
   return
 }
 window.player=player
 form.reset()
 const script=document.createElement('script')
 script.src='/app.js'
 script.onload=()=>{document.querySelector('#entry').remove();document.body.classList.remove('locked')}
 script.onerror=()=>noticeBox.textContent='Could not load the site. Refresh to retry.'
 document.body.append(script)
}
async function signOut(button){
 button.disabled=true
 try{await authRequest({action:'logout'});location.replace('/')}
 catch{button.disabled=false;button.textContent='Retry sign out'}
}
form.querySelector('#reveal').onclick=e=>{
 secret.type=secret.type==='text'?'password':'text'
 e.target.textContent=secret.type==='text'?'Hide':'Show'
}
form.querySelector('#switchMode').onclick=e=>{
 signupMode=!signupMode
 noticeBox.textContent=''
 form.querySelector('h1').textContent=signupMode?'Create account':'Welcome back'
 form.querySelector('#introLogin').textContent=signupMode?'Choose a username with 3–24 letters, numbers or underscores. Save your password for future visits.':'Sign in to explore venues and manage bookings.'
 secret.autocomplete=signupMode?'new-password':'current-password'
 secret.value=''
 submit.textContent=signupMode?'Create account':'Sign in'
 form.querySelector('.switch span').textContent=signupMode?'Already a member?':'New to SlotZo?'
 e.target.textContent=signupMode?'Sign in':'Create account'
}
form.onsubmit=async e=>{
 e.preventDefault()
 if(submit.disabled)return
 submit.disabled=true
 noticeBox.textContent=''
 try{enterSite(await authRequest({action:signupMode?'signup':'login',username:form.elements.username.value.toLowerCase(),password:secret.value}))}
 catch(err){noticeBox.textContent=err.message;submit.disabled=false}
}
authRequest().then(enterSite).catch(()=>noticeBox.textContent='Unable to check your session. Please try signing in.').finally(()=>submit.disabled=false)

function loadGoogle(clientId){
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.async=true
 script.onload=()=>{
   if(!form.isConnected || !window.google?.accounts)return
   const block=document.createElement('div')
   block.innerHTML='<div id="googleButton"></div><div class="orLogin">or use your username</div>'
   form.querySelector('label').before(block)
   google.accounts.id.initialize({client_id:clientId,auto_select:false,callback:async({credential})=>{
     if(submit.disabled)return
     submit.disabled=true
     noticeBox.textContent=''
     try{enterSite(await authRequest({action:'google',credential}))}
     catch(e){noticeBox.textContent=e.message;submit.disabled=false}
   }})
   google.accounts.id.renderButton(block.firstChild,{theme:'outline',size:'large',text:'continue_with',shape:'pill',width:Math.min(394,form.clientWidth)})
 }
 document.head.append(script)
}
