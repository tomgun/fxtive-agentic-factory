// Downloadable demo only. All data remains in memory. No remote calls.
const Buffer={byteLength:s=>new TextEncoder().encode(s).length}
const read=(_,name)=>({name,text:samples[name]})
const hash=()=>null
const ensure=(ok,msg)=>{if(!ok)throw Error(msg||'Virheellinen syöte')}
let memory=[]
async function api(op,a={}){
 if(op==='init')return {projects:[{id:'sample',name:'Pulse · selainkokeilu',root:'Väliaikainen esimerkki. Viestit katoavat sivun sulkeutuessa.'}],models:['manual'],edit:false}
 if(op==='context')return rankContext(Object.keys(samples).sort(),n=>samples[n],a.text,a.files.map(f=>f.name),6000,Buffer.byteLength)
 if(op==='list')return {chats:memory,files:Object.keys(samples).sort()}
 if(op==='find')return memory.filter(t=>JSON.stringify(t).toLowerCase().includes(a.query.toLowerCase())).map(t=>t.id)
 if(op==='read')return read(p,a.name)
 const t=memory.find(t=>t.id===(a.id||c?.id))
 if(['new','fork','import'].includes(op)){
 const row={title:'Uusi keskustelu',id:String(memory.length+1),rev:0,body:[],archived:0,updated:Date.now(),used:0,quota:4}
 if(op==='fork'){row.body=structuredClone(c.body.slice(0,a.index+1));row.title='Haara · '+c.title}
 if(op==='import'){
 ensure(a.data.format==='fxtive-chat-v1'&&Array.isArray(a.data.messages))
 row.title=String(a.data.title)
 row.body=a.data.messages.map(m=>({role:['user','assistant','note'].includes(m.role)?m.role:'note',model:'manual',text:String(m.text),at:Date.now()}))
 }
 memory.unshift(row);return structuredClone(row)
 }
 if(op==='get')return structuredClone(t)
 if(op==='archive')t.archived=1-t.archived
 if(op==='rename')t.title=a.title
 if(op==='pin')t.body[a.index].pinned=!t.body[a.index].pinned
 if(op==='quota')t.quota=a.amount
 if(op==='preview')return prepare(p,t,a)
 if(op==='send'){
 if(a.mode!=='note')ensure(a.answer?.trim(),'Liitä vastaus.')
 if(!t.body.length)t.title=a.text.slice(0,55)
 t.body.push({role:a.mode==='note'?'note':'user',text:a.text,at:Date.now(),model:'manual'})
 if(a.mode!=='note')t.body.push({role:'assistant',text:a.answer,model:'manual',at:Date.now()})
 }
 t.rev++;return structuredClone(t)
}
