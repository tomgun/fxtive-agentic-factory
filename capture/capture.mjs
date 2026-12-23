// Optional local renderer. Never execute submitted HTML scripts or fetch external files.
import {chromium} from 'playwright'
import {readFile,mkdtemp,writeFile,rm,lstat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join,dirname,resolve,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
const file=resolve(process.argv[2]||'.'),dir=dirname(file)
const html=basename(file)==='index.html'
if(!html&&basename(file)!=='model.glb')throw Error('node capture.mjs PATH/index.html | PATH/model.glb')
const info=await lstat(file)
if(!info.isFile()||info.size>(html?1:24)*1024*1024)throw Error('Invalid input file')
const bytes=await readFile(file)
const digest=b=>createHash('sha256').update(b).digest('hex')
const result={source:basename(file),digest:digest(bytes),outputs:{}}
const temp=await mkdtemp(join(tmpdir(),'eng-frames-'))
const browser=await chromium.launch({executablePath:process.env.ENG_CHROMIUM||undefined,headless:true,args:['--enable-unsafe-swiftshader']})
const origin='https://studio.invalid/'
async function save(name,b){
  result.outputs[name]=digest(b)
  await writeFile(join(temp,name),b)
}
try{
 const ctx=await browser.newContext({javaScriptEnabled:!html,serviceWorkers:'block',acceptDownloads:false,offline:true,deviceScaleFactor:1,locale:'fi-FI',timezoneId:'UTC',reducedMotion:'reduce'})
 const page=await ctx.newPage()
 const resources=new Map()
 if(html){
   resources.set('index.html',['text/html; charset=utf-8',bytes])
 }else{
   if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('GLB 2.0 required')
   const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString())
   if([...(gltf.images||[]),...(gltf.buffers||[])].some(o=>o.uri))throw Error('Embed data in GLB buffer views')
   const three=join(dirname(fileURLToPath(import.meta.url)),'node_modules/three')
   for(const p of ['build/three.module.js','build/three.core.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/utils/BufferGeometryUtils.js']){
    resources.set(p,['text/javascript',await readFile(join(three,p))])
   }
   resources.set('index.html',['text/html','<style>body{margin:0}</style><script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>'])
   resources.set('model.glb',['model/gltf-binary',bytes])
 }
 await ctx.route('**/*',route=>{
   const url=route.request().url(),key=url.slice(origin.length)
   if(!url.startsWith(origin)||!resources.has(key))return route.abort()
   const [contentType,body]=resources.get(key)
   const headers=html?{'Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'"}:{}
   return route.fulfill({contentType,body,headers})
 })
 await page.goto(origin+'index.html',{timeout:15000})
 if(html){
   for(const [name,width,height] of [['01-desktop.png',1440,900],['02-mobile.png',390,844]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(150)
    if(page.url()!==origin+'index.html')throw Error('Unexpected navigation')
    await save(name,await page.screenshot({animations:'disabled',timeout:15000}))
   }
 }else{
   await page.setViewportSize({width:800,height:600})
   result.mesh=await page.evaluate(async()=>{
    const T=await import('three')
    const {GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js')
    const model=(await new GLTFLoader().loadAsync('/model.glb')).scene
    const box=new T.Box3().setFromObject(model),bounds=box.getBoundingSphere(new T.Sphere())
    if(!(bounds.radius>0&&Number.isFinite(bounds.radius)))throw Error('Empty model')
    const root=new T.Group();root.add(model);model.position.sub(bounds.center)
    const scene=new T.Scene();scene.background=new T.Color(0xe4e8ec);scene.add(root)
    const key=new T.DirectionalLight(0xfffaf0,2.4);key.position.set(3,5,4);scene.add(key,new T.HemisphereLight(0xffffff,0x909db2,2))
    const cam=new T.PerspectiveCamera(32,4/3,bounds.radius/100,bounds.radius*16)
    cam.position.set(0,1.15,3.8).multiplyScalar(bounds.radius);cam.lookAt(0,0,0)
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(800,600)
    document.body.append(renderer.domElement)
    window.spin=i=>{root.rotation.y=i*Math.PI/36;renderer.render(scene,cam)}
    window.spin(0)
    return {triangles:renderer.info.render.triangles,drawCalls:renderer.info.render.calls,bounds:box.getSize(new T.Vector3()).toArray()}
   })
   if(!result.mesh.triangles)throw Error('No visible triangles')
   const video=process.argv.includes('--video')
   for(let i=0;i<72;i++){
    if(!video&&![0,9,18,36].includes(i))continue
    await page.evaluate(i=>window.spin(i),i)
    const frame=await page.screenshot({timeout:15000})
    const view=({0:'02-front',9:'01-perspective',18:'03-side',36:'04-back'})[i]
    if(view)await save(view+'.png',frame)
    if(video)await writeFile(join(temp,i+'.png'),frame)
   }
   if(video){
    execFileSync('ffmpeg',['-loglevel','error','-framerate','18','-i','%d.png','-an','-vcodec','libx264','-pix_fmt','yuv420p','-movflags','+faststart','spin.mp4'],{cwd:temp,timeout:60000})
    execFileSync('ffmpeg',['-loglevel','error','-framerate','18','-i','%d.png','-an','-vcodec','libvpx-vp9','-threads','2','-speed','4','-pix_fmt','yuv420p','spin.webm'],{cwd:temp,timeout:60000})
    await save('05-spin.webm',await readFile(join(temp,'spin.webm')))
    await save('05-spin.mp4',await readFile(join(temp,'spin.mp4')))
   }
 }
 const names=[...Object.keys(result.outputs),'render.json']
 for(const name of names){try{await lstat(join(dir,name));throw Error('Output exists: '+name)}catch(e){if(e.code!=='ENOENT')throw e}}
 for(const name of Object.keys(result.outputs))await writeFile(join(dir,name),await readFile(join(temp,name)),{flag:'wx'})
 await writeFile(join(dir,'render.json'),JSON.stringify(result,null,2),{flag:'wx'})
 console.log(result)
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
