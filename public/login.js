const form=document.querySelector('#login'), submit=form.querySelector('.enter'), noticeBox=form.querySelector('#notice'), secret=form.elements.password
let signupMode=false
async function authRequest(body){
 const response=await fetch('/api/session',body?{method:'POST',headers:{'X-Slotzo':'1','Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Sign-in failed.')
 return data
}
function enterSite(player){
 if(!player.account)return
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
