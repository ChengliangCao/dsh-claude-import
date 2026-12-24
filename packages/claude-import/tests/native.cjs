// Uses only a new temporary composition. Never connects to the desktop profile.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {createRequire}=require('node:module')
const {Readable}=require('node:stream')
const {createInterface}=require('node:readline')
const install=process.env.DSH_INSTALL_DIR??path.resolve(path.dirname(process.execPath),'../Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh')
process.env.DSH_INSTALL_DIR=install
const hostRequire=createRequire(path.join(install,'package.json'))
const moduleOf=n=>hostRequire('@deepseek-ai/dsh-'+n)
const {Context}=hostRequire('@deepseek-ai/cordis')
const {Session}=moduleOf('session-store')
const importer=require('../dist/index.js')
async function compose(root){
 const ctx=new Context(),fibers=[]
 async function mount(plugin,config){const f=ctx.plugin(plugin,config);fibers.push(f);await f.await();return f}
 for(const [name,config] of [
  ['storage',{}],['storage-json',{root:path.join(root,'domain')}],
  ['storage-domain',{backend:'json'}],
  ['session-persistence-jsonl',{root:path.join(root,'logs'),compression:'none',listConcurrency:2}],
  ['session-data-persisted',{}],
  ['session-store',{}],
  ['workspace',{}]]){
    const mod=moduleOf(name);await mount(mod.default??mod,config)
 }
 await mount(moduleOf('host-webserver').default,{host:'127.0.0.1',port:0})
 await mount(moduleOf('client-connection'),{})
 const stop=async()=>{for(const f of fibers.reverse())await f.dispose()}
 return {ctx,stop,mount}
}
async function openHttpClient({ctx,mount},dir,workspaceId){
 await mount(moduleOf('credentials-local').default,{path:path.join(dir,'credentials.yaml')})
 await mount(moduleOf('host-webserver').default,{host:'127.0.0.1',port:0})
 // The fixture exceeds the buffered-body cap, so preview can only pass as a streaming upload.
 await mount(moduleOf('client-connection'),{maxRequestBodyBytes:128})
 await mount({inject:['webServer','connection'],apply(c){
   c.effect(()=>c.webServer.register({kind:'exact',path:'/',handler(req,res){
     if(c.connection.authorizeIndex(req,res))res.end()
   }}),'test: isolated owner sign-in')
 }})
 const origin=ctx.webServer.getOrigin()
 const login=await fetch(ctx.connection.authenticatedUrl(origin),{redirect:'manual'})
 assert.equal(login.status,303)
 const cookie=login.headers.getSetCookie()[0].split(';')[0]
 return (action,body,token)=>{
   const url=new URL('/api/claude-import/'+action,origin)
   url.searchParams.set('workspace',workspaceId)
   const headers={cookie}
   if(token)headers['x-claude-preview']=token
   if(body)headers['content-type']='application/json'
   return fetch(url,{method:action==='limits'?'GET':'POST',headers,body,duplex:'half'})
 }
}
// The browser boot is verified in the running Desktop; this isolated test
// checks the manifest/client artifact that boot consumes.
async function verifyClientBoot(){
 const pkg=JSON.parse(await fs.readFile(path.resolve(__dirname,'../package.json'),'utf8'))
 const inject=pkg.dsh?.client?.inject??[]
 assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-settings'))
 assert.ok(inject.includes('@deepseek-ai/dsh-client-ui-renderer'))
 await fs.access(path.resolve(__dirname,'../dist/client.js'))
 console.log('DSH client manifest: settings/renderer injections declared; built client bundle present.')
}
async function main(){
 await verifyClientBoot()
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'claude-dsh-test-'))
 let stop
 try{
 const first=await compose(dir);stop=first.stop
 const {ctx}=first,ws=await ctx.workspaceRegistry.create(dir,'Synthetic')
 const carrier=ctx.connection.createSharedFetchHandler('/api')
 const call=(action,body,token,peer=ctx.connection.browserPeer)=>{
   const url=new URL('http://local/api/claude-import/'+action); url.searchParams.set('workspace',ws.id)
   const headers={'content-type':'application/json'}; if(token)headers['x-claude-preview']=token
   return carrier.fetch(new Request(url,{method:action==='limits'?'GET':'POST',headers,...(body?{body}:{})}),peer)
 }
 const limits={maxUploadBytes:20000,maxConversations:100,maxMessagesPerConversation:100,maxTitleBytes:80}
 const plugin=await first.mount(importer,limits)
 const bytes=await fs.readFile(path.resolve(__dirname,'../../../fixtures/conversations.sample.json'))
 async function checkLimits(){
   const response=await call('limits')
   assert.equal(response.status,200)
   assert.match(response.headers.get('content-type'),/^application\/json\b/)
   assert.deepEqual(await response.json(),limits)
 }
 await checkLimits()
 for(const action of ['limits','preview','confirm','cancel']){
   const request=new Request('http://local/api/claude-import/'+action,{method:action==='limits'?'GET':'POST'})
   assert.equal(carrier.requestBodyMode({method:request.method,url:new URL(request.url)}),
     action==='preview'?'streaming':'buffered')
   // Exercise the guest Peer gate separately from the signed-in browser's HTTP requests.
   assert.equal((await carrier.fetch(request,{principal:{kind:'guest'}})).status,403)
 }
 async function upload(){
   const response=await call('preview',bytes)
   assert.equal(response.status,200)
   return response.json()
 }
 const preview=await upload()
 assert.equal(preview.report.rows.filter(r=>r.status==='ready').length,3)
 assert.equal((await ctx.sessionPersistence.list()).length,0)
 const confirmed=await call('confirm',undefined,preview.token)
 assert.equal(confirmed.status,200)
 assert.match(confirmed.headers.get('content-type'),/^application\/x-ndjson\b/)
 const lines=[]
 for await(const line of createInterface({input:Readable.fromWeb(confirmed.body)}))lines.push(JSON.parse(line))
 const {report}=lines.pop()
 assert.deepEqual(lines,[{done:1},{done:2},{done:3},{done:4}])
 const {rows,branches}=report
 assert.equal(rows.reduce((sum,row)=>sum+row.selectedCount,0),12)
 assert.deepEqual(branches.map(branch=>branch.forks.length),[1])
 assert.deepEqual(rows.map(r=>r.status),['imported','imported','empty','imported'])
 assert.equal(ws.sessionIds.length,3)
 const ids=rows.filter(r=>r.sessionId).map(r=>r.sessionId)
 const secondPreview=await upload()
 assert.equal(secondPreview.report.rows.filter(r=>r.status==='duplicate').length,3)
 const cancelled=await call('cancel',undefined,secondPreview.token)
 assert.equal(cancelled.status,200)
 assert.deepEqual(await cancelled.json(),{cancelled:true})
 const reused=await call('confirm',undefined,secondPreview.token)
 assert.equal(reused.status,400)
 assert.deepEqual(await reused.json(),{error:'invalid-preview'})
 await plugin.dispose()
 assert.equal((await call('limits')).status,404)
 await first.mount(importer,limits)
 await checkLimits()
 assert.equal((await ctx.sessionPersistence.list()).length,3)
 await stop();stop=undefined
 const second=await compose(dir);stop=second.stop
 assert.equal(second.ctx.workspaceRegistry.get(ws.id).sessionIds.length,3)
 for(const [i,id] of ids.entries()){
   const data=await second.ctx.sessionData.open(id,{mode:'write'})
   try{
     const messages=Session.fromData(data,{mode:'restore'}).deriveMessages()
     assert.equal(messages.length,[6,4,2][i])
     if(!i){
       assert.deepEqual(messages.map(m=>m.role),['user','assistant','user','assistant','tool','assistant'])
       assert.equal(messages[1].content[0].type,'reasoning')
     }
   }finally{await data.close()}
 }
 console.log('DSH shared Fetch: limits JSON, streamed preview and confirmation, cancel, 404 on unload and recovery on remount passed.')
 console.log('DSH sessions: 3 imported, 1 empty, 12 messages, 1 branch/1 fork, duplicate preview and cold workspace reopen passed.')
 }finally{try{await stop?.()}finally{await fs.rm(dir,{recursive:true,force:true})}}
}
main().catch(e=>{console.error(e);process.exitCode=1})
