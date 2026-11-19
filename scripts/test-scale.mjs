import assert from 'node:assert/strict'
import {defaults} from '../packages/claude-parser/src/types.ts'
import {readUpload} from '../packages/claude-import/src/upload.ts'
import {inspectOrImport} from '../packages/claude-import/src/importer.ts'

const signal=new AbortController().signal
const limits={...defaults,maxUploadBytes:512*1024*1024}
const text='x'.repeat(22000)
let bytes=0
async function* generate(){
  yield Buffer.from('[')
  for(let i=0;i<104;i++){
    const count=i<49?56+Number(i<47):7+Number(i-49<40)
    const messages=Array.from({length:count},(_,j)=>({
      uuid:'m'+j,
      parent_message_uuid:j===0?null:'m'+(i<23&&j===count-1?1:i<15&&j===count-2?3:j-1),
      sender:j%2?'assistant':'human',
      created_at:new Date(Date.UTC(2026,0,1,0,0,j)).toISOString(),
      text:i<49?text:''
    }))
    const item={uuid:'c'+i,name:'Synthetic '+i,created_at:messages[0].created_at,chat_messages:messages}
    const raw=Buffer.from((i?',':'')+JSON.stringify(item))
    for(let offset=0;offset<raw.length;offset+=65536)yield raw.subarray(offset,offset+65536)
  }
  yield Buffer.from(']')
}
const stream=ReadableStream.from(generate())
const chunks=await readUpload(new Request('http://local',{method:'POST',body:stream,duplex:'half'}),limits.maxUploadBytes,signal)
bytes=chunks.reduce((n,b)=>n+b.length,0)
let writes=0,progress=0
const index=new Map()
const deps={workspace:async()=>({path:'/synthetic',async attachSession(){}}),version:4,validate(){},
  index:{get:k=>index.get(k),put:async(k,v)=>{index.set(k,v)}},
  persistence:{async create(){writes++;return {async append(){},async flush(){},async close(){}}}}}
for(const write of [false,true]){
  progress=0
  const report=await inspectOrImport(deps,chunks,'scale',limits,write,signal,()=>progress++)
  assert.equal(writes,write?49:0)
  assert.equal(report.rows.filter(r=>r.status==='empty').length,55)
  assert.equal(report.rows.reduce((n,r)=>n+r.sourceCount,0),3216)
  assert.equal(progress,104)
  assert.equal(report.branches.length,23)
  assert.equal(report.branches.reduce((n,b)=>n+b.forks.length,0),38)
}
console.log(JSON.stringify({bytes,progress,writes,maxRssMiB:Math.round(process.resourceUsage().maxRSS/1024)}))
