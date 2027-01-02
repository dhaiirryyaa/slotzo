
window.slotzoToast=(msg,err=false)=>{
  const old=document.querySelector(".szToast"); if(old)old.remove();
  const t=document.createElement("div"); t.className="szToast"+(err?" err":"");
  t.setAttribute("role","status"); t.textContent=msg; document.body.append(t);
  setTimeout(()=>t.remove(),3800);
};
window.showCheckinPass=(name,date,hour,ref,amount,paid)=>{
  popup(`<div class="szTicket">
    <small>SLOTZO CHECK-IN PASS</small>
    <h2>${safe(name)}</h2>
    <p>${safe(date)} · ${String(hour).padStart(2,"0")}:00 IST<br>₹${Number(amount||0).toLocaleString("en-IN")} · ${paid?"Paid online":"Pay at venue"}</p>
    <code style="overflow-wrap:anywhere">${safe(ref)}</code>
    <small>Show this booking ID at reception for verification.</small>
  </div>`);
};
function haversineKm(a,b,c,d){
  const r=Math.PI/180,x=Math.sin(((c-a)*r)/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(((d-b)*r)/2)**2;
  return Math.round(12742*Math.asin(Math.sqrt(x))*10)/10;
}
const androidShell=navigator.userAgent.includes('SlotZoAndroid/')
if(androidShell)document.body.classList.add('androidShell')
const playerPath=location.pathname==='/mobile.html'?'/mobile.html':'/'
let ownerLogin=!androidShell&&playerPath==='/'&&new URLSearchParams(location.search).get('owner')==='1'
if(ownerLogin){
 const city=document.querySelector('#city')
 if(city)city.textContent='Venue management'
 document.querySelector('#welcome').textContent='Partner with us'
 document.querySelector('.pitch').innerHTML='<div>List your venue.<br><span>Manage bookings.</span></div>'
 document.querySelector('#partnerEntry').href=playerPath
 document.querySelector('#partnerEntry').textContent='Back to player login'
}
let tabsForApp=ownerLogin?[3]:[0,5,6,7,8]
function activatePartner(){
 if(androidShell||playerPath!=="/")return
 if(!window.player.partner){
   try{localStorage.setItem('slotzo:partner-change',window.player.account)}catch{}
 }
 ownerLogin=true
 window.player.partner=true
 tabsForApp=[3,9]
 const top=document.querySelector('.appTop')
 top.lastElementChild.outerHTML='<button class="chip" onclick="partnerAccount()">Account</button>'
}
function partnerAccount(){
 popup('<h2>Partner account</h2><p>@'+safe(player.username)+'</p>'+
   (navigator.userAgent.includes('PhoneAlerts/1')?'<a class="chip" href="slotzo://alerts?account='+encodeURIComponent(window.player.account)+'">Android notifications</a>':'')+(androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+
   (player.platformAdmin?btn('Platform admin','hub.openAdmin()','chip active'):'')+
   btn('Get support','hub.support()')+btn('Notifications','hub.news()')+btn('Sign out','signOut(this)','cta')+'<p><a href="/privacy.html">Privacy policy</a> · <a href="/account.html">Request account deletion</a></p>')
}
window.addEventListener('storage',event=>{
 if(event.key==='slotzo:partner-change'&&event.newValue===window.player?.account&&!window.player.partner)location.reload()
})
window.addEventListener('pageshow',event=>{
 if(event.persisted&&window.player)location.reload()
})
let mobileSaved=false, mobileIndex=0, generation=0, refreshTimer
window.slotzoBack=()=>{
 const dialog=document.querySelector('dialog[open]')
 if(dialog){dialog.close();return true}
 if(window.player&&(mobileIndex!==tabsForApp[0]||root.querySelector('.ownerForm,#stream'))){mobileTab(tabsForApp[0]);return true}
 return false
}
const currentBuild=document.querySelector('meta[name=slotzo-build]').content
let updateBannerShown=false
function showUpdateBanner(){
 if(updateBannerShown||document.querySelector('.updateBanner'))return
 updateBannerShown=true
 const bar=document.createElement('div')
 bar.className='updateBanner'
 bar.setAttribute('role','status')
 bar.innerHTML='<span>New update available</span><button type="button" class="refreshBtn">Refresh</button><button type="button" class="dismissBtn" aria-label="Dismiss">✕</button>'
 bar.querySelector('.refreshBtn').onclick=()=>{
  if(window.player)sessionStorage.setItem('resumeTab'+location.pathname+location.search,String(mobileIndex))
  location.reload()
 }
 bar.querySelector('.dismissBtn').onclick=()=>bar.remove()
 document.body.append(bar)
}
async function checkInterface(){
 if(document.hidden||currentBuild==='development')return
 try{
  const response=await fetch('/mobile-version.json',{cache:'no-store'})
  if(!response.ok)return
  const {build}=await response.json()
  if(!build||build===currentBuild||document.hidden)return
  showUpdateBanner()
 }catch{}
}
setInterval(checkInterface,180000)
document.addEventListener('visibilitychange',checkInterface)
// Only cache discovery data for this document. Booking, payment and calendar
// requests always go to the server. Replacing an entry detaches old requests.
function tabResource(path,ttl){
 let current={}
 function get(){
   const entry=current
   if(entry.rows && Date.now()-entry.time<ttl)return Promise.resolve(entry.rows)
   if(!entry.pending)entry.pending=mobileApi(path).then(rows=>{
     entry.rows=rows
     entry.time=Date.now()
     return rows
   }).finally(()=>{entry.pending=null})
   return entry.pending
 }
 return {get,seed:rows=>{current={rows,time:Date.now()}},peek:()=>current.rows,clear:()=>{current={}}}
}
const directoryData=tabResource('?view=directory',30000)
const ownerData=tabResource('',30000)
const analyticsData=tabResource('?view=analytics',4500)
function resetListings(){
 ownerData.clear()
 analyticsData.clear()
 directoryData.clear()
 hub.invalidate()
}
function mobileTab(i){
 let restored
 try{
   const name='resumeTab'+location.pathname+location.search
   restored=sessionStorage.getItem(name)
   sessionStorage.removeItem(name)
 }catch{}
 if(restored&&/^[0-9]$/.test(restored))i=Number(restored)
 if(!tabsForApp.includes(i)&&!(i===2||(!ownerLogin&&i===4)))i=tabsForApp[0]
 if(player.guest&&i!==0){location.assign('/?login=1');return}
 mobileIndex=i
 clearTimeout(refreshTimer)
 generation++
 root.scrollTop=0
 if(ownerLogin)document.querySelector('nav').innerHTML=tabsForApp.map(n=>btn(icon(n===3?'store':'chart-column')+(n===3?'My listings':'Analytics'),'mobileTab('+n+')',n===i||i===2&&n===3?'active':'')).join('')
 root.innerHTML=''
 if(ownerLogin&&!player.partner&&document.querySelector('#partnerEntry'))document.querySelector('#partnerEntry').textContent='Back to player home'
 if(!ownerLogin){
   hub.header(i)
   if(i>=5){matchSurvey.start();return hub.open(i)}
 }
 if(typeof playerDetails!=='undefined')playerDetails.checkBanner()
 if(i===9)partnerAnalytics()
 if(i===0)mobileHome()
 if(i===1||i===3)mobileDirectory(i===3)
 if(i===2)mobileBookings(ownerLogin)
 if(i===4)root.innerHTML='<h2>Account settings</h2>'+(navigator.userAgent.includes('PhoneAlerts/1')?'<a class="chip" href="slotzo://alerts?account='+encodeURIComponent(window.player.account)+'">Android notifications</a>':'')+(androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+btn('Sign out','signOut(this)','cta')+'<p>Changes use your live SlotZo account.</p><a href="/privacy.html">Privacy policy</a> · <a href="/account.html">Request account deletion</a>'
 if(i===4)root.insertAdjacentHTML('afterbegin',ownerLogin?partnerLink():hub.profile())
 if(ownerLogin&&(i===4||i===2))root.insertAdjacentHTML('afterbegin','<div id="playCard">'+rally+'</div>')
 if(i===4&&!ownerLogin){playerDetails.mount();if(typeof slotzoWallet!=='undefined')slotzoWallet.mount()}
 if(!player.guest&&(!ownerLogin||i===2))matchSurvey.start()
 paint()
}
function partnerLink(){
 if(androidShell||playerPath!=='/')return ''
 if(player.partner)return ''
 return ownerLogin?'<a class="chip active wideBtn" href="'+playerPath+'">Back to player home →</a>':'<a class="chip active wideBtn" href="'+playerPath+'?owner=1">Partner with us →</a>'
}
async function openNativeVenue(id){
 if(ownerLogin||!window.player||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))return
 const key=generation
 directoryData.clear()
 try{
   const rows=await directoryData.get()
   if(key!==generation)return
   const index=rows.findIndex(v=>v.id===id)
   if(index<0)return alert('This venue is no longer listed.')
   listings=rows
   mobileSchedule(index)
 }catch{if(key===generation)alert('Connect to the internet to check live slots.')}
}
function venueSkeleton(){
 return '<div class="szSkeleton" role="status" aria-label="Fetching venues"><sport-fact></sport-fact>'+
   '<div aria-hidden="true"><i></i><b></b><b></b><b></b></div>'.repeat(3)+'</div>'
}
const rally='<span class="szRally" role="status" aria-label="Fetching details"><i></i></span><sport-fact></sport-fact>'
async function mobileHome(){
 const key=generation
 root.innerHTML='<div class="search">'+icon('search')+'<input type="search" placeholder="Search sports, venues or areas" aria-label="Search venues"></div><div id="feed">'+venueSkeleton()+'</div>'
 try{
  if(androidShell&&navigator.userAgent.includes('NativeDirectory/1')){
    root.querySelector('.search').insertAdjacentHTML('afterend','<a class="nativeDirectory" href="slotzo://directory">'+icon('map-pin')+' Venue directory '+icon('arrow-up-right')+'</a>')
    const requested=new URL(location.href)
    const venue=requested.searchParams.get('venue')
    if(venue){
      requested.searchParams.delete('venue')
      history.replaceState(null,'',requested)
      await openNativeVenue(venue)
      if(key!==generation)return
    }
  }
  if(!player.guest)hub.warm()
  const data=directoryData.peek()||await directoryData.get()
  if(key!==generation)return
  listings=data
  if(!player.guest&&new URLSearchParams(location.search).has('verify')){
    const vid=new URLSearchParams(location.search).get('verify');
    const cleaned=new URL(location.href); cleaned.searchParams.delete('verify');
    history.replaceState(null,'',cleaned);
    if(/^[a-f0-9-]{36}$/.test(vid||""))setTimeout(()=>instantPay({action:'check',id:vid}),150);
  }
    if(document.body.dataset.website&&!player.guest&&intent.has('login')){
    history.replaceState(null,'','/')
    const id=intent.get('venue'), date=intent.get('date'), hour=Number(intent.get('hour'))
    intent.delete('login')
    const index=data.findIndex(v=>v.id===id)
    if(index>=0&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isInteger(hour)&&hour>=0&&hour<24){
      mobileSchedule(index,date,hour,intent.get('tier'))
      return
    }
  }
  const link=new URL(location.href)
  if(document.body.dataset.website&&link.searchParams.has('venue')&&!link.searchParams.has('login')){
    const index=data.findIndex(v=>v.id===link.searchParams.get('venue'))
    const date=link.searchParams.get('date')
    history.replaceState(null,'','/')
    if(index>=0){
      const valid=date>=day()&&date<=day(365)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date
      return mobileSchedule(index,valid?date:day())
    }
    root.querySelector('.search').insertAdjacentHTML('beforebegin','<p role="status">This venue is unavailable. Explore other venues below.</p>')
  }
  db.savedListings??=[]
  let searchTimer
  root.querySelector('input').oninput=e=>{
    mobileFeed()
    clearTimeout(searchTimer)
    if(e.target.value.trim()){db.lastSearch=e.target.value.trim().toLowerCase().slice(0,80);save()}
    if(!player.guest&&e.target.value.trim())searchTimer=setTimeout(()=>mobileApi('?view=hub',{action:'search'}).catch(()=>{}),800)
  }
  hub.home()
  if(typeof playerDetails!=='undefined')playerDetails.checkBanner()
  directoryData.get().then(rows=>{
    if(key!==generation||rows===data)return
    listings=rows
    mobileFeed()
  }).catch(()=>{})
 }catch(e){if(key===generation)root.innerHTML='<p>Could not load venues.</p>'+btn('Retry','mobileTab(0)','cta')}
}
function saveListed(i){
 toggle('savedListings',listings[i].id)
 mobileFeed()
}
function mobileFeed(){
 const term=root.querySelector('input').value.toLowerCase().trim(),area=hub.area()
 root.querySelectorAll('.sportRail button').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent.toLowerCase()===term)))
 const promos=root.querySelector('.spots')
 if(promos)promos.hidden=!!term||mobileSaved
 const seen=new Set()
 let items=listings.map((v,i)=>{
  const liked=db.savedListings.includes(v.id)
  if(!v.area.toLowerCase().includes(area)||(mobileSaved&&!liked)||![v.name,v.sport,v.area].join(' ').toLowerCase().includes(term))return ''
  if(v.court_group&&seen.has(v.court_group))return ''
  seen.add(v.court_group)
  const group=sameCourts(v)
  return `<article class="card courtCard">${venueGallery(v,i,true)}<span class="sportBadge">${safe(v.sport)}</span><button class="venueInfo" onclick="mobileSchedule(${i})"><div class="info"><h3>${safe(v.name)}</h3><p>${icon('map-pin')}${safe(v.area)}${window.slotzoGps&&v.info?.lat&&v.info?.lng?` · <b>${haversineKm(window.slotzoGps.lat,window.slotzoGps.lng,Number(v.info.lat),Number(v.info.lng))} km</b>`:''}</p><p>${icon('clock')}${safe(v.hours)}</p><small class="slotNote">${hub.next(v)}</small><div class="row"><span>${group.length>1||v.info?.packages?.length?'From ':''}₹${Math.min(...group.map(c=>c.price))} <small>/ hour</small></span><small class="pill">View slots →</small></div></div></button><button class="heart ${liked?'saved':''}" aria-label="Save venue" aria-pressed="${liked}" onclick="saveListed(${i})">${icon('heart')}</button></article>`
 }).join('')
 root.querySelector('#feed').innerHTML=row(mobileSaved?'Saved venues':hub.title(),`<span style="display:flex;gap:6px;align-items:center">${btn(window.slotzoGps?icon('navigation')+' Near':icon('locate-fixed')+' Near me','useNearMe()','more')}${btn(mobileSaved?'Show all':icon('heart')+' Saved','mobileSaved=!mobileSaved;mobileFeed()','more')}</span>`)+'<div class="grid">'+(items||'<div class="panel emptyList">'+icon('search')+'<h3>'+(mobileSaved?'No saved matches':'No venues found')+'</h3><p>Try a different sport or change your area.</p>'+btn('Clear filters',"hub.filter('')",'chip active')+(player.guest?'':btn('Change area','hub.settings()'))+'</div>')+'</div>'
 hub.extras(term,mobileSaved)
 paint()
}
async function mobileApi(path,data){
 const response=await fetch('/api/venues'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify(data)}:{cache:'no-store',...(typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(15000)}:{})})
 if(response.status===401&&!window.player?.guest)location.reload()
 if(!response.ok&&/^\?view=(payment|hub|profile|surveys|plans|arena|wallet|adminUsers)/.test(path))throw Error((await response.json()).error||(path==='?view=payment'?'Could not verify checkout. Check Bookings before retrying.':'Service temporarily unavailable. Please retry.'))
 if(!response.ok)throw Error(response.status===409?'Slot changed or unavailable. Refresh and try again.':'Could not load or update venues. Please retry.')
 return response.json()
}
async function mobileDirectory(owner){
 const key=generation
 root.innerHTML='<h2>'+(owner?(player.partner?'My listings':'Partner with us'):'Listed venues')+'</h2>'+(owner?(player.partner?btn('Upcoming bookings','mobileTab(2)','cta'):'')+btn('＋ New venue','editVenue()','chip wideBtn'):'<p>Owner listings · Verify details before visiting.</p>')+'<section>'+venueSkeleton()+'</section>'
 if(owner&&player.partner){
   root.innerHTML='<div class="listingTitle">'+row('My listings',btn(icon('plus')+' New venue','editVenue()','chip active'))+'</div>'+
   '<button class="bookingBanner" onclick="mobileTab(2)">'+icon('calendar-days')+'<span>Upcoming bookings<small>View your reservation calendar</small></span>'+icon('arrow-up-right')+'</button><section class="grid">'+venueSkeleton()+'</section>'
   paint()
 }
 try{
  const data=owner?(ownerData.peek()||await ownerData.get()):await directoryData.get()
  if(key!==generation||!root.querySelector('section'))return
  listings=data
  if(owner&&data.length&&!player.partner){activatePartner();mobileTab(3);return}
  root.querySelector('section').className='grid'
  if(owner){
   const section=root.querySelector('section')
   const show=rows=>{listings=rows;section.innerHTML=rows.map((v,i)=>`<article class="card courtCard"><span class="sportBadge ${v.published?'published':''}">${v.published?'Published':'Draft'}</span>${venueGallery(v,i)}<div class="info"><h3>${safe([v.name,v.info?.court].filter(Boolean).join(' · '))}</h3><p>${icon('map-pin')}${safe(v.area)}</p><p>${safe(v.sport)} · ₹${v.price} / hour</p><div class="listingButtons">${btn(icon('calendar-days')+' Manage slots','mobileSchedule('+i+')','chip active')}${btn(icon('pencil')+' Edit listing','editVenue('+i+')')}${v.info?.court?btn('+ Add court','editVenue('+i+',false,true)'):''}</div></div></article>`).join('')||'<p>Save your first listing to open your partner dashboard.</p>'
   paint()}
   show(data)
   ownerData.get().then(rows=>{
     if(rows!==data&&key===generation&&section.isConnected)show(rows)
   }).catch(()=>{})
   if(player.partner)analyticsData.get().catch(()=>{})
   return
  }
  root.querySelector('section').innerHTML=data.map((v,i)=>'<article class="panel">'+venueGallery(v,i)+'<h3>'+safe(v.name)+'</h3><p>'+safe(v.sport)+' · '+safe(v.area)+'<br>₹'+v.price+' / hour '+(owner?(v.published?'· Published':'· Draft'):'')+'</p>'+btn(owner?'Manage slots':'See availability','mobileSchedule('+i+')','cta')+(owner?btn('Edit listing','editVenue('+i+')','chip wideBtn'):'')+'</article>').join('')||'<p>No venues yet.</p>'
 }catch(e){if(key===generation)root.innerHTML=safe(e.message)}
}
function partnerAnalytics(){
 root.innerHTML=row('Analytics',btn('Refresh','analyticsData.clear();mobileTab(9)'))+
   '<p>All your listings</p><div id="stream">'+rally+'</div>'
 watchMobile('analytics',rows=>{
   if(!rows.length)return '<p>No listings yet.</p>'
   const metrics={bookings:'Reservations',upcoming:'Upcoming bookings',available:'Open slots · 7 days',cancelled:'Cancellations',collected:'Verified online payments'}
   const numbers=Object.keys(metrics)
   const total=Object.fromEntries(numbers.map(k=>[k,rows.reduce((sum,r)=>sum+Number(r[k]),0)]))
   const format=(k,v)=>(k==='collected'?'₹':'')+Number(v).toLocaleString('en-IN')
   return '<div class="partnerStats">'+numbers.map(k=>'<div><small>'+metrics[k]+'</small><strong>'+format(k,total[k])+'</strong></div>').join('')+
     '</div><p>Reservations include past and upcoming bookings. Online totals exclude offline payments. Cancelled bookings are tracked from the history update onward.</p>'+
     '<h3>By listing</h3><div class="grid">'+rows.map(v=>'<article class="panel"><small>'+(v.published?'Published':'Draft')+'</small><h3>'+safe(v.name)+'</h3>'+
     numbers.map(k=>'<p class="row">'+metrics[k]+'<b>'+format(k,v[k])+'</b></p>').join('')+'</article>').join('')+'</div>'
 })
}
function watchMobile(path,draw){
 const key=++generation
 clearTimeout(refreshTimer)
 if(path==='analytics'&&analyticsData.peek())root.querySelector('#stream').innerHTML=draw(analyticsData.peek())
 async function update(){
  if(key!==generation)return
  if(!document.hidden)try{
   const [data,attempts]=await Promise.all([
     path==='analytics'?analyticsData.get():mobileApi('?view=calendar&'+path),
     path==='mode=mine'?mobileApi('?view=checkouts'):[]
   ])
   if(key===generation){
     const stream=root.querySelector('#stream')
     if(!stream)return
     stream.innerHTML=checkoutCards(attempts)+(attempts.length&&!data.length?'':draw(data))
   }
  }catch(e){if(key===generation&&root.querySelector('#stream'))root.querySelector('#stream').textContent=e.message}
  if(key===generation)refreshTimer=setTimeout(update,5000)
 }
 update()
}
function venueContact(b){
 if(!/^\d{10}$/.test(b.phone))return ''
 if(androidShell)return '<p style="user-select:text">'+safe(b.address)+' · +91 '+b.phone+'</p>'
 return '<div class="actions"><a class="chip" href="tel:+91'+b.phone+'">Call venue</a>'+
 '<a class="chip" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b.name+', '+b.address)+'">Directions ↗</a></div>'
}
function bookingWeek(index,date){
 const first=Math.max(0,Math.min(359,Math.round((Date.parse(date)-Date.parse(day()))/86400000)-2))
 return '<div class="bookingWeek" aria-label="Select day">'+Array.from({length:7},(_,i)=>{
   const d=day(first+i),name=d===day()?'Today':new Date(d+'T12:00:00Z').toLocaleDateString('en-IN',{weekday:'short',timeZone:'Asia/Kolkata'})
   return '<button aria-pressed="'+(date===d)+'" onclick="mobileSchedule('+index+',&quot;'+d+'&quot;)">'+name+'<strong>'+d.slice(-2)+'</strong><span>'+new Date(d+'T12:00Z').toLocaleDateString('en-IN',{month:'short',timeZone:'Asia/Kolkata'})+'</span></button>'
 }).join('')+'</div>'
}
async function mobileBookings(owner){
 const key=++generation
 root.innerHTML='<h2>'+(owner?'Venue bookings':'My reservations')+'</h2>'+btn(owner?'Owner dashboard':'Find venues','mobileTab('+(owner?3:0)+')','chip wideBtn')+btn('Booking history','hub.history('+owner+')')+'<div id="stream">'+rally+'</div>'
 if(!owner){
   root.querySelector('#stream').insertAdjacentHTML('beforebegin','<details class="ratingInbox"><summary>Playmate ratings</summary><div id="playCard">'+rally+'</div></details>')
   matchSurvey.start()
 }
 const {mode}=owner?{}:await mobileApi('?view=payment').catch(()=>({}))
 if(key!==generation)return
 watchMobile('mode='+(owner?'owner':'mine'),rows=>rows.map(b=>{
  const args=`'${b.venue}','${b.day}',${b.hour}`
  let controls=btn(b.paid?'Payment receipt':'Reservation details',`hub.receipt(${owner},${args})`)+(b.reference&&b.paid?btn('Check-in pass',escapeText('showCheckinPass(...'+JSON.stringify([b.name,b.day,b.hour,b.reference,b.amount,true])+')'),'chip'):'')
  if(!owner&&!b.paid){
   if(mode==="live")controls+=btn((b.pending?'Resume checkout':'Pay ₹'+b.amount)+' via Razorpay',`checkout('pay',${args})`,'cta')
   else controls+='<p>Payment due · Arrange payment with the venue.</p>'
   if(b.pending)controls+=btn('Check payment',`checkout('verify',${args})`)+btn('Close unpaid checkout',`checkout('stop',${args})`)
   else controls+=btn('Cancel reservation',`mobileChange('cancel',${args})`)
  }
  return '<article class="panel"><h3>'+safe(b.name)+'</h3>'+(b.reference?'<small style="overflow-wrap:anywhere">Booking ID · '+safe(b.reference)+'</small>':'')+'<p>'+b.day+' · '+b.hour+':00 IST<br>₹'+b.amount+' · '+(b.paid?'Paid':b.pending?'Payment pending':'Unpaid')+(owner?' · @'+safe(b.guest):'')+'</p>'+(!owner?venueContact(b):'')+controls+'</article>'
 }).join('')||'<section class="panel"><h3>No upcoming reservations</h3><p>Confirmed bookings will appear here.</p></section>')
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
 }catch(e){mobileBookings(false);popup('<h2>Checkout unavailable</h2><p>'+safe(e.message)+'</p>')}
}
function checkoutCards(items){
 return items.map(x=>{
   const label={pending:x.expired?'Hold expired · Check payment status':'Awaiting payment',refunding:'Refund in progress',refunded:'Refund processed',failed:'Refund needs support'}[x.status]
   const check=btn(x.status==='pending'?(x.expired?'Check payment':'Continue or check payment'):'Check refund',"instantPay({action:'check',id:'"+x.id+"'})",'chip active')
   const close=btn('Cancel checkout',"instantPay({action:'abandon',id:'"+x.id+"'})")
   return '<article class="panel"><small>'+label+' · No confirmed slot</small><h3>'+safe([x.name,x.selection].filter(Boolean).join(' · '))+'</h3><p>'+x.day+' · '+x.hour+':00 IST · ₹'+x.amount+'</p><small>'+safe(x.id)+'</small><div class="actions">'+(x.status==='pending'?check+(x.expired?'':close):x.status==='refunding'?check:x.status==='failed'?btn('Get support','hub.support()'):'')+'</div></article>'
 }).join('')
}
async function instantPay(body){
 const key=generation
 const request=Symbol()
 instantPay.current=request
 popup('<h2>Checking payment…</h2>')
 try{
   const r=await mobileApi('?view=payment',body)
   if(key!==generation||!dlg.open||request!==instantPay.current)return
   const id=r.id||body.id
   const messages={confirmed:'Payment verified. Your booking is confirmed.',closed:'Checkout closed. No slot was booked.',refunding:'Slot unavailable. Your full refund has been initiated.',refunded:'Slot unavailable. Razorpay processed your full refund.',failed:'Refund needs attention. Contact support with checkout ID '+id}
   if(messages[r.status])popup('<h2>'+safe(messages[r.status])+'</h2>'+btn('View bookings','dlg.close()'))
   else{
     const url=new URL(r.url)
     if(url.protocol!=='https:'||!['rzp.io','rzp.in','razorpay.com'].includes(url.host))throw Error('Unexpected checkout address.')
     popup('<h2>Complete payment</h2>'+(Number.isFinite(r.amount)?'<div class="venueDue"><strong>Total due · ₹'+r.amount+'</strong></div>':'')+'<p>Return here after paying to verify your slot. If the app closes, open Bookings to check your payment.</p><a class="chip active" href="'+safe(url.href)+'" '+(androidShell?'':'target="_blank" rel="noopener noreferrer"')+'>Open Razorpay</a>'+btn('Check payment',"instantPay({action:'check',id:'"+id+"'})"))
     // Only resume a checkout the player actually opened. Focus and visibility
     // often fire together when Android returns from the payment browser.
     const link=dlg.querySelector('a')
     link.onclick=()=>{link.dataset.checkout=id}
   }
   hub.invalidate();analyticsData.clear()
   mobileTab(2)
 }catch(e){
   if(key===generation&&dlg.open&&request===instantPay.current)popup('<h2>Checkout unavailable</h2><p>'+safe(e.message)+'</p>'+btn('Check bookings','dlg.close();mobileTab(2)'))
 }
}
function resumeCheckout(){
 if(document.hidden||!dlg.open)return
 const link=dlg.querySelector('a[data-checkout]')
 if(link)instantPay({action:'check',id:link.dataset.checkout})
}
window.addEventListener('focus',resumeCheckout)
document.addEventListener('visibilitychange',resumeCheckout)
async function showHighlights(v,target){
 try{
   const {offers=[],media=[]}=await mobileApi('?view=highlights&venue='+encodeURIComponent(v.id))
   if(!target.isConnected)return
   const announcements=offers.map(o=>'<article class="panel"><small>'+safe(o.kind)+' · Through '+safe(o.ends)+'</small><h3>'+safe(o.title)+'</h3><p>'+safe(o.details)+'</p>'+
     (o.percent?'<strong>'+o.percent+'% off at venue'+(o.code?' · '+safe(o.code):'')+'</strong><p>'+(o.kind==='Offer'&&o.code?'Enter the code at checkout for eligible dates.':'Ask the venue about redemption before paying.')+'</p>':'')+'</article>').join('')
   const links=media.map(m=>{
     if(m.url.startsWith('/api/venues?view=media&id=')){
       const src=escapeText(m.url)
       const item=m.kind==='image'?'<img loading="lazy" alt="" src="'+src+'">':'<video controls playsinline preload="none" src="'+src+'"></video>'
       return '<figure class="venueClip">'+item+'<figcaption>'+safe(m.title)+'</figcaption></figure>'
     }
     const url=new URL(m.url)
     if(url.protocol!=='https:')return ''
     const caption=safe(m.title)+' · '+safe(m.kind)+' · '+safe(url.hostname)
     return androidShell?'<p>'+caption+'</p><input aria-label="Copy media link" readonly onclick="this.select()" value="'+safe(url.href)+'">':'<a class="chip wideBtn" href="'+safe(url.href)+'" target="_blank" rel="noopener noreferrer">'+caption+' ↗</a>'
   }).join('')
   target.innerHTML=announcements+(links?'<details><summary>Venue highlights ('+media.length+')</summary>'+(androidShell?'<p>Tap a link to copy it into your browser.</p>':'')+links+'</details>':'')
 }catch{ /* Optional media must never interrupt slot selection. */ }
}
function sameCourts(v){
 return v.court_group?listings.filter(x=>x.court_group===v.court_group):[v]
}
function mobileSchedule(index,date=day(),selected=null,preferred=''){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return
 const v=listings[index]
 if(mobileIndex===3)return ownerDesk(index,date)
 if(!player.guest)hub.visit(v.id)
 const courts=sameCourts(v)
 if(!root.querySelector('.slotPicker')){
   root.scrollTop=0
   window.scrollTo(0,0)
 }
 root.innerHTML=`
  <section class="slotPicker">
   <div class="slotHead">${btn('← Back','mobileTab(mobileIndex)')}<button class="chip" id="shareCourt">Share venue ↗</button></div>
   <div class="venueIntro">${venueGallery(v,index)}
    <div><small>${safe(v.sport)}</small><h2>${safe(v.name)}</h2>
    <p>${safe(v.address)}</p><strong>${safe(v.hours)}</strong></div>
   </div>
   <div class="slotHead"><h3>Select slots</h3><input aria-label="Date (IST)" type="date" min="${day()}" max="${day(365)}" value="${date}"></div>
   ${bookingWeek(index,date)}
   <div id="stream">${rally}</div><div id="venueHighlights"></div>
   <details><summary>Venue information</summary>${hub.details(v)}${venueContact(v)}</details>
  </section>`
 root.querySelector('#shareCourt').onclick=async()=>{
   const url='https://slotzo.in/?'+new URLSearchParams({venue:v.id,date})
   try{
     if(navigator.share)return await navigator.share({title:v.name,url})
     await navigator.clipboard.writeText(url)
     if(key===generation)root.querySelector('#shareCourt').textContent='Link copied ✓'
   }catch(e){
     if(e.name!=='AbortError'&&key===generation)popup('<h2>Share venue</h2><input aria-label="Venue link" readonly onclick="this.select()" value="'+safe(url)+'">')
   }
 }
 root.querySelector('input').onchange=e=>{if(e.target.value&&e.target.validity.valid)mobileSchedule(index,e.target.value)}
 showHighlights(v,root.querySelector('#venueHighlights'))
 const stream=root.querySelector('#stream')
 const key=++generation
 clearTimeout(refreshTimer)
 let rows=[],previous='',options=[],choice=''
 const clock=h=>String(h).padStart(2,'0')+':00'
 function render(){
   const open=rows.filter(r=>!r.booked&&future(date,clock(r.hour)))
   const times=[...new Set(open.map(r=>r.hour))].sort((a,b)=>a-b)
   if(selected===null)selected=times[0]??null
   const cards=courts.filter(c=>open.some(r=>r.venue===c.id&&r.hour===selected))
   options=cards.flatMap(c=>(c.info?.packages?.length?c.info.packages:[{price:c.price}]).map(p=>({c,p})))
   const pos=stream.querySelector('.timeRail')?.scrollLeft
   stream.innerHTML='<div class="slotHead"><h3>Start time</h3><small>60 min · IST</small></div><p>Online booking closes 16 minutes before play.</p>'+
    (times.length?'<div class="timeRail">'+times.map(h=>'<button data-hour="'+h+'" aria-pressed="'+(selected===h)+'">'+clock(h)+'</button>').join('')+'</div>':'<p>No bookable slots on this date.</p>'+(date<day(365)?'<button class="chip active" data-next>Check next day →</button>':''))+
    (options.length?'<h3>'+(options.some(o=>o.p.name)?'Choose a package':'Choose a court')+'</h3><div class="slotCards">'+options.map(({c,p},i)=>
     '<button data-option="'+i+'" aria-pressed="'+(choice===c.id+(p.name||''))+'"><span>▥</span><strong>'+safe(p.name||c.info?.court||c.sport)+'</strong><small>'+safe([p.name&&c.info?.court,clock(selected)+' – '+clock(selected+1)].filter(Boolean).join(' · '))+'</small><b>₹'+p.price+'</b></button>').join('')+'</div>':times.length?'<p>That time is no longer available. Choose another start time.</p>':'')
   const rail=stream.querySelector('.timeRail')
   if(rail)rail.scrollLeft=pos??Math.max(0,(rail.querySelector('[aria-pressed=true]')?.offsetLeft||0)-80)
 }
 stream.onclick=e=>{
   const b=e.target.closest('button')
   if(!b)return
   if(b.hasAttribute('data-next'))return mobileSchedule(index,new Date(Date.parse(date)+86400000).toISOString().slice(0,10))
   if(b.dataset.hour){selected=Number(b.dataset.hour);choice='';render();return}
   const {c,p}=options[b.dataset.option]
   choice=c.id+(p.name||'')
   render()
   mobileChange('book',c.id,date,selected,p.price,index,p.name||null)
 }
 async function poll(){
   if(key!==generation||!stream.isConnected)return
   try{
     const data=await mobileApi('?view=availability&venue='+v.id+'&day='+date+(v.court_group?'&group=1':''))
     if(key!==generation||!stream.isConnected)return
     rows=data.map(r=>({...r,venue:r.venue||v.id}))
     const signature=JSON.stringify(rows)
     if(signature!==previous){
       previous=signature
       if(preferred)choice=v.id+preferred
       preferred=''
       render()
     }
   }catch(e){previous='';stream.textContent=e.message}
   if(key===generation)refreshTimer=setTimeout(poll,5000)
 }
 poll()
}
async function mobileChange(action,venue,date,hour,price,index,packageName=null){
 if(!future(date,String(hour).padStart(2,'0')+':00'))return alert('Choose a future hour.')
 if(player.guest&&action==='book'){
   location.assign('/?'+new URLSearchParams({login:'1',venue,date,hour,tier:packageName||''}))
   return
 }
 if(action==='book'){
   const v=listings.find(item=>item.id===venue)
   const court=v.info?.court||null
   popup('<small>REVIEW & PAY</small><h2>'+safe([v.name,court,packageName].filter(Boolean).join(' · '))+'</h2>'+
    '<p>'+safe(date)+' · '+hour+':00 – '+(hour+1)+':00 IST</p>'+
    '<div class="venueDue"><strong>Razorpay · ₹'+price+'</strong></div><p>Your slot is confirmed after payment verification. If your payment succeeds but the slot cannot be confirmed, we’ll request a full refund.</p>'+
    (v?.info?.policy?'<p class="szPolicy"><strong>Cancellation:</strong> '+safe(v.info.policy)+'</p>':'')+
    '<label style="display:block;margin:10px 0">Promo code (optional)<input id="checkoutCoupon" maxlength="24" placeholder="Enter coupon code" style="width:100%;margin-top:4px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);text-transform:uppercase"></label>'+
    '<button class="cta" id="placeBooking">Pay ₹'+price+' & book</button>')
   dlg.querySelector('#placeBooking').onclick=()=>{
     const coupon=(dlg.querySelector('#checkoutCoupon')?.value||'').trim().toUpperCase();
     instantPay({action:'begin',venue,day:date,hour,price,court,packageName,coupon});
   }
   return
 }
 if(!confirm(action.toUpperCase()+' · '+date+' at '+hour+':00 IST? This changes live availability.'))return
 const key=generation
 try{await mobileApi('?view=calendar',{action,venue,day:date,hour,price});analyticsData.clear();hub.invalidate()}catch(e){alert(e.message);return}
 if(key===generation){
  if(action==='cancel')mobileTab(2)
  else mobileSchedule(index,date)
 }
}

