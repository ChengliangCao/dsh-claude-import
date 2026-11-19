import test from 'node:test'
import assert from 'node:assert/strict'
import {readUpload,records,PreviewSlot} from '../src/upload.ts'
const signal=new AbortController().signal
async function decode(s,limit=100){
 const bytes=Buffer.from(s), chunks=Array.from(bytes,(_,i)=>bytes.subarray(i,i+1))
 return Array.fromAsync(records(chunks,limit,signal))
}
test('array framing survives split UTF-8, escapes, embedded delimiters, whitespace',async()=>{
 const items=[{text:'"你\\][,}{'},null,[],1,'x',false]
 assert.deepEqual(await decode(' \r\n'+JSON.stringify(items)+' '),items)
 assert.deepEqual(await decode('[   ]'),[])
 for(const s of ['{}','[{},]','[,]','[1,,2]','[1,{}','[] trailing','[ [ } ]','["SECRET]']){
   await assert.rejects(decode(s),/invalid-(export|json)$/)
 }
 await assert.rejects(decode('[1,2]',1),/too-many-conversations/)
})
test('byte caps ignore misleading advertised size',async()=>{
 const req=new Request('http://local',{method:'POST',body:'12345',headers:{'content-length':'2'}})
 await assert.rejects(readUpload(req,4,signal),/too-large/)
})
test('tickets bind workspace and upload, expire and are single-use',async()=>{
 const slot=new PreviewSlot(), chunks=[Buffer.from('[]')],token=slot.store('w',chunks)
 assert.throws(()=>slot.take('else',token),/invalid-preview/)
 assert.throws(()=>slot.store('w',chunks),/busy/)
 assert.equal(slot.take('w',token).chunks,chunks)
 assert.throws(()=>slot.take('w',token),/invalid-preview/)
 const expired=slot.store('w',chunks,1)
 await new Promise(r=>setTimeout(r,10))
 assert.throws(()=>slot.take('w',expired),/invalid-preview/)
})
