import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inspectOrImport} from '../src/importer.ts'
import {routes} from '../src/routes.ts'
import {defaults} from '../../claude-parser/src/types.ts'
const limits={...defaults,maxUploadBytes:512*1024*1024}
const file=readFileSync(new URL('../../../fixtures/conversations.sample.json',import.meta.url))
const signal=new AbortController().signal
function environment(){
 const logs=new Map(),db=new Map(),attached=new Set()
 const workspace={path:'/tmp/synthetic',async attachSession(id){attached.add(id)}}
 const deps={version:4,workspace:async()=>workspace,index:{get:k=>db.get(k),put:async(k,v)=>{db.set(k,v)}},validate(){},
  persistence:{async create(h){assert.ok(!logs.has(h.id));const data={header:h,events:[]};logs.set(h.id,data)
    return {async append(e){data.events.push(...e)},async flush(){},async close(){}}},
   async stat(id){return logs.get(id)},async open(id){const log=logs.get(id);return {header:log.header,read:async()=>({events:log.events}),async close(){}}}}}
 return {deps,logs,db,attached,workspace}
}
test('preview is read only, confirmations use retained bytes and reject reuse',async()=>{
 const {deps,logs,db,attached}=environment(), host=routes(deps,limits)
 const call=(name,body,token)=>host.definitions.find(r=>r.path.endsWith(name)).fetch(new Request('https://local/api/claude-import/'+name+'?workspace=w',{
   method:'POST',body,headers:{'content-type':'application/json','x-claude-preview':token??''}}))
 const preview=await (await call('preview',file)).json()
 assert.equal(preview.report.rows.filter(r=>r.status==='ready').length,3)
 assert.equal(db.size+logs.size,0)
 const output=await (await call('confirm',undefined,preview.token)).text()
 const lines=output.trim().split('\n').map(JSON.parse),report=lines.at(-1).report
 assert.equal(lines.filter(l=>l.done).length,4)
 assert.equal(report.rows.filter(r=>r.status==='imported').length,3)
 assert.equal(logs.size,3);assert.equal(attached.size,3)
 assert.equal((await call('confirm',undefined,preview.token)).status,400)
 const again=await inspectOrImport(deps,[file],'w',limits,true,signal)
 assert.deepEqual(again.rows.map(r=>r.status),['duplicate','duplicate','empty','duplicate'])
 const other=await inspectOrImport(deps,[file],'other',limits,true,signal)
 assert.equal(other.rows.filter(r=>r.status==='imported').length,3)
 await host.dispose()
})
test('invalid JSON and conversation count limits cannot reserve ids in preview',async()=>{
 const {deps,db,logs}=environment(),host=routes(deps,{...limits,maxConversations:1})
 for(const body of [file,'[{"secret":"SENTINEL"},,]','["SENTINEL"']){
 const res=await host.definitions[1].fetch(new Request('http://test/?workspace=w',{method:'POST',headers:{'content-type':'application/json'},body}))
 assert.equal(res.status,400);assert.doesNotMatch(await res.text(),/SENTINEL/)
 }
 assert.equal(logs.size+db.size,0);await host.dispose()
})
test('failed attachment recovers existing log; torn log never overwritten',async()=>{
 const {deps,workspace,logs}=environment()
 const save=workspace.attachSession;workspace.attachSession=async()=>{throw Error('SENTINEL')}
 const run=()=>inspectOrImport(deps,[file],'w',limits,true,signal)
 const first=await run();assert.equal(first.rows[0].status,'recovery')
 const id=first.rows[0].sessionId;logs.get(id).events.pop()
 workspace.attachSession=save
 const retry=await run()
 assert.equal(retry.rows[0].reason,'incomplete-session')
 assert.equal(retry.rows[0].sessionId,id);assert.equal(logs.size,3)
 assert.equal(retry.rows[1].status,'imported')
 assert.doesNotMatch(JSON.stringify(first),/SENTINEL/)
})
test('concurrent preview refused, cancellation and workspace loss retain past rows',async()=>{
 const {deps,logs}=environment(),host=routes(deps,limits)
 const req=()=>new Request('http://local/?workspace=w',{method:'POST',headers:{'content-type':'application/json'},body:file})
 const first=host.definitions[1].fetch(req())
 assert.equal((await host.definitions[1].fetch(req())).status,409)
 const {token}=await (await first).json()
 await host.definitions[3].fetch(new Request('http://local/?workspace=w',{headers:{'x-claude-preview':token}}))
 assert.equal(logs.size,0)
 const abort=new AbortController()
 await assert.rejects(inspectOrImport(deps,[file],'w',limits,true,abort.signal,()=>abort.abort()),{name:'AbortError'})
 assert.equal(logs.size,1)
 let exists=true;const ws=await deps.workspace('w')
 deps.workspace=async()=>exists?ws:undefined
 const r=await inspectOrImport(deps,[file],'w2',limits,true,signal,()=>{exists=false})
 assert.equal(r.rows[0].status,'imported');assert.equal(r.rows[1].reason,'workspace-not-found')
 await host.dispose()
})