window.openCheckoutWithCoupon=(venue,date,hour,price,court,packageName,policy)=>{
  popup(`<h2>Confirm &amp; Pay</h2>
    <p>${safe(date)} · ${String(hour).padStart(2,"0")}:00 IST<br>Base price: <strong>₹${Number(price).toLocaleString("en-IN")}</strong></p>
    ${policy?`<p class="szPolicy"><strong>Cancellation policy:</strong> ${safe(policy)}</p>`:`<p class="szPolicy">Paid slots require venue support for refunds.</p>`}
    <form id="szCheckoutForm" style="display:grid;gap:10px;margin-top:10px">
      <label>Promo code (optional)<input name="coupon" maxlength="24" placeholder="Enter coupon code" style="text-transform:uppercase"></label>
      <button type="submit" class="cta">Proceed to Razorpay →</button>
    </form>`);
  dlg.querySelector("#szCheckoutForm").onsubmit=e=>{
    e.preventDefault();
    const coupon=e.target.elements.coupon.value.trim().toUpperCase();
    instantPay({action:"begin",venue,day:date,hour,price,court:court||null,packageName:packageName||null,coupon});
  };
};

window.useNearMe=()=>{
  if(window.slotzoGps){window.slotzoGps=null;mobileFeed();return}
  if(!navigator.geolocation)return slotzoToast("Location unavailable on this device.",true);
  navigator.geolocation.getCurrentPosition(pos=>{
    window.slotzoGps={lat:pos.coords.latitude,lng:pos.coords.longitude};
    listings.sort((a,b)=>{
      const da=a.info?.lat&&a.info?.lng?haversineKm(window.slotzoGps.lat,window.slotzoGps.lng,Number(a.info.lat),Number(a.info.lng)):9999;
      const db=b.info?.lat&&b.info?.lng?haversineKm(window.slotzoGps.lat,window.slotzoGps.lng,Number(b.info.lat),Number(b.info.lng)):9999;
      return da-db;
    });
    slotzoToast("Sorted venues by distance!");
    mobileFeed();
  },()=>slotzoToast("Allow location access to sort by distance.",true),{timeout:8000});
};
