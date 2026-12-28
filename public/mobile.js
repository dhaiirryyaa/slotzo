const androidShell=navigator.userAgent.includes('SlotZoAndroid/')
if(androidShell)document.body.classList.add('androidShell')
const playerPath=location.pathname==='/mobile.html'?'/mobile.html':'/'
const ownerLogin=new URLSearchParams(location.search).get('owner')==='1'
if(ownerLogin){
 const city=document.querySelector('#city')
 if(city)city.textContent='Venue management'
 document.querySelector('#welcome').textContent='Partner with us'
 document.querySelector('.pitch').innerHTML='<div>List your venue.<br><span>Manage bookings.</span></div>'
 document.querySelector('#partnerEntry').href=playerPath
 document.querySelector('#partnerEntry').textContent='Back to player login'
}
const tabsForApp=ownerLogin?[3,2,4]:[0,5,6,7,8]
let mobileSaved=false, mobileIndex=0, generation=0, refreshTimer
window.slotzoBack=()=>{
 const dialog=document.querySelector('dialog[open]')
 if(dialog){dialog.close();return true}
 if(window.player&&(mobileIndex!==tabsForApp[0]||root.querySelector('.ownerForm,#stream'))){mobileTab(tabsForApp[0]);return true}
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
  if(window.player)sessionStorage.setItem('resumeTab'+location.pathname+location.search,String(mobileIndex))
  location.reload()
 }catch{}
}
setInterval(checkInterface,60000)
document.addEventListener('visibilitychange',checkInterface)
function mobileTab(i){
 const restored=sessionStorage.getItem('resumeTab'+location.pathname+location.search)
 sessionStorage.removeItem('resumeTab'+location.pathname+location.search)
 if(restored&&/^[0-8]$/.test(restored))i=Number(restored)
 if(!tabsForApp.includes(i)&&![2,4].includes(i))i=tabsForApp[0]
 mobileIndex=i
 clearTimeout(refreshTimer)
 generation++
 root.scrollTop=0
 document.querySelector('nav').innerHTML=tabsForApp.map(n=>btn(icon(['house','map','calendar-days','store','user-round'][n])+['Home','Venues','Bookings','My venues','Profile'][n],'mobileTab('+n+')',n===i?'active':'')).join('')
 root.innerHTML=''
 if(ownerLogin&&document.querySelector('#partnerEntry'))document.querySelector('#partnerEntry').textContent='Back to player home'
 if(!ownerLogin){
   hub.header(i)
   if(i>=5)return hub.open(i)
 }
 if(i===0)mobileHome()
 if(i===1||i===3)mobileDirectory(i===3)
 if(i===2)mobileBookings(ownerLogin)
 if(i===4)root.innerHTML='<h2>My account</h2><p>@'+safe(player.username)+'</p>'+(androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+btn('Sign out','signOut(this)','cta')+'<p>Changes use your live SlotZo account.</p><a href="/account.html">Request account deletion</a>'
 if(i===4)root.insertAdjacentHTML('afterbegin',partnerLink()+(ownerLogin?'':hub.profile()))
 paint()
}
function partnerLink(){
 return ownerLogin?'<a class="chip active wideBtn" href="'+playerPath+'">Back to player home →</a>':'<a class="chip active wideBtn" href="'+playerPath+'?owner=1">Partner with us →</a>'
}
async function mobileHome(){
 const key=generation
 root.innerHTML='<div class="search">'+icon('search')+'<input type="search" placeholder="Search sports, venues or areas" aria-label="Search venues"></div><div id="feed"><p>Loading venues…</p></div>'+partnerLink()
 try{
  const data=await mobileApi('?view=directory')
  if(key!==generation)return
  listings=data
  db.savedListings??=[]
  let searchTimer
  root.querySelector('input').oninput=e=>{
    mobileFeed()
    clearTimeout(searchTimer)
    if(e.target.value.trim()){db.lastSearch=e.target.value.trim().toLowerCase().slice(0,80);save()}
    if(e.target.value.trim())searchTimer=setTimeout(()=>mobileApi('?view=hub',{action:'search'}).catch(()=>{}),800)
  }
  hub.home()
 }catch(e){if(key===generation)root.innerHTML='<p>Could not load venues.</p>'+btn('Retry','mobileTab(0)','cta')}
}
function saveListed(i){
 toggle('savedListings',listings[i].id)
 mobileFeed()
}
function mobileFeed(){
 const term=root.querySelector('input').value.toLowerCase().trim(),area=hub.area()
 let items=listings.map((v,i)=>{
  const liked=db.savedListings.includes(v.id)
  if(!v.area.toLowerCase().includes(area)||(mobileSaved&&!liked)||![v.name,v.sport,v.area].join(' ').toLowerCase().includes(term))return ''
  return `<article class="card">${venueGallery(v,i,true)}<button class="venueInfo" onclick="mobileSchedule(${i})"><div class="info"><h3>${safe(v.name)}</h3><p>${safe(v.sport)} · ${safe(v.area)}<br>${safe(v.hours)}<br>${hub.next(v)}</p><div class="row">₹${v.price} / hr <small class="pill">View slots →</small></div></div></button><button class="heart ${liked?'saved':''}" aria-label="Save venue" aria-pressed="${liked}" onclick="saveListed(${i})">${icon('heart')}</button></article>`
 }).join('')
 if('rr nagar'.includes(area)&&!mobileSaved&&'battlegrid paintball rr nagar'.includes(term)){
  items+='<article class="card"><button onclick="details(10)">'+pic('paint')+'<div class="info"><h3>BattleGrid Paintball</h3><p>Paintball · RR Nagar</p><div class="row">₹499 / person <small class="pill">Demo only</small></div></div></button></article>'
 }
 root.querySelector('#feed').innerHTML=row(mobileSaved?'Saved venues':hub.title(),btn(mobileSaved?'Show all':'♡ Saved','mobileSaved=!mobileSaved;mobileFeed()','more'))+'<div class="grid">'+(items||'<p>No matching venues.</p>')+'</div>'
 hub.extras(term,mobileSaved)
 paint()
}
async function mobileApi(path,data){
 const response=await fetch('/api/venues'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify(data)}:{cache:'no-store',...(typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(15000)}:{})})
 if(response.status===401)location.reload()
 if(!response.ok&&(path==='?view=payment'||path==='?view=hub'))throw Error((await response.json()).error||'Could not verify checkout. Check Bookings before retrying.')
 if(!response.ok)throw Error(response.status===409?'Slot changed or unavailable. Refresh and try again.':'Could not load or update venues. Please retry.')
 return response.json()
}
async function mobileDirectory(owner){
 const key=generation
 root.innerHTML=(owner?partnerLink():'')+'<h2>'+(owner?'Partner with us':'Listed venues')+'</h2>'+(owner?btn('Upcoming bookings','mobileTab(2)','cta')+btn('＋ New venue','editVenue()','chip wideBtn'):'<p>Owner listings · Verify details before visiting.</p>')+'<section>Loading venues…</section>'
 try{
  const data=await mobileApi(owner?'':'?view=directory')
  if(key!==generation||!root.querySelector('section'))return
  listings=data
  root.querySelector('section').innerHTML=data.map((v,i)=>'<article class="panel">'+venueGallery(v,i)+'<h3>'+safe(v.name)+'</h3><p>'+safe(v.sport)+' · '+safe(v.area)+'<br>₹'+v.price+' / hour '+(owner?(v.published?'· Published':'· Draft'):'')+'</p>'+btn(owner?'Manage slots':'See availability','mobileSchedule('+i+')','cta')+(owner?btn('Edit listing','editVenue('+i+')','chip wideBtn'):'')+'</article>').join('')||'<p>No venues yet.</p>'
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
async function mobileBookings(owner){
 const key=++generation
 root.innerHTML='<h2>'+(owner?'Venue bookings':'My reservations')+'</h2>'+btn(owner?'Owner dashboard':'Find venues','mobileTab('+(owner?3:0)+')','chip wideBtn')+btn('Booking history','hub.history('+owner+')')+'<small>IST · Refreshes every 5 seconds</small><div id="stream">Loading…</div>'
 const {mode}=await mobileApi('?view=payment').catch(()=>({}))
 if(key!==generation)return
 watchMobile('mode='+(owner?'owner':'mine'),rows=>rows.map(b=>{
  const args=`'${b.venue}','${b.day}',${b.hour}`
  let controls=btn(b.paid?'Payment receipt':'Reservation details',`hub.receipt(${owner},${args})`)
  if(!owner&&!b.paid){
   if(mode)controls+=btn((b.pending?'Resume checkout':'Pay ₹'+b.amount)+' via Razorpay'+(mode==='test'?' (test)':''),`checkout('pay',${args})`,'cta')
   else controls+='<p>Online payment unavailable. Contact the venue to pay.</p>'
   if(b.pending)controls+=btn('Check payment',`checkout('verify',${args})`)+btn('Close unpaid checkout',`checkout('stop',${args})`)
   else controls+=btn('Cancel reservation',`mobileChange('cancel',${args})`)
  }
  return '<article class="panel"><h3>'+safe(b.name)+'</h3><p>'+b.day+' · '+b.hour+':00 IST<br>₹'+b.amount+' · '+(b.paid?'Paid':b.pending?'Payment pending':'Unpaid')+(owner?' · @'+safe(b.guest):'')+'</p>'+controls+'</article>'
 }).join(''))
}
async function checkout(action,venue,date,hour){
 if(action==='stop'&&!confirm('Close checkout? Your reservation will remain until you cancel it.'))return
 const key=generation
 popup('<h2>Checking Razorpay…</h2>')
 try{
  const result=await mobileApi('?view=payment',{action,venue,day:date,hour})
  if(key!==generation||!dlg.open)return
  if(result.simulated)popup('<h2>Test payment verified</h2><p>No money collected. Your booking remains unpaid.</p>')
  else if(result.paid||result.closed)popup('<h2>'+(result.paid?'Payment verified':'Checkout closed')+'</h2>')
  else{
   const url=new URL(result.url)
   if(url.protocol!=='https:'||!['rzp.io','rzp.in','razorpay.com'].includes(url.host))throw Error('Unexpected payment address.')
   popup('<h2>Razorpay checkout</h2><p>Complete payment, then return to Bookings and tap Check payment. Paid reservations require manual support for refunds.</p><a class="chip active" href="'+safe(url.href)+'" '+(androidShell?'':'target="_blank" rel="noopener noreferrer"')+'>Open Razorpay</a><p>If your app cannot open checkout, copy this link into your browser.</p><input readonly style="width:100%" onclick="this.select()" value="'+safe(url.href)+'">')
  }
  mobileBookings(false)
 }catch(e){popup('<h2>Checkout unavailable</h2><p>'+safe(e.message)+'</p>')}
}
function mobileSchedule(index,date=day()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return
 const v=listings[index],owner=mobileIndex===3
 if(!owner)hub.visit(v.id)
 root.innerHTML=btn('← Back','mobileTab(mobileIndex)')+venueGallery(v,index)+'<h2>'+safe(v.name)+'</h2><p>'+safe(v.address)+' · '+safe(v.phone)+'<br>'+safe(v.hours)+' · ₹'+v.price+' / hour</p>'+hub.details(v)+'<label>Date (IST)<input type="date" min="'+day()+'" max="'+day(365)+'" value="'+date+'"></label>'+(owner?'<label>Open a one-hour slot<select>'+Array.from({length:24},(_,h)=>'<option value="'+h+'">'+h+':00</option>').join('')+'</select></label><button class="cta" id="openHour">Open slot</button>':'')+'<small>Updates every 5 seconds</small><div id="stream">Loading…</div>'
 root.querySelector('input').onchange=e=>{if(e.target.value&&e.target.validity.valid)mobileSchedule(index,e.target.value)}
 if(owner)root.querySelector('#openHour').onclick=()=>mobileChange('open',v.id,date,+root.querySelector('select').value,v.price,index)
 watchMobile('venue='+v.id+'&day='+date,rows=>rows.filter(b=>future(date,String(b.hour).padStart(2,'0')+':00')).map(b=>b.booked?'<p>'+b.hour+':00 · '+(owner?'Booked by @'+safe(b.guest):b.mine?'Reserved by you':'Booked')+'</p>':btn((owner?'Close ':'Reserve ')+b.hour+':00',`mobileChange('${owner?'close':'book'}','${v.id}','${date}',${b.hour},${v.price},${index})`,'chip wideBtn')).join(''))
}
async function mobileChange(action,venue,date,hour,price,index){
 if(!future(date,String(hour).padStart(2,'0')+':00'))return alert('Choose a future hour.')
 if(!confirm(action.toUpperCase()+' · '+date+' at '+hour+':00 IST? This changes live availability.'+(action==='book'?' ₹'+price+' · Unpaid. Your username will be shared with the owner.':'')))return
 const key=generation
 try{await mobileApi('?view=calendar',{action,venue,day:date,hour,price})}catch(e){alert(e.message);return}
 if(key===generation){
  if(action==='book'||action==='cancel')mobileTab(2)
  else mobileSchedule(index,date)
 }
}
