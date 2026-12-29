import {buildSync} from 'esbuild'
buildSync({entryPoints:['loading/facts.jsx'],bundle:true,format:'esm',jsx:'automatic',
  minify:true,outfile:'public/fact-motion.js',logLevel:'error'})
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const build=randomUUID()
for(const file of ['public/mobile.html','public/index.html']){
const html=readFileSync(file,'utf8')
writeFileSync(file,html.replace(/name="slotzo-build" content="[^"]+"/,'name="slotzo-build" content="'+build+'"')
 .replace(/(src|href)="([\w.-]+\.(?:js|css))(?:\?v=[\w-]+)?"/g,'$1="$2?v='+build+'"'))
}
writeFileSync('public/mobile-version.json',JSON.stringify({build}))
