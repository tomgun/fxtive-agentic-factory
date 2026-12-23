// Run against the bundled demo, optionally also the vehicle comparison.
import {chromium} from 'playwright'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const binary=resolve(process.argv[2]||'eng')
const studio=(...args)=>execFileSync(binary,['studio',...args],{stdio:'inherit'})
const browser=await chromium.launch()
const tmp=await mkdtemp(join(tmpdir(),'studio-test-'))
try {
  const ui=join(tmp,'ui')
  studio('demo',ui)
  for(const [kind,dir] of [['ui',ui],['auto',process.argv[3]]]){
    if(!dir)continue
    const html=join(tmp,kind+'.html')
    studio('board',dir,html)
    const page=await browser.newPage({viewport:{width:1440,height:940},offline:true})
    const errors=[]
    page.on('pageerror',err=>errors.push(err))
    await page.goto(pathToFileURL(html).href)
    assert.equal(await page.locator('article').count(),kind==='ui'?3:2)
    await page.waitForFunction(()=>Array.from(document.images).every(i=>i.naturalWidth>0))
    await page.getByText('Suurenna').first().click()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await page.locator('.pick').first().click()
    await page.locator('#note').fill('Testivalinta')
    const download=page.waitForEvent('download')
    await page.locator('#save').click()
    const file=join(tmp,kind+'.json')
    await (await download).saveAs(file)
    const out=join(tmp,kind+'-winner')
    studio('export',dir,file,out)
    assert.equal(JSON.parse(await readFile(join(out,'selection.json'),'utf8')).selection.Note,'Testivalinta')
    await page.locator('#reveal').click()
    await page.setViewportSize({width:390,height:844})
    await page.locator('nav button').nth(1).click()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
    if(kind==='auto'){
      await page.locator('nav button').nth(4).click()
      await page.getByText('Toista alusta yhdessä').click()
      await page.waitForFunction(()=>{
        const v=Array.from(document.querySelectorAll('article video'))
        return v.length===2&&v.every(x=>!x.error&&x.currentTime>0.2)
      })
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{
  await browser.close()
  await rm(tmp,{recursive:true,force:true})
}
