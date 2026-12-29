// Only whole hours entirely inside an owner's published window can be requested.
export function requestHours(hours,day){
 const parts=/^(.+?)\s*·\s*(\d\d):(\d\d)\s*[–-]\s*(\d\d):(\d\d)$/.exec(hours)
 if(!parts)return []
 const [,period,start,minutes,end]=parts
 const weekday=new Date(day+'T00:00:00Z').getUTCDay()
 const allowed=[day,'Mon–Sun',weekday>0&&weekday<6?'Mon–Fri':'Sat–Sun',['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekday]]
 if(!allowed.includes(period))return []
 return Array.from({length:24},(_,h)=>h).filter(h=>h*60>=Number(start)*60+Number(minutes)&&h<Number(end))
}
