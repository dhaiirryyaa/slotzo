// Render a fact immediately. Only request Motion if the wait lasts long enough.
;(()=>{
 const facts=[
  'A cricket over has 6 legal balls.',
  'Love means zero in tennis.',
  'A marathon is 42.195 km.',
  'A football hat-trick is 3 goals.',
  'A golf hole starts at the tee.',
  'A tennis court has 2 baselines.',
  'Badminton nets dip in the middle.',
  'Tennis doubles has 4 players.',
  'An Olympic pool is 50 m long.',
  'A chessboard has 64 squares.',
  'A basketball hoop is 10 feet high.',
  'A cricket pitch is 22 yards long.',
  'A feather shuttle has 16 feathers.',
  'A volleyball team fields 6 players.',
  'A grand slam scores 4 baseball runs.'
 ]
 const version=new URL(document.currentScript.src).search
 let last
 try{last=sessionStorage.getItem('sz-last-fact')}catch{}
 let bundle
 function load(){
   const style=document.createElement('link')
   style.rel='stylesheet'
   style.href='/fact-motion.css'+version
   const css=new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject})
   document.head.append(style)
   return Promise.all([import('/fact-motion.js'+version),css])
 }
 customElements.define('sport-fact',class extends HTMLElement{
   connectedCallback(){
     if(this.closest('.launchMark')&&!document.body.classList.contains('checkingSession'))return
     const list=facts.filter(x=>x!==last)
     for(let i=list.length-1;i>0;i--){
       const j=Math.floor(Math.random()*(i+1))
       ;[list[i],list[j]]=[list[j],list[i]]
     }
     if(last&&facts.includes(last))list.push(last)
     const remember=text=>{
       last=text
       try{sessionStorage.setItem('sz-last-fact',text)}catch{}
     }
     remember(list[0])
     this.setAttribute('aria-hidden','true')
     this.innerHTML='<small>Did you know?</small><span></span>'
     const slot=this.lastElementChild
     slot.textContent=list[0]
     if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
     this.timer=setTimeout(async()=>{
       try{
         const [module]=await (bundle??=load())
         if(slot.isConnected&&this.getClientRects().length)this.stop=module.rotate(slot,list,remember)
       }catch{bundle=null}
     },850)
   }
   disconnectedCallback(){clearTimeout(this.timer);this.stop?.();this.stop=null}
 })
})()
