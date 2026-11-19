import {basePath,fail,reason,type Action,type ImportLimits} from './protocol.ts'
import {PreviewSlot,readUpload} from './upload.ts'
import {inspectOrImport,type Services} from './importer.ts'
const headers={'cache-control':'no-store, no-transform','x-content-type-options':'nosniff'}
const json=(data:unknown,status=200)=>Response.json(data,{status,headers})
// DSH 0.2.2-rc.3 Host contract. Its SDK lives in the Desktop ASAR at runtime.
interface ConnectionFetchRoute {
  readonly path:string
  readonly methods:readonly ('GET'|'HEAD'|'POST')[]
  readonly requestBody:'buffered'|'streaming'
  readonly fetch:(request:Request)=>Promise<Response>
}
export function routes(deps:Services,limits:ImportLimits):{definitions:ConnectionFetchRoute[];dispose():Promise<void>}{
  const previews=new PreviewSlot(), lifetime=new AbortController()
  let running:Promise<void>|undefined
  let active:{workspace:string;token:string;cancel:AbortController}|undefined
  async function handle(action:Action,request:Request){
    const url=new URL(request.url)
    const workspace=url.searchParams.get('workspace')??''
    // DSH exact connection.fetch routes dispatch only for the owner principal.
    if(action==='limits')return json({
      maxUploadBytes:limits.maxUploadBytes,
      maxConversations:limits.maxConversations,
      maxMessagesPerConversation:limits.maxMessagesPerConversation,
      maxTitleBytes:limits.maxTitleBytes,
    })
    const token=request.headers.get('x-claude-preview')??''
    if(!workspace)return json({error:'workspace-not-found'},400)
    if(action==='cancel'&&active?.workspace===workspace&&active.token===token){
      active.cancel.abort();await running
      return json({cancelled:true})
    }
    if(running||lifetime.signal.aborted)return json({error:'busy'},409)
    const finished=Promise.withResolvers<void>()
    running=finished.promise
    const release=()=>{running=undefined;finished.resolve()}
    let streaming=false
    try{
      const signal=AbortSignal.any([request.signal,lifetime.signal])
      if(action==='preview'){
        if(previews.busy)fail('busy')
        const media=request.headers.get('content-type')?.split(';')[0]
        if(media!=='application/json'&&media!=='application/octet-stream')fail('unsupported-file')
        const chunks=await readUpload(request,limits.maxUploadBytes,signal)
        const report=await inspectOrImport(deps,chunks,workspace,limits,false,signal)
        signal.throwIfAborted()
        return json({token:previews.store(workspace,chunks),report})
      }
      const ticket=previews.take(workspace,token)
      if(action==='cancel')return json({cancelled:true})
      const cancel=new AbortController()
      active={workspace,token,cancel}
      const combined=AbortSignal.any([signal,cancel.signal])
      const body=new ReadableStream<Uint8Array>({
        start(controller){
          const send=(data:unknown)=>{if(!cancel.signal.aborted)controller.enqueue(Buffer.from(JSON.stringify(data)+'\n'))}
          void inspectOrImport(deps,ticket.chunks,workspace,limits,true,combined,done=>send({done}))
            .then(report=>send({report}),error=>send({error:reason(error)}))
            .finally(()=>{active=undefined;try{controller.close()}catch{/* Reader disconnected. */}release()})
        },
        cancel(){cancel.abort()}
      })
      streaming=true
      return new Response(body,{headers:{...headers,'content-type':'application/x-ndjson'}})
    }catch(error){
      const code=reason(error)
      return json({error:code},code==='too-large'?413:code==='busy'?409:400)
    }finally{if(!streaming)release()}
  }
  return {
    definitions:(['limits','preview','confirm','cancel'] as const).map(action=>({
      path:basePath+action,
      methods:[action==='limits'?'GET':'POST'],
      requestBody:action==='preview'?'streaming':'buffered',
      fetch:(request:Request)=>handle(action,request)
    })),
    async dispose(){lifetime.abort();previews.clear();await running}
  }
}
