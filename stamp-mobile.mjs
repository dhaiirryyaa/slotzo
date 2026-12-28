import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const build=randomUUID()
const file='public/mobile.html'
const html=readFileSync(file,'utf8')
writeFileSync(file,html.replace(/name="slotzo-build" content="[^"]+"/,'name="slotzo-build" content="'+build+'"'))
writeFileSync('public/mobile-version.json',JSON.stringify({build}))
