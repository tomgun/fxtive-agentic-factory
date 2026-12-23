import {execFileSync} from 'node:child_process'
import {readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const dir=resolve(process.argv[2]||'.','entries')
const script=fileURLToPath(new URL('capture.mjs',import.meta.url))
for(const entry of await readdir(dir,{withFileTypes:true})){
  if(!entry.isDirectory())continue
  const root=join(dir,entry.name), files=await readdir(root)
  if(files.includes('render.json'))continue
  const source=files.find(f=>f==='index.html'||f==='model.glb')
  if(!source)continue
  console.log(entry.name)
  try {
    execFileSync(process.execPath,[script,join(root,source),...(process.argv.includes('--video')?['--video']:[])],{stdio:'inherit',timeout:180000})
  }catch{process.exitCode=1}
}
