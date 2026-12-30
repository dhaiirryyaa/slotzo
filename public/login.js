const form=document.querySelector('#login'), submit=form.querySelector('.enter'), noticeBox=form.querySelector('#notice'), secret=form.elements.password
let signupMode=false
async function authRequest(body){
 const response=await fetch('/api/session',body?{method:'POST',headers:{'X-Slotzo':'1','Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Sign-in failed.')
 return data
}
const website=document.body.dataset.website==='true'
const intent=new URLSearchParams(location.search)
const guestBrowse=website&&!ownerLogin&&!intent.has('login')&&!intent.has('invite')
if(website&&!guestBrowse){
 const back=document.querySelector('#partnerEntry')
 back.href='/'
 back.textContent='Back to venues'
 if(ownerLogin)form.querySelector('#introLogin').textContent='Sign in to list your venue or manage your bookings.'
 else if(intent.has('venue')){
   form.querySelector('h1').textContent='Sign in to book'
   form.querySelector('#introLogin').textContent='Review your selected slot after signing in.'
 }
}
function enterSite(player){
 if((player.ownerOnly||player.partner)&&(!website||navigator.userAgent.includes('SlotZoAndroid/')||player.ownerOnly)){
   noticeBox.textContent='Venue accounts are available on slotzo.in in your browser. Use a player account here.'
   document.body.classList.remove('checkingSession')
   document.querySelector('.launchMark')?.remove()
   submit.disabled=false
   if(player.googleClientId)loadGoogle(player.googleClientId)
   return
 }
 if(!player.account&&guestBrowse){
   player={guest:true,account:'guest',username:'Guest'}
   document.body.classList.add('browsing')
 }
 if(!player.account){
   document.querySelector('.launchMark')?.remove()
   document.body.classList.remove('checkingSession')
   if(player.googleClientId)loadGoogle(player.googleClientId)
   return
 }
 window.player=player
 if(document.body.dataset.mobile){
   if(Array.isArray(player.owned))ownerData.seed(player.owned)
   if(!player.partner&&!ownerLogin)directoryData.get().catch(()=>{})
 }
 if(document.body.dataset.mobile&&player.partner)activatePartner()
 form.reset()
 const script=document.createElement('script')
 script.src=document.body.dataset.mobile?'/app.js?v='+currentBuild:document.body.dataset.owner?'/venues.js':'/app.js'
 script.onload=()=>{document.querySelector('.launchMark')?.remove();document.querySelector('#entry').remove();document.body.classList.remove('locked','checkingSession')}
 script.onerror=()=>{document.body.classList.remove('checkingSession');noticeBox.textContent='Could not load the site. Refresh to retry.'}
 document.body.append(script)
}
async function signOut(button){
 button.disabled=true
 try{await authRequest({action:'logout'});location.replace(document.body.dataset.mobile?location.pathname:document.body.dataset.owner?'/owners.html':'/')}
 catch{button.disabled=false;button.textContent='Retry sign out'}
}
form.querySelector('#reveal').onclick=e=>{
 secret.type=secret.type==='text'?'password':'text'
 e.target.textContent=secret.type==='text'?'Hide':'Show'
}
const initialTitle=form.querySelector('h1').textContent, initialIntro=form.querySelector('#introLogin').textContent
form.querySelector('#switchMode').onclick=e=>{
 signupMode=!signupMode
 noticeBox.textContent=''
 form.querySelector('h1').textContent=signupMode?'Create account':initialTitle
 form.querySelector('#introLogin').textContent=signupMode?'Choose a username with 3–24 letters, numbers or underscores. Save your password for future visits.':initialIntro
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
;(window.startSession ? window.startSession.then(result=>result||authRequest()) : authRequest()).then(enterSite).catch(()=>{if(guestBrowse)return enterSite({});document.body.classList.remove('checkingSession');noticeBox.textContent='Unable to check your session. Please try signing in.'}).finally(()=>submit.disabled=false)

function loadGoogle(clientId){
 if(document.body.classList.contains('androidShell')){
  const button=document.createElement('a')
  button.className='chip wideBtn'
  button.style.cssText='display:block;text-align:center;margin-bottom:16px'
  button.href='slotzo://google/player'
  button.textContent='Continue with Google'

  form.querySelector('label').before(button)
  return
 }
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

;(function(){
  const resetToken=new URLSearchParams(location.search).get("reset");
  if(resetToken&&/^[a-f0-9]{48}$/.test(resetToken)&&form){
    form.innerHTML="<h1>Set new password</h1><p>Enter a new password (8+ characters).</p><label>New password<input required type=\"password\" name=\"newpass\" minlength=\"8\" maxlength=\"100\"></label><div role=\"alert\" id=\"notice\"></div><button class=\"enter\">Save new password</button>";
    form.onsubmit=async e=>{
      e.preventDefault();
      const box=form.querySelector("#notice");
      try{
        await authRequest({action:"confirmReset",token:resetToken,password:form.elements.newpass.value});
        box.style.color="#166534"; box.textContent="Password updated! Redirecting to sign in…";
        setTimeout(()=>location.replace(location.pathname),1200);
      }catch(err){box.textContent=err.message}
    };
    return;
  }
  const sw=form?.querySelector(".switch");
  if(sw&&!form.querySelector("#forgotPwdBtn")){
    const b=document.createElement("button");
    b.type="button"; b.id="forgotPwdBtn";
    b.style.cssText="display:block;margin:10px auto 0;font-size:13px;text-decoration:underline;color:#475569";
    b.textContent="Forgot password?";
    b.onclick=async()=>{
      const u=(form.elements.username?.value||"").trim().toLowerCase();
      if(!u){noticeBox.textContent="Enter your username above, then tap Forgot password?";return}
      noticeBox.textContent="Sending reset link…";
      try{const r=await authRequest({action:"requestReset",username:u});noticeBox.style.color="#166534";noticeBox.textContent=r.message||"Check your email."}
      catch(err){noticeBox.style.color="";noticeBox.textContent=err.message}
    };
    sw.after(b);
  }
})();
