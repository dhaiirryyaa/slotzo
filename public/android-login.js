const challenge=location.hash.slice(1)
const message=document.querySelector('p'), choice=document.querySelector('#choice')
async function complete({credential}){
 choice.hidden=true
 choice.style.display='none'
 message.textContent='Verifying your account…'
 try{
  const res=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify({action:'mobileGoogle',credential,challenge})})
  const {code,error}=await res.json()
  if(!res.ok||!/^[a-f0-9]{64}$/.test(code))throw Error(error||'Sign-in failed.')
  const back=document.querySelector('#back')
  back.href=(location.search==='?partner=1'?'slotzopartner':'slotzo')+'://signin?code='+code
  back.hidden=false
  message.textContent='Tap below within two minutes to finish signing in on this phone.'
 }catch(err){message.textContent=err.message+' Return to the app and try again.'}
}
async function start(){
 if(!/^[a-f0-9]{64}$/.test(challenge))throw Error('Start Google sign-in from the SlotZo Android app.')
 const {googleClientId}=await (await fetch('/api/session?android=1')).json()
 if(!googleClientId)throw Error('Google sign-in is unavailable.')
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.onerror=()=>message.textContent='Could not load Google. Check your connection and reload.'
 script.onload=()=>{
  google.accounts.id.initialize({client_id:googleClientId,nonce:challenge,callback:complete,auto_select:false})
  google.accounts.id.renderButton(choice,{theme:'outline',shape:'pill',size:'large',text:'continue_with'})
  message.textContent='Choose the Google account to use in the Android app.'
 }
 document.head.append(script)
}
start().catch(e=>message.textContent=e.message)
