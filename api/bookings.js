// Old clients must never receive a simulated confirmation for a legacy venue ID.
export default function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  return res.status(410).json({error:'Refresh SlotZo to reserve a published venue.'})
}
