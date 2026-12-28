const ownerMode=!!document.body.dataset.owner
const root=document.querySelector('main')
const sportsList=['Badminton','Football','Cricket','Tennis','Basketball','Swimming','Volleyball','Table Tennis','Pickleball','Other']
const covers=[6,2,3,7,4,5,8,9,7,1]
const escapeText=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
let listings=[]
function layout(content){
 if(document.body.dataset.mobile){root.innerHTML=content;return}
 root.innerHTML=`<div class="bar" style="flex-wrap:wrap;margin-top:0">
 <a href="/" class="wordmark" style="text-decoration:none"><img width="36" src="court.svg" alt="">SlotZo<span>.</span></a>
 <div class="actions"><a href="${ownerMode?'venues.html':'mobile.html?owner=1'}">${ownerMode?'View directory':'Partner with us'}</a>
 ${ownerMode?'<button class="chip" onclick="signOut(this)">Sign out</button>':''}</div></div>`+content
}
async function request(data){
 const response=await fetch('/api/venues'+(ownerMode||data?'':'?view=directory'),data?{method:'POST',headers:{'X-Slotzo':'1','Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 if(response.status===401)location.reload()
 if(!response.ok)throw Error(response.status===400?'Check all fields, including the 10-digit contact number.':'Unable to update listings. Please retry.')
 return response.json()
}
async function dashboard(){
 if(document.body.dataset.mobile)return mobileTab(3)
 layout('<p>Loading venues…</p>')
 try{listings=await request()}catch{
  layout('<p>Could not load venues.</p><button class="cta" onclick="dashboard()">Retry</button>');return
 }
 const live=listings.filter(v=>v.published).length
 layout(`<section class="hero"><img src="6.jpg" alt=""><div class="tag">${ownerMode?'Owner workspace':'Bengaluru · Directory'}</div>
 <h1>${ownerMode?'My <em>venues.</em>':'Find a <em>venue.</em>'}</h1>
 ${ownerMode?'<button class="cta" onclick="editVenue()">＋ New listing</button>':'Contact venues directly to check availability.'}</section>
 <div class="bar"><h2>${ownerMode?'Your listings':'Owner listings'}</h2><small>${live} published${ownerMode?' · '+(listings.length-live)+' drafts':''}</small></div>
 ${ownerMode?'<p>Signed in as @'+escapeText(window.player.username)+'</p>':'<p>Listings are submitted by owners and are unverified. Confirm details before visiting.</p>'}
 <div class="search"><input type="search" aria-label="Search listings" placeholder="Search venue, area or sport"></div>
 <div class="listingGrid"></div>`)
 root.querySelector('input').oninput=e=>listingCards(e.target.value)
 listingCards('')
}
function listingCards(term){
 const grid=root.querySelector('.listingGrid')
 grid.innerHTML=listings.map((v,i)=>{
  if(![v.name,v.area,v.sport].join(' ').toLowerCase().includes(term.trim().toLowerCase()))return ''
  const img=covers[sportsList.indexOf(v.sport)]||1
  return `<article class="panel"><img class="photo" src="${img}.jpg" alt="Illustrative sport photo">
  <small class="pill">${ownerMode?(v.published?'Published':'Private draft'):escapeText(v.sport)}</small>
  <h3>${escapeText(v.name)}</h3><p>${escapeText(v.sport)} · ${escapeText(v.area)}<br>${escapeText(v.address)}<br>${escapeText(v.hours)}</p>
  <b>₹${v.price} / hour</b><div class="actions">${ownerMode?'<button class="cta" onclick="editVenue('+i+')">Manage listing</button>':'<a class="chip active" href="tel:+91'+v.phone+'">Call +91 '+v.phone+'</a>'}</div></article>`
 }).join('')||'<p>'+(term?'No matches.':ownerMode?'Create your first listing to get started.':'No venues published yet.')+'</p>'
}
function editVenue(index){
 const venue=listings[index]||{}
 function field(key,label,extra=''){
  return `<label>${label}<input name="${key}" required maxlength="120" value="${escapeText(venue[key])}" ${extra}></label>`
 }
 layout(`<form class="panel ownerForm"><h2>${venue.id?'Manage venue':'New listing'}</h2>
 <p>List a Bengaluru venue you manage. Published details, including the business number, are visible to everyone.</p>
 ${field('name','Venue name')}
 <label>Sport<select name="sport">${sportsList.map(s=>'<option '+(s===venue.sport?'selected':'')+'>'+s+'</option>').join('')}</select></label>
 ${field('area','Neighbourhood')}${field('address','Street address')}
 ${field('price','Hourly price (₹)','type="number" min="1" max="100000"')}
 ${field('hours','Opening hours (IST)','readonly aria-haspopup="dialog" placeholder="Choose days or date and times" style="cursor:pointer"')}
 ${field('phone','Public business number (+91)','type="tel" pattern="[0-9]{10}" placeholder="10 digits"')}
 <p role="alert"></p><div class="actions">
 <button class="cta" value="publish">${venue.published?'Update listing':'Publish'}</button>
 <button class="chip" value="draft">${venue.published?'Unpublish':'Save draft'}</button>
 <button type="button" onclick="dashboard()">Cancel</button></div></form>`)
 scrollTo(0,0)
 const editor=root.querySelector('form')
 const hours=editor.elements.hours
 hours.onclick=()=>chooseHours(hours)
 hours.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();hours.click()}
 }
 editor.onsubmit=async event=>{
  event.preventDefault()
  if(!hours.value)return hours.click()
  const data=Object.fromEntries(new FormData(editor))
  data.id=venue.id
  data.price=Number(data.price)
  data.published=event.submitter?.value==='publish'
  if(data.published&&!venue.published&&!confirm('Publish these details and your business phone number publicly?'))return
  editor.querySelectorAll('button').forEach(b=>b.disabled=true)
  try{await request(data);await dashboard();scrollTo(0,0)}catch(err){
   editor.querySelector('[role=alert]').textContent=err.message
   editor.querySelectorAll('button').forEach(b=>b.disabled=false)
  }
 }
}
function chooseHours(field){
 const dialog=document.createElement('dialog')
 const [period,range]=field.value.split(' · ')
 const [start,end]=(range||'').split(' – ')
 const dates=['Mon–Sun','Mon–Fri','Sat–Sun','Mon','Tue','Wed','Thu','Fri','Sat','Sun','Specific date']
 const dated=/^\d{4}-\d{2}-\d{2}$/.test(period)
 dialog.innerHTML=`<form><h2>Opening hours</h2>
 <p>Bengaluru time (IST) · Listing only</p>
 <label>Days<select name="period">${dates.map(d=>'<option>'+d+'</option>').join('')}</select></label>
 <label hidden>Date<input name="date" type="date"></label>
 <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
 <label>Opens<input type="time" name="opens" required></label>
 <label>Closes<input type="time" name="closes" required></label></div>
 <p role="alert"></p><div class="actions"><button type="button" class="chip">Cancel</button><button class="cta">Apply hours</button></div></form>`
 document.body.append(dialog)
 const form=dialog.querySelector('form')
 const f=form.elements
 f.period.value=dated?'Specific date':dates.includes(period)?period:dates[0]
 f.date.value=dated?period:new Date(Date.now()+19800000).toISOString().slice(0,10)
 f.period.onchange=()=>{
  f.date.required=f.period.value==='Specific date'
  f.date.parentElement.hidden=!f.date.required
 }
 f.period.onchange()
 f.opens.value=start||'07:00'
 f.closes.value=end||'22:00'
 for(const input of form.querySelectorAll('input'))input.onclick=()=>{try{input.showPicker?.()}catch{}}
 form.querySelector('button').onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 form.onsubmit=e=>{
  e.preventDefault()
  if(f.opens.value>=f.closes.value){
   form.querySelector('[role=alert]').textContent='Select a closing time after opening.'
   return
  }
  field.value=(f.date.required?f.date.value:f.period.value)+' · '+f.opens.value+' – '+f.closes.value
  dialog.close()
 }
 dialog.showModal()
}
if(!document.body.dataset.mobile)dashboard()
