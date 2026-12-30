const ownerMode=!!document.body.dataset.owner
const root=document.querySelector('main')
const sportsList=['Badminton','Football','Cricket','Tennis','Basketball','Swimming','Volleyball','Table Tennis','Pickleball','Paintball','Other']
const covers=[6,2,3,7,4,5,8,9,7,1]
const escapeText=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
let listings=[]
function layout(content){
 if(document.body.dataset.mobile){root.innerHTML=content;return}
 root.innerHTML=`<div class="bar" style="flex-wrap:wrap;margin-top:0">
 <a href="/" class="wordmark" style="text-decoration:none"><img width="36" src="court.svg" alt="">SlotZo<span>.</span></a>
 <div class="actions"><a href="${ownerMode?'venues.html':'/?owner=1'}">${ownerMode?'View directory':'Partner with us'}</a>
 ${ownerMode?'<button class="chip" onclick="signOut(this)">Sign out</button>':''}</div></div>`+content
}
async function request(data){
 const response=await fetch('/api/venues'+(ownerMode||data?'':'?view=directory'),data?{method:'POST',headers:{'X-Slotzo':'1','Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 if(response.status===401)location.reload()
 if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||(response.status===400?'Check all fields, including the 10-digit contact number.':'Unable to update listings. Please retry.'))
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
function photoURL(v,id){
 return '/api/venues?view=photo&venue='+encodeURIComponent(v.id)+'&photo='+encodeURIComponent(id)
}
function venueGallery(v,index,bookable=false){
 const sources=v.photos?.length?v.photos.map(id=>photoURL(v,id)):['/'+(covers[sportsList.indexOf(v.sport)]||1)+'.jpg']
 const slides=sources.map((src,n)=>`<img class="photo" loading="lazy" src="${src}" alt="${v.photos?.length?escapeText(v.name)+' photo '+(n+1):'Illustrative sport photo'}">`).join('')
 const arrows=sources.length>1?'<button aria-label="Previous photo" onclick="slidePhoto(this,-1)">‹</button><button aria-label="Next photo" onclick="slidePhoto(this,1)">›</button>':''
 return `<div class="gallery"><div class="slides" ${bookable?'onclick="mobileSchedule('+index+')"':''}>${slides}</div>${arrows}</div>`
}
function slidePhoto(button,step){
 const track=button.parentNode.firstChild
 const count=track.children.length
 track.scrollTo({left:((Math.round(track.scrollLeft/track.clientWidth)+step+count)%count)*track.clientWidth,behavior:'smooth'})
}
async function shrink(file){
 if(file.size>20000000)throw Error('Choose photos under 20 MB each.')
 const image=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,1400/Math.max(image.width,image.height))
 canvas.width=Math.max(1,Math.round(image.width*scale))
 canvas.height=Math.max(1,Math.round(image.height*scale))
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(image,0,0,canvas.width,canvas.height)
 image.close()
 for(const quality of [.86,.72,.55,.35,.2]){
  const url=canvas.toDataURL('image/jpeg',quality)
  if(url.length<=480000)return url
 }
 throw Error('Try a smaller photo.')
}
function photoEditor(editor,venue){
 const photos=[...(venue.photos||[])]
 const picker=editor.querySelector('[type=file]'), previews=editor.querySelector('.previews'),status=editor.querySelector('[role=status]')
 function draw(){
  picker.disabled=photos.length>=6
  previews.innerHTML=photos.map((p,n)=>`<div><img src="${p.startsWith('data:')?p:photoURL(venue,p)}" alt="Venue photo ${n+1}"><button type="button" data-cover="${n}" ${n?'':'disabled'}>${n?'Make cover':'Cover'}</button><button type="button" data-remove="${n}">Remove</button></div>`).join('')
 }
 previews.onclick=e=>{
  const {cover,remove}=e.target.dataset
  if(cover!==undefined)photos.unshift(...photos.splice(+cover,1))
  if(remove!==undefined)photos.splice(+remove,1)
  draw()
 }
 picker.onchange=async()=>{
  const files=[...picker.files];picker.value=''
  if(files.length+photos.length>6){status.textContent='Choose up to six photos in total.';return}
  status.textContent='Preparing photos…';picker.disabled=true
  editor.dataset.processing='yes'
  try{
   for(const file of files)photos.push(await shrink(file))
   status.textContent='Save the listing to apply changes.'
  }catch{status.textContent='Could not read a photo. Try a JPG, PNG or WebP under 20 MB.'}
  finally{delete editor.dataset.processing;draw()}
 }
 draw()
 return photos
}
function listingCards(term){
 const grid=root.querySelector('.listingGrid')
 grid.innerHTML=listings.map((v,i)=>{
  if(![v.name,v.area,v.sport].join(' ').toLowerCase().includes(term.trim().toLowerCase()))return ''
  return `<article class="panel">${venueGallery(v,i)}
  <small class="pill">${ownerMode?(v.published?'Published':'Private draft'):escapeText(v.sport)}</small>
  <h3>${escapeText(v.name)}</h3><p>${escapeText(v.sport)} · ${escapeText(v.area)}<br>${escapeText(v.address)}<br>${escapeText(v.hours)}</p>
  <b>₹${v.price} / hour</b><div class="actions">${ownerMode?'<button class="cta" onclick="editVenue('+i+')">Manage listing</button>':'<a class="chip active" href="tel:+91'+v.phone+'">Call +91 '+v.phone+'</a>'}</div></article>`
 }).join('')||'<p>'+(term?'No matches.':ownerMode?'Create your first listing to get started.':'No venues published yet.')+'</p>'
}
function editVenue(index,adminEdit=false,clone=false,listing=null){
 const source=listing||listings[index]||{}
 const venue=clone?{...source,id:undefined,photos:[],published:false,info:{...source.info,court:''}}:source
 function field(key,label,extra=''){
  return `<label>${label}<input name="${key}" required maxlength="120" value="${escapeText(venue[key])}" ${extra}></label>`
 }
 layout(`<form class="panel ownerForm"><h2>${venue.id?'Manage venue':'New listing'}</h2>
 <p>List a Bengaluru venue you manage. Published details, including the business number, are visible to everyone.</p>
 ${field('name','Venue name')}
 <label>Venue photos · up to 6<input type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
 <div class="previews"></div><p role="status">The cover appears first on Home.</p>
 <label>Sport<select name="sport">${sportsList.map(s=>'<option '+(s===venue.sport?'selected':'')+'>'+s+'</option>').join('')}</select></label>
 ${field('area','Neighbourhood')}${field('address','Street address')}
 <label>Setting<select name="setting">${['','Indoor','Outdoor','Both'].map(x=>'<option value="'+x+'" '+(venue.info?.setting===x?'selected':'')+'>'+(x||'Unspecified')+'</option>').join('')}</select></label>
 ${Object.entries({capacity:'Max players per slot',facilities:'Facilities',rules:'Venue rules',policy:'Cancellation and refund policy',lat:'Latitude',lng:'Longitude'}).map(([name,label])=>'<label>'+label+' (optional)<input name="'+name+'" maxlength="400" '+(name==='capacity'?'type="number" min="1" max="9999"':name==='lat'||name==='lng'?'type="number" step="any"':'')+' value="'+escapeText(venue.info?.[name])+'"></label>').join('')}
 <label>Court or arena name<input name="court" maxlength="120" ${clone?'required':''} placeholder="e.g. Premium Hybrid Court 1" value="${escapeText(venue.info?.court)}"></label>
 <p>Use a distinct name for each court. Courts with the same venue name, address and sport appear together. Manage hours separately for each.</p>
 <section id="baseRate">${field('price','Hourly price (₹)','type="number" min="1" max="100000"')}</section>
 <section><h3>Package pricing</h3><p>Each package reserves the same one-hour slot. Include rounds and equipment in the name. Prices cover the entire booking.</p>
 <div id="tiers"></div><button type="button" class="chip" id="addTier">+ Add package</button>
 <button type="button" class="chip" id="paintTiers">Use paintball prices</button></section>
 ${field('hours','Opening hours (IST)','readonly aria-haspopup="dialog" placeholder="Choose days or date and times" style="cursor:pointer"')}
 ${field('phone','Public business number (+91)','type="tel" pattern="[0-9]{10}" placeholder="10 digits"')}
 <p role="alert"></p><div class="actions">
 <button class="cta" value="publish">${venue.published?'Update listing':'Publish'}</button>
 <button class="chip" value="draft">${venue.published?'Unpublish':'Save draft'}</button>
 <button type="button" onclick="dashboard()">Cancel</button></div></form>`)
 scrollTo(0,0)
 const editor=root.querySelector('form')
 const tiers=editor.querySelector('#tiers')
 function rates(){
   const n=tiers.children.length
   editor.querySelector('#baseRate').hidden=editor.elements.price.disabled=n>0
   editor.querySelector('#addTier').disabled=n>=12
   editor.querySelector('#paintTiers').hidden=n>0||editor.elements.sport.value.toLowerCase()!=='paintball'
 }
 function addTier({name='',price=''}={}){
   const row=document.createElement('div')
   row.className='tierRow'
   row.innerHTML='<label>Package & inclusions<input required maxlength="120" value="'+escapeText(name)+'"></label><label>Price ₹<input required type="number" min="1" max="100000" value="'+escapeText(price)+'"></label><button type="button" aria-label="Remove package">×</button>'
   row.querySelector('button').onclick=()=>{row.remove();rates()}
   tiers.append(row);rates()
 }
 editor.elements.sport.onchange=rates
 editor.querySelector('#addTier').onclick=()=>addTier()
 editor.querySelector('#paintTiers').onclick=()=>['Basic','Advanced','Combat','Pro'].forEach((title,i)=>addTier({name:title+' · '+(3+i*2)+' rounds · '+(50+i*50)+' paintballs',price:[599,749,999,1199][i]}))
 venue.info?.packages?.forEach(addTier)
 rates()
 const photos=photoEditor(editor,venue)
 const hours=editor.elements.hours
 hours.onclick=()=>chooseHours(hours)
 hours.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();hours.click()}
 }
 editor.onsubmit=async event=>{
  event.preventDefault()
  if(editor.dataset.processing)return
  if(!hours.value)return hours.click()
  const data=Object.fromEntries(new FormData(editor))
  data.id=venue.id
  if(adminEdit)data.adminEdit=true
  data.photos=photos
  data.packages=Array.from(tiers.children,row=>{
    const [name,price]=row.querySelectorAll('input')
    return {name:name.value.trim(),price:Number(price.value)}
  })
  data.price=data.packages.length?Math.min(...data.packages.map(t=>t.price)):Number(data.price)
  data.published=event.submitter?.value==='publish'
  if(data.published&&!venue.published&&!confirm('Publish these details and your business phone number publicly?'))return
  editor.querySelectorAll('button').forEach(b=>b.disabled=true)
  try{await request(data);if(document.body.dataset.mobile){resetListings();if(!adminEdit)activatePartner()}await dashboard();scrollTo(0,0)}catch(err){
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
 <p>Bengaluru time (IST) · Full hours open automatically.</p>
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
  if(Math.ceil(+f.opens.value.slice(0,2)+Number(f.opens.value.slice(3))/60)>=Number(f.closes.value.slice(0,2))){
   form.querySelector('[role=alert]').textContent='Include at least one full slot starting on the hour.'
   return
  }
  field.value=(f.date.required?f.date.value:f.period.value)+' · '+f.opens.value+' – '+f.closes.value
  dialog.close()
 }
 dialog.showModal()
}
if(!document.body.dataset.mobile)dashboard()
