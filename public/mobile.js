const androidShell=navigator.userAgent.includes('SlotZoAndroid/')
if(androidShell)document.body.classList.add('androidShell')
const playerPath=location.pathname==='/mobile.html'?'/mobile.html':'/'
let ownerLogin=new URLSearchParams(location.search).get('owner')==='1'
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
   (androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+
   btn('Sign out','signOut(this)','cta')+'<p><a href="/account.html">Request account deletion</a></p>')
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
 const restored=sessionStorage.getItem('resumeTab'+location.pathname+location.search)
 sessionStorage.removeItem('resumeTab'+location.pathname+location.search)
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
 if(i===4)root.innerHTML='<h2>Account settings</h2>'+(androidShell?'<a class="chip" href="slotzo://updates">Check for app updates</a>':'')+btn('Sign out','signOut(this)','cta')+'<p>Changes use your live SlotZo account.</p><a href="/account.html">Request account deletion</a>'
 if(i===4)root.insertAdjacentHTML('afterbegin',partnerLink()+(ownerLogin?'':hub.profile()))
 if(i===4||i===2&&ownerLogin)root.insertAdjacentHTML('afterbegin','<div id="playCard">'+rally+'</div>')
 if(i===4&&!ownerLogin)playerDetails.mount()
 if(!player.guest&&(!ownerLogin||i===2))matchSurvey.start()
 paint()
}
function partnerLink(){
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
 root.innerHTML='<div class="search">'+icon('search')+'<input type="search" placeholder="Search sports, venues or areas" aria-label="Search venues"></div><div id="feed">'+venueSkeleton()+'</div>'+partnerLink()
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
  if(document.body.dataset.website&&!player.guest&&intent.has('login')){
    history.replaceState(null,'','/')
    const id=intent.get('venue'), date=intent.get('date'), hour=Number(intent.get('hour'))
    intent.delete('login')
    const index=data.findIndex(v=>v.id===id)
    if(index>=0&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isInteger(hour)&&hour>=0&&hour<24){
      mobileSchedule(index,date,hour)
      return
    }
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
 let items=listings.map((v,i)=>{
  const liked=db.savedListings.includes(v.id)
  if(!v.area.toLowerCase().includes(area)||(mobileSaved&&!liked)||![v.name,v.sport,v.area].join(' ').toLowerCase().includes(term))return ''
  return `<article class="card courtCard">${venueGallery(v,i,true)}<span class="sportBadge">${safe(v.sport)}</span><button class="venueInfo" onclick="mobileSchedule(${i})"><div class="info"><h3>${safe(v.name)}</h3><p>${icon('map-pin')}${safe(v.area)}</p><p>${icon('clock')}${safe(v.hours)}</p><small class="slotNote">${hub.next(v)}</small><div class="row"><span>₹${v.price} <small>/ hour</small></span><small class="pill">View slots →</small></div></div></button><button class="heart ${liked?'saved':''}" aria-label="Save venue" aria-pressed="${liked}" onclick="saveListed(${i})">${icon('heart')}</button></article>`
 }).join('')
 root.querySelector('#feed').innerHTML=row(mobileSaved?'Saved venues':hub.title(),btn(mobileSaved?'Show all':icon('heart')+' Saved','mobileSaved=!mobileSaved;mobileFeed()','more'))+'<div class="grid">'+(items||'<div class="panel emptyList">'+icon('search')+'<h3>'+(mobileSaved?'No saved matches':'No venues found')+'</h3><p>Try a different sport or change your area.</p>'+btn('Clear filters',"hub.filter('')",'chip active')+(player.guest?'':btn('Change area','hub.settings()'))+'</div>')+'</div>'
 hub.extras(term,mobileSaved)
 paint()
}
async function mobileApi(path,data){
 const response=await fetch('/api/venues'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify(data)}:{cache:'no-store',...(typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(15000)}:{})})
 if(response.status===401&&!window.player?.guest)location.reload()
 if(!response.ok&&(path==='?view=payment'||path==='?view=hub'||path==='?view=profile'||path==='?view=surveys'))throw Error((await response.json()).error||'Could not verify checkout. Check Bookings before retrying.')
 if(!response.ok)throw Error(response.status===409?'Slot changed or unavailable. Refresh and try again.':'Could not load or update venues. Please retry.')
 return response.json()
}
async function mobileDirectory(owner){
 const key=generation
 root.innerHTML=(owner&&playerPath==='/mobile.html'?partnerLink():'')+'<h2>'+(owner?(player.partner?'My listings':'Partner with us'):'Listed venues')+'</h2>'+(owner?(player.partner?btn('Upcoming bookings','mobileTab(2)','cta'):'')+btn('＋ New venue','editVenue()','chip wideBtn'):'<p>Owner listings · Verify details before visiting.</p>')+'<section>'+venueSkeleton()+'</section>'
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
   const show=rows=>{listings=rows;section.innerHTML=rows.map((v,i)=>`<article class="card courtCard"><span class="sportBadge ${v.published?'published':''}">${v.published?'Published':'Draft'}</span>${venueGallery(v,i)}<div class="info"><h3>${safe(v.name)}</h3><p>${icon('map-pin')}${safe(v.area)}</p><p>${safe(v.sport)} · ₹${v.price} / hour</p><div class="listingButtons">${btn(icon('calendar-days')+' Manage slots','mobileSchedule('+i+')','chip active')}${btn(icon('pencil')+' Edit listing','editVenue('+i+')')}</div></div></article>`).join('')||'<p>Save your first listing to open your partner dashboard.</p>'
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
   '<p>All your listings · Updates every 5 seconds</p><div id="stream">'+rally+'</div>'
 watchMobile('analytics',rows=>{
   if(!rows.length)return '<p>No listings yet.</p>'
   const metrics={bookings:'Reservations',upcoming:'Upcoming bookings',available:'Open future slots',cancelled:'Cancellations',collected:'Verified online payments'}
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
   const data=await (path==='analytics'?analyticsData.get():mobileApi((player.guest?'?view=availability&':'?view=calendar&')+path))
   if(key===generation)root.querySelector('#stream').innerHTML=draw(data)||'<p>Nothing scheduled yet.</p>'
  }catch(e){if(key===generation)root.querySelector('#stream').textContent=e.message}
  if(key===generation)refreshTimer=setTimeout(update,5000)
 }
 update()
}
async function mobileBookings(owner){
 const key=++generation
 root.innerHTML='<h2>'+(owner?'Venue bookings':'My reservations')+'</h2>'+btn(owner?'Owner dashboard':'Find venues','mobileTab('+(owner?3:0)+')','chip wideBtn')+btn('Booking history','hub.history('+owner+')')+'<small>IST · Refreshes every 5 seconds</small><div id="stream">'+rally+'</div>'
 const {mode}=owner?{}:await mobileApi('?view=payment').catch(()=>({}))
 if(key!==generation)return
 watchMobile('mode='+(owner?'owner':'mine'),rows=>rows.map(b=>{
  const args=`'${b.venue}','${b.day}',${b.hour}`
  if(b.request_id){
    const act=(label,action)=>btn(label,`respondToRequest('${action}',${args},'${b.request_id}')`,'chip active')
    return '<article class="panel"><small>'+(b.request_status==='declined'?'Request unavailable':owner?'Booking request':'Waiting for venue approval')+'</small><h3>'+safe(b.name)+'</h3><p>'+b.day+' · '+b.hour+':00 IST · ₹'+b.amount+(owner?' · @'+safe(b.guest):'')+'</p>'+
     (owner?act('Approve booking','approve')+act('Decline','decline'):b.request_status==='pending'?act('Withdraw request','withdraw'):'')+'</article>'
  }
  let controls=btn(b.paid?'Payment receipt':'Reservation details',`hub.receipt(${owner},${args})`)
  if(!owner&&!b.paid){
   if(mode==="live")controls+=btn((b.pending?'Resume checkout':'Pay ₹'+b.amount)+' via Razorpay',`checkout('pay',${args})`,'cta')
   else controls+='<p>Payment due · Arrange payment with the venue.</p>'
   if(b.pending)controls+=btn('Check payment',`checkout('verify',${args})`)+btn('Close unpaid checkout',`checkout('stop',${args})`)
   else controls+=btn('Cancel reservation',`mobileChange('cancel',${args})`)
  }
  return '<article class="panel"><h3>'+safe(b.name)+'</h3>'+(b.reference?'<small style="overflow-wrap:anywhere">Booking ID · '+safe(b.reference)+'</small>':'')+'<p>'+b.day+' · '+b.hour+':00 IST<br>₹'+b.amount+' · '+(b.paid?'Paid':b.pending?'Payment pending':'Unpaid')+(owner?' · @'+safe(b.guest):'')+'</p>'+controls+'</article>'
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
async function respondToRequest(action,venue,day,hour,requestId){
 if(!confirm(({approve:'Confirm this booking',decline:'Decline this request',withdraw:'Withdraw this request'})[action]+' for '+day+' at '+hour+':00 IST?'))return
 try{await mobileApi('?view=calendar',{action,venue,day,hour,requestId});analyticsData.clear();hub.invalidate();mobileTab(2)}
 catch(e){alert(e.message)}
}
function slotHours(){
 const hours=Array.from({length:24},(_,h)=>h)
 const choices=(start,selected)=>hours.map(n=>'<option '+(n+start===selected?'selected':'')+' value="'+(n+start)+'">'+(n+start)+':00</option>').join('')
 return '<div class="pair"><label>From (IST)<select id="slotStart">'+choices(0,7)+'</select></label><label>Until (IST)<select id="slotEnd">'+choices(1,8)+'</select></label></div><button class="cta" id="openHour">Open hourly slots</button><p role="status" id="slotFeedback"></p>'
}
function mobileSchedule(index,date=day(),selected=null){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return
 const v=listings[index],owner=mobileIndex===3
 if(!owner&&!player.guest)hub.visit(v.id)
 root.innerHTML=btn('← Back','mobileTab(mobileIndex)')+venueGallery(v,index)+'<h2>'+safe(v.name)+'</h2><p>'+safe(v.address)+' · '+safe(v.phone)+'<br>'+safe(v.hours)+' · ₹'+v.price+' / hour</p>'+hub.details(v)+'<label>Date (IST)<input type="date" min="'+day()+'" max="'+day(365)+'" value="'+date+'"></label>'+(owner?slotHours():'')+'<small>Updates every 5 seconds</small><div id="stream">'+rally+'</div>'
 if(selected!==null)root.querySelector('#stream').before(Object.assign(document.createElement('p'),{textContent:'You selected '+selected+':00 IST. Confirm below if still available.'}))
 root.querySelector('input').onchange=e=>{if(e.target.value&&e.target.validity.valid)mobileSchedule(index,e.target.value)}
 if(owner){
   const start=root.querySelector('#slotStart'),end=root.querySelector('#slotEnd'),status=root.querySelector('#slotFeedback')
   start.onchange=()=>end.value=Number(start.value)+1
   root.querySelector('#openHour').onclick=async e=>{
     const hour=Number(start.value),endHour=Number(end.value)
     if(endHour<=hour||!future(date,String(hour).padStart(2,'0')+':00')){
       status.textContent='Select a future start time and a later end time.';return
     }
     if(!confirm('Offer '+date+' from '+hour+':00 to '+endHour+':00 IST at ₹'+v.price+' per hour? Existing slots stay unchanged.'))return
     const button=e.currentTarget
     button.disabled=true
     try{
       const result=await mobileApi('?view=calendar',{venue:v.id,action:'range',day:date,hour,endHour})
       analyticsData.clear();hub.invalidate()
       if(button.isConnected){
         mobileSchedule(index,date)
         root.querySelector('#slotFeedback').textContent=result.opened+' new hourly slot(s) opened.'
       }
     }catch(err){status.textContent=err.message;button.disabled=false}
   }
 }
 const stream=root.querySelector('#stream')
 const hours=import('/hours.js?v='+currentBuild)
 let latest
 function drawHours(rows,requestHours){
   const available=rows.filter(b=>future(date,String(b.hour).padStart(2,'0')+':00'))
   const choices=owner||!requestHours?[]:requestHours(v.hours,date).filter(h=>future(date,String(h).padStart(2,'0')+':00')&&!rows.some(b=>b.hour===h))
   const instant=rows.filter(b=>future(date,String(b.hour).padStart(2,'0')+':00')).map(b=>b.booked?'<p>'+b.hour+':00 · '+(owner?'Booked by @'+safe(b.guest):b.mine?'Reserved by you':'Booked')+'</p>':btn((owner?'Close ':selected===b.hour?'Confirm slot · ':'Reserve ')+b.hour+':00',`mobileChange('${owner?'close':'book'}','${v.id}','${date}',${b.hour},${v.price},${index})`,'chip wideBtn')).join('')
   if(owner)return instant||'<p>No upcoming slots. Select a future time range above to publish availability.</p>'
   const prompt=choices.length?'<section class="panel"><h3>Request a time</h3><p>These hours need venue approval. A request does not reserve the court.</p><div class="actions">'+choices.map(h=>btn('Request '+h+':00',`mobileChange('request','${v.id}','${date}',${h},${v.price},${index})`,selected===h?'chip active':'chip')).join('')+'</div></section>':''
   return (instant||'<p>No instant bookings available for this date.</p>')+prompt+
    (!choices.length&&!available.some(b=>!b.booked)?'<p>Try another date or contact the venue.</p>'+btn('Tomorrow',`mobileSchedule(${index},day(1))`)+'<a class="chip" href="tel:'+safe(v.phone)+'">Call venue</a>':'')
 }
 let calculator
 hours.then(m=>{calculator=m.requestHours;if(stream.isConnected&&latest)stream.innerHTML=drawHours(latest,calculator)}).catch(()=>{})
 watchMobile('venue='+v.id+'&day='+date,rows=>drawHours(latest=rows,calculator))
}
async function mobileChange(action,venue,date,hour,price,index){
 if(!future(date,String(hour).padStart(2,'0')+':00'))return alert('Choose a future hour.')
 if(player.guest&&['book','request'].includes(action)){
   location.assign('/?'+new URLSearchParams({login:'1',venue,date,hour}))
   return
 }
 if(action==='request'){
   const v=listings.find(item=>item.id===venue)
   popup('<small>OWNER APPROVAL REQUIRED</small><h2>'+safe(v.name)+'</h2><p>'+date+' · '+hour+':00 – '+(hour+1)+':00 IST · ₹'+price+'</p><p>The owner will see your username and can confirm this reservation. You can withdraw before approval in My reservations.</p><button class="cta" id="sendRequest">Send booking request</button><p role="alert"></p>')
   dlg.querySelector('#sendRequest').onclick=async e=>{
     const button=e.currentTarget
     button.disabled=true
     try{
       await mobileApi('?view=calendar',{action,venue,day:date,hour,price})
       dlg.close();mobileTab(2)
     }catch{if(button.isConnected){button.disabled=false;button.nextElementSibling.textContent='Request unavailable. Check existing requests in My reservations or try another time.'}}
   }
   return
 }
 if(action==='book'){
   const v=listings.find(item=>item.id===venue)
   const key=generation
   popup('<small>REVIEW RESERVATION</small><h2>'+safe(v?.name||'Venue booking')+'</h2>'+
    '<p>'+safe(date)+' · '+hour+':00 – '+(hour+1)+':00 IST<br>1 hour · ₹'+price+'</p>'+
    '<p>Payment is due to the venue. Confirming reserves the slot and shares your username with the owner.</p>'+
    (v?.info?.policy?'<p>Cancellation · '+safe(v.info.policy)+'</p>':'')+
    '<p role="alert" id="reservationStatus"></p><button class="cta" id="placeBooking">Confirm reservation · ₹'+price+'</button>')
   dlg.querySelector('#placeBooking').onclick=async e=>{
     const button=e.currentTarget
     button.disabled=true
     button.textContent='Reserving…'
     try{
       const receipt=await mobileApi('?view=calendar',{action,venue,day:date,hour,price})
       analyticsData.clear();hub.invalidate()
       if(!receipt.reference)throw Error()
       if(key!==generation)return
       mobileTab(2)
       popup('<small>RESERVATION CONFIRMED</small><h2>'+safe(receipt.name)+'</h2><p>'+safe(date)+' · '+hour+':00 – '+(hour+1)+':00 IST</p><p>Booking ID<br><code style="overflow-wrap:anywhere">'+safe(receipt.reference)+'</code></p><p>₹'+receipt.amount+' due · Arrange payment with the venue.</p>'+btn('View reservations','dlg.close()','cta'))
     }catch(err){
       if(button.isConnected){
         button.remove()
         dlg.querySelector('#reservationStatus').textContent='Could not confirm this slot. Check My reservations before trying again.'
       }
     }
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
