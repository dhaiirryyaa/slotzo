function renderAdmin(venues,offers,operations){
 const tabs=['Overview','Listings','Offers','Operations']
 const money=value=>'₹'+(value/100).toLocaleString('en-IN',{minimumFractionDigits:value%100?2:0})
 const number=n=>n.toLocaleString('en-IN')
 popup(`<div class="szAdmin">
   <header><button class="admClose" aria-label="Close dashboard" onclick="dlg.close()">✕</button><small>SLOTZO / ADMIN</small><h2>Platform overview</h2></header>
   <div class="adminTabs">${tabs.map((name,i)=>`<button data-tab="${i}" aria-pressed="${i===0}">${name}</button>`).join('')}</div>
   <section>
     <div class="adminBar"><label>Play dates · IST <select id="admPeriod"><option value="all">All dates</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select></label>
       <button id="admRefresh" class="chip">↻ Refresh</button></div>
     <div id="admSummary" aria-live="polite"></div>
     <div id="admBreakdown" hidden>
       <div class="adminBar"><h3>Venue performance</h3><button class="chip" id="admExport">Export CSV ↓</button></div>
       <div class="adminFilters"><input type="search" aria-label="Search venues" placeholder="Search venue, area or sport"><select aria-label="Sort venues"><option value="earned">Top commission</option><option value="revenue">Top revenue</option><option value="bookings">Most bookings</option><option value="name">Name A–Z</option></select></div>
       <div id="admRows"></div>
       <p class="admNote">Bookings include unpaid reservations. Revenue includes verified paid bookings only. Commission is the booking price less the venue share for transfers recorded as processed, before fees and taxes. Pending transfers and payments without a split are excluded.</p>
     </div>
   </section>
   ${[venues,offers,operations].map(html=>'<section class="admTools" hidden>'+html+'</section>').join('')}
 </div>`)
 const panel=dlg.querySelector('.szAdmin')
 const find=s=>panel.querySelector(s)
 const period=find('#admPeriod'),summary=find('#admSummary'),breakdown=find('#admBreakdown')
 const search=find('[type=search]'),sort=find('.adminFilters select')
 let data,visible=[],version=0
 panel.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{
   panel.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b===button))
   panel.querySelectorAll(':scope > section').forEach((section,i)=>section.hidden=i!==Number(button.dataset.tab))
 })
 function draw(){
   const term=search.value.trim().toLowerCase()
   visible=data.rows.filter(v=>[v.name,v.area,v.sport].join(' ').toLowerCase().includes(term))
     .sort((a,b)=>(sort.value==='name'?0:b[sort.value]-a[sort.value])||a.name.localeCompare(b.name))
   const peak=Math.max(1,...visible.map(v=>v.revenue))
   find('#admRows').innerHTML=visible.length?`<div class="admLine admHead"><span>Venue</span><span>Bookings</span><span>Revenue</span><span>Pending</span><span>Commission</span></div>`+
     visible.map(v=>`<div class="admLine">
       <div><strong>${safe(v.name)}</strong><small>${safe(v.area)} · ${safe(v.sport)}${v.courts>1?' · '+v.courts+' courts':''}${v.published?'':' · Unpublished'}</small>
       ${v.unallocated?'<small>'+v.unallocated+' paid without a split</small>':''}${v.flagged?'<small>'+v.flagged+' transfers to review</small>':''}</div>
       <span data-label="Bookings">${number(v.bookings)}<small>${v.paid} paid</small></span>
       <span data-label="Revenue">${money(v.revenue)}<meter min="0" max="${peak}" value="${v.revenue}" aria-label="Relative revenue"></meter></span>
       <span data-label="Pending">${money(v.pending)}</span>
       <span data-label="Commission"><b>${money(v.earned)}</b></span></div>`).join(''):'<p>No matching venues.</p>'
   find('#admExport').disabled=!visible.length
 }
 async function refresh(){
   const current=++version
   breakdown.hidden=true
   summary.textContent='Updating totals…'
   try{
     const result=await mobileApi('?view=overview&period='+period.value)
     if(version!==current||!panel.isConnected)return
     data=result
     const sum=k=>data.rows.reduce((total,v)=>total+v[k],0)
     const cards=[
       ['Total users',number(data.users),'All registered accounts','users-round'],
       ['Bookings',number(sum('bookings')),number(sum('paid'))+' paid','calendar-days'],
       ['Gross revenue',money(sum('revenue')),'Verified payments','wallet'],
       ['Commission earned',money(sum('earned')),money(sum('pending'))+' pending','trending-up']
     ]
     summary.innerHTML='<div class="admCards">'+cards.map(([label,n,caption,symbol])=>`<article>${icon(symbol)}<span>${label}</span><strong>${n}</strong><small>${caption}</small></article>`).join('')+'</div>'
     breakdown.hidden=false
     draw();paint()
   }catch{if(current===version)summary.textContent='Could not retrieve totals. Refresh to retry.'}
 }
 find('#admExport').onclick=()=>{
   const cell=x=>'"'+String(x).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"'
   const csv=[['Venue','Area','Sport','Bookings','Paid','Gross INR','Pending INR','Commission INR','Paid without split','Review'],
     ...visible.map(v=>[v.name,v.area,v.sport,v.bookings,v.paid,v.revenue/100,v.pending/100,v.earned/100,v.unallocated,v.flagged])]
     .map(row=>row.map(cell).join(',')).join('\r\n')
   const a=document.createElement('a')
   a.download='slotzo-'+data.period+'-'+data.today+'.csv'
   a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 search.oninput=sort.onchange=draw
 period.onchange=find('#admRefresh').onclick=refresh
 refresh()
}
