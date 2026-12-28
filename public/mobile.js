const androidShell=navigator.userAgent.includes('SlotZoAndroid/')
if(androidShell)document.body.classList.add('androidShell')
let ownerLogin=new URLSearchParams(location.search).get('owner')==='1', mobileSaved=false, mobileIndex=0, generation=0, refreshTimer
window.slotzoBack=()=>{
 const dialog=document.querySelector('dialog[open]')
 if(dialog){dialog.close();return true}
 if(window.player&&mobileIndex!==0){mobileTab(0);return true}
 return false
}
const currentBuild=document.querySelector('meta[name=slotzo-build]').content
async function checkInterface(){
 if(document.hidden||currentBuild==='development')return
 try{
  const response=await fetch('/mobile-version.json',{cache:'no-store'})
  if(!response.ok)return
  const {build}=await response.json()
  if(!build||build===currentBuild||document.hidden)return
  if(document.querySelector('dialog[open],.ownerForm,main input:focus,main select:focus,#login .enter:disabled'))return
  if(!window.player&&[...document.querySelectorAll('#login input')].some(input=>input.value))return
  if(window.player)sessionStorage.setItem('resumeTab',String(mobileIndex))
  location.reload()
 }catch{}
}
setInterval(checkInterface,60000)
document.addEventListener('visibilitychange',checkInterface)
const roleSwitch=document.querySelector('#roleSwitch')
roleSwitch.onclick=()=>{
 ownerLogin=!ownerLogin
 document.querySelector('#city').textContent=ownerLogin?'Venue owner':'Bengaluru'
 document.querySelector('.pitch').innerHTML=ownerLogin?'<div>Your venue.<br><span>Your business.</span></div>':'<div>Find your court.<br><span>Play your game.</span></div>'
 roleSwitch.textContent=ownerLogin?'Player login':'Venue owner login'
 if(!signupMode)document.querySelector('#welcome').textContent=ownerLogin?'Venue owner login':'Welcome back'
}
function mobileTab(i){
 const restored=sessionStorage.getItem('resumeTab')
 sessionStorage.removeItem('resumeTab')
 if(restored&&/^[0-4]$/.test(restored))i=Number(restored)
 mobileIndex=i
 clearTimeout(refreshTimer)
 generation++
 root.scrollTop=0
 document.querySelector('nav').innerHTML=['Home','Venues','Bookings','Owner','Profile'].map((title,n)=>btn(icon(['house','map','calendar-days','store','user-round'][n])+title,'mobileTab('+n+')',n===i?'active':'')).join('')
 root.innerHTML=''
 if(i===0)mobileHome()
 if(i===1||i===3)mobileDirectory(i===3)
 if(i===2)mobileBookings(false)
 if(i===4)root.innerHTML='<h2>My account</h2><p>@'+safe(player.username)+'</p>'+btn('Manage my venues','mobileTab(3)','chip wideBtn')+(androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+btn('Sign out','signOut(this)','cta')+'<p>Changes use your live SlotZo account.</p><a href="/account.html">Request account deletion</a>'
 paint()
}
function mobileHome(){
 root.innerHTML='<div class="search">'+icon('search')+'<input type="search" placeholder="Search sports, venues or areas" aria-label="Search venues"></div><div id="promoHero"><div class="hero"><h1>Find your court.<br><em>Play your game.</em></h1></div>'+btn('Explore owner-listed venues →','mobileTab(1)','cta')+'</div><h2 style="margin:14px 0 8px">Games by sport</h2><div class="sports">'+images.map((image,i)=>btn('<img src="icons/'+image+'.png" alt="">'+sports[i],'filterSport('+i+')','')).join('')+'</div><div id="feed"></div>'
 root.querySelector('input').oninput=mobileFeed
 mobileFeed()
}
function filterSport(i){
 const input=root.querySelector('input')
 input.value=input.value===sports[i]?'':sports[i]
 mobileFeed()
}
function mobileFeed(){
 const term=root.querySelector('input').value.toLowerCase().trim()
 root.querySelector('#promoHero').style.display=term||mobileSaved?'none':'block'
 root.querySelectorAll('.sports button').forEach((b,i)=>b.classList.toggle('selected',sports[i].toLowerCase()===term))
 const list=venues.filter(v=>(!mobileSaved||db.liked.includes(v.id))&&[v.name,v.s,v.area].join(' ').toLowerCase().includes(term))
 root.querySelector('#feed').innerHTML=row(mobileSaved?'Saved venues':'Demo venues',btn(mobileSaved?'Show all':'♡ Saved','mobileSaved=!mobileSaved;mobileFeed()','more'))+cards(list)+btn('Demo bookings','historyView()','chip wideBtn')
 paint()
}
async function mobileApi(path,data){
 const response=await fetch('/api/venues'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify(data)}:{cache:'no-store'})
 if(response.status===401)location.reload()
 if(!response.ok)throw Error(response.status===409?'Slot changed or unavailable. Refresh and try again.':'Could not load or update venues. Please retry.')
 return response.json()
}
async function mobileDirectory(owner){
 const key=generation
 root.innerHTML='<h2>'+(owner?'Owner dashboard':'Listed venues')+'</h2>'+(owner?btn('Upcoming bookings','mobileBookings(true)','cta')+btn('＋ New venue','editVenue()','chip wideBtn'):'<p>Owner listings · Verify details before visiting.</p>')+'<section>Loading venues…</section>'
 try{
  const data=await mobileApi(owner?'':'?view=directory')
  if(key!==generation||!root.querySelector('section'))return
  listings=data
  root.querySelector('section').innerHTML=data.map((v,i)=>'<article class="panel"><h3>'+safe(v.name)+'</h3><p>'+safe(v.sport)+' · '+safe(v.area)+'<br>₹'+v.price+' / hour '+(owner?(v.published?'· Published':'· Draft'):'')+'</p>'+btn(owner?'Manage slots':'See availability','mobileSchedule('+i+')','cta')+(owner?btn('Edit listing','editVenue('+i+')','chip wideBtn'):'')+'</article>').join('')||'<p>No venues yet.</p>'
 }catch(e){if(key===generation)root.innerHTML=safe(e.message)}
}
function watchMobile(path,draw){
 const key=++generation
 clearTimeout(refreshTimer)
 async function update(){
  if(key!==generation)return
  if(!document.hidden)try{
   const data=await mobileApi('?view=calendar&'+path)
   if(key===generation)root.querySelector('#stream').innerHTML=draw(data)||'<p>Nothing scheduled yet.</p>'
  }catch(e){if(key===generation)root.querySelector('#stream').textContent=e.message}
  if(key===generation)refreshTimer=setTimeout(update,5000)
 }
 update()
}
function mobileBookings(owner){
 root.innerHTML='<h2>'+(owner?'Venue bookings':'My reservations')+'</h2>'+btn(owner?'Owner dashboard':'Listed venues','mobileTab('+(owner?3:1)+')','chip wideBtn')+'<small>IST · Refreshes every 5 seconds</small><div id="stream">Loading…</div>'
 watchMobile('mode='+(owner?'owner':'mine'),rows=>rows.map(b=>'<article class="panel"><h3>'+safe(b.name)+'</h3><p>'+b.day+' · '+b.hour+':00 IST<br>₹'+b.amount+' · Unpaid '+(owner?'· @'+safe(b.guest):'')+'</p>'+(owner?'':btn('Cancel reservation',`mobileChange("cancel","${b.venue}","${b.day}",${b.hour})`.replaceAll('"',"'")) )+'</article>').join(''))
}
function mobileSchedule(index,date=day()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return
 const v=listings[index],owner=mobileIndex===3
 root.innerHTML='<h2>'+safe(v.name)+'</h2><p>'+safe(v.address)+' · '+safe(v.phone)+'<br>'+safe(v.hours)+' · ₹'+v.price+' / hour</p><label>Date (IST)<input type="date" min="'+day()+'" max="'+day(365)+'" value="'+date+'"></label>'+(owner?'<label>Open a one-hour slot<select>'+Array.from({length:24},(_,h)=>'<option value="'+h+'">'+h+':00</option>').join('')+'</select></label><button class="cta" id="openHour">Open slot</button>':'')+'<small>Updates every 5 seconds</small><div id="stream">Loading…</div>'
 root.querySelector('input').onchange=e=>{if(e.target.value&&e.target.validity.valid)mobileSchedule(index,e.target.value)}
 if(owner)root.querySelector('#openHour').onclick=()=>mobileChange('open',v.id,date,+root.querySelector('select').value,v.price,index)
 watchMobile('venue='+v.id+'&day='+date,rows=>rows.filter(b=>future(date,String(b.hour).padStart(2,'0')+':00')).map(b=>b.booked?'<p>'+b.hour+':00 · '+(owner?'Booked by @'+safe(b.guest):b.mine?'Reserved by you':'Booked')+'</p>':btn((owner?'Close ':'Reserve ')+b.hour+':00',`mobileChange('${owner?'close':'book'}','${v.id}','${date}',${b.hour},${v.price},${index})`,'chip wideBtn')).join(''))
}
async function mobileChange(action,venue,date,hour,price,index){
 if(!future(date,String(hour).padStart(2,'0')+':00'))return alert('Choose a future hour.')
 if(!confirm(action.toUpperCase()+' · '+date+' at '+hour+':00 IST? This changes live availability.'+(action==='book'?' ₹'+price+' · Unpaid. Your username will be shared with the owner.':'')))return
 const key=generation
 try{await mobileApi('?view=calendar',{action,venue,day:date,hour,price})}catch(e){alert(e.message)}
 if(key===generation)action==='cancel'?mobileBookings(false):mobileSchedule(index,date)
}
