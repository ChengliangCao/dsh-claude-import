import test from 'node:test'
import assert from 'node:assert/strict'
import {transport} from '../src/client/transport.ts'
test('client keeps the workspace and preview credential across preview, progress and report',async()=>{
  const calls=[], progress=[], report={workspaceId:'a b',rows:[],branches:[]}
  const api=transport('https://local/prefix/',async(url,init)=>{
    calls.push({url,init})
    if(url.includes('/preview?'))return Response.json({report,token:'ticket'})
    if(url.includes('/confirm?')){
      const bytes=new TextEncoder().encode(JSON.stringify({done:1})+'\n'+JSON.stringify({report})+'\n')
      return new Response(ReadableStream.from(Array.from(bytes,b=>Uint8Array.of(b))))
    }
    return Response.json({})
  })
  const signal=new AbortController().signal, file=new Blob(['[]'])
  const preview=await api.preview('a b',file,signal)
  assert.deepEqual(await api.confirm('a b',preview.token,signal,n=>progress.push(n)),report)
  assert.deepEqual(progress,[1])
  assert.equal(calls[0].init.body,file)
  assert.equal(calls[1].init.headers['x-claude-preview'],'ticket')
  assert.equal(calls[1].url,'https://local/prefix/api/claude-import/confirm?workspace=a+b')
})
test('client rejects incomplete responses and unauthorized access',async()=>{
 const signal=new AbortController().signal
 const api=transport('https://local/',async()=>new Response('{"done":1}\n'))
 await assert.rejects(api.confirm('w','t',signal,()=>{}),/connection-error/)
 await assert.rejects(transport('https://local/',async()=>new Response('',{status:403})).limits(),/owner-only/)
})
test('client resolves against a bare stream origin without swallowing the API path',async()=>{
 let url
 const api=transport('http://127.0.0.1:57193',async(input)=>{url=input;return Response.json({})})
 await api.limits()
 assert.equal(url,'http://127.0.0.1:57193/api/claude-import/limits')
})
