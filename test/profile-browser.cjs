// Run from the repo root with Chrome and Playwright installed:
// node test/profile-browser.cjs
// All browser requests are intercepted locally. No production accounts or credentials.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
async function exercise(site){
const load=name=>import(process.cwd()+'/lib/'+name+'.js')
const {profile,publicCard,initProfile}=await load('profile')
const {initWallet,wallet,ensureWallet}=await load('wallet')
const {activity}=await load('progress')
const {initSurveys,surveys}=await load('surveys')
const {initHub}=await load('hub')
const {PGlite}=require('@electric-sql/pglite')
const db=new PGlite()
const q=async(s,a)=>(await db.query(s,a)).rows
await db.exec('create schema slotzo_private;create table slotzo_private.venues(id uuid primary key,owner uuid,name text,sport text);create table slotzo_private.calendar(venue uuid,day date,hour int,player uuid,guest text,payment_link text,paid boolean)')
for(const fn of [initHub,initProfile,initSurveys,initWallet])await fn(q)
const [owner,a,b,v]=Array.from({length:4},()=>crypto.randomUUID())
await q("insert into slotzo_private.venues values($1,$2,'Arena','Badminton')",[v,owner])
await q("insert into slotzo_private.calendar values($1,current_date-1,12,$2,'Alex',null,true)",[v,a])
await ensureWallet(q,a)
const call=(account,body)=>surveys(q,{account,username:'Player'},body?'POST':'GET',body)
const game=(await call(owner))[1].games[0].id
await call(a,{game,action:'ask',code:(await call(b))[1].code})
for(const {target} of (await call(owner))[1].games)await call(owner,{game,action:'confirm',target})
const browser=await chromium.launch({channel:'chrome'})
try{
const page=await browser.newPage({userAgent:site?'Mozilla/5.0':'Mozilla/5.0 SlotZoAndroid/2.1 NativeDirectory/1',viewport:{width:site?1340:360,height:860},serviceWorkers:'block'})
page.setDefaultTimeout(8000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
let failStats=false
const user={account:a,username:'test'}
await page.route('**/*',async route=>{
 const u=new URL(route.request().url())
 const json=json=>route.fulfill({json})
 if(u.origin!=='http://localhost')return route.abort()
 if(u.pathname==='/api/session')return json(user)
 if(u.pathname.startsWith('/api')){
 const view=u.searchParams.get('view')
 const courts=[{id:v,info:{},name:'Arena',sport:'Badminton',area:'City',hours:'All day',price:500}]
 if(view==='surveys' && failStats)return route.fulfill({status:503,json:{error:'Test outage'}})
 if(view==='publicCard')return json(await publicCard(q,u.searchParams.get('key')))
 if(['surveys','profile','wallet'].includes(view)){
 const m=route.request().method()
 const body=m==='POST'?route.request().postDataJSON():{}
 if(u.searchParams.has('activity'))return json(await activity(q,a,Number(u.searchParams.get('activity'))))
 const [status,payload]=await ({surveys,profile,wallet})[view](q,user,m,body)
 return route.fulfill({status,json:payload})
 }
 if(view==='directory')return json(courts)
 if(view==='payment')return json({mode:null})
 if(view==='checkouts'||view==='calendar')return json([])
 return json({created:[],invited:[],sentInvites:[],joined:[],completed:[],community:[],notifications:[],privacy:{},ranking:[],promos:[],history:[],games:[],stats:[],notices:[]})
 }
 return route.fulfill({path:'public/'+(u.pathname==='/'?'index.html':u.pathname.slice(1))}).catch(()=>route.abort())
})
const base='http://localhost'
await page.goto(base+(site?'/':'/mobile.html'))
await page.locator('.venueInfo').first().waitFor()



await page.getByText('Later',{exact:true}).click()
await page.locator('button[aria-label="Bookings"]').click()
await page.locator('.ratingInbox > summary').click()
await page.getByText('Rate player',{exact:true}).click()
for(const group of ['skill','teamwork','fair'])await page.locator('input[name='+group+']').first().check()
await page.getByText('Submit rating').click()
await page.getByText('Done',{exact:true}).click()
await page.locator('button[aria-label="Profile"]').first().click()
await page.getByText('40 XP',{exact:true}).waitFor()
failStats=true
await page.evaluate(()=>matchSurvey.refresh(false))
await page.locator('#statsWarning').waitFor()
await page.getByText('40 XP',{exact:true}).waitFor()
failStats=false
await page.getByText('Retry refresh').click()
await page.locator('#statsWarning').waitFor({state:'detached'})
await page.locator('.showStats').first().click()
await page.getByText('100%',{exact:true}).first().waitFor()
await page.keyboard.press('Escape')
await page.locator('#proSports').click()
await page.locator('dialog.identityEditor input[type=file]').setInputFiles('public/6.jpg')
await page.locator('[name=sports]').fill('Tennis')
await page.locator('[name=city]').fill('Bengaluru')
await page.locator('[name=bio]').fill('Doubles')
await page.locator('[name=visible]').check()
await page.getByText('Save changes',{exact:true}).click()
await page.getByText('Interested in',{exact:true}).first().waitFor()
await page.locator('.face img').waitFor()
await page.locator('#proWallet summary').first().click()
await page.locator('#szCopyRef').waitFor()
await page.locator('#shareReferral').click()
if(await page.locator('dialog[open]').count()) await page.keyboard.press('Escape')
await page.locator('#sharePlayer').click()
console.log('verified',site?'site':'app',await page.locator('.proXP').innerText())
const key=(await profile(q,user,'GET'))[1].public_key
await page.goto(base+'/player.html#'+key)
await page.getByText('Bengaluru').waitFor()
await page.locator('article img').waitFor()
assert.deepEqual(errors,[])
assert.equal((await readXP()),40)
async function readXP(){return (await call(a))[1].xp}
console.log('public card, retry and photo ok')
}finally{await browser.close();await db.close()}}
exercise(false).then(()=>exercise(true)).catch(err=>{console.error(err);process.exitCode=1})
