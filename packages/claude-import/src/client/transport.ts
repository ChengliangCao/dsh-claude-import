import {basePath,type Action,type ImportLimits,type Preview,type Report} from '../protocol.ts'
export type Carrier=(url:string,init:RequestInit)=>Promise<Response>
export function transport(base:string,fetcher:Carrier){
  // Keep a bare origin (or a prefix without a trailing slash) from swallowing
  // the last URL segment when the API path is resolved relative to it.
  const root=base.endsWith('/')?base:base+'/'
  async function request(action:Action,workspace='',token='',body?:Blob,signal?:AbortSignal){
    const url=new URL(basePath.slice(1)+action,root)
    if(workspace)url.searchParams.set('workspace',workspace)
    const headers=new Headers()
    if(token)headers.set('x-claude-preview',token)
    if(body)headers.set('content-type','application/json')
    const response=await fetcher(url.href,{method:action==='limits'?'GET':'POST',headers:Object.fromEntries(headers),
      ...(body?{body}:{}),signal,cache:'no-store'})
    if(!response.ok){
      if(response.status===403||response.status===401)throw new Error('owner-only')
      const data=await response.json().catch(()=>null)
      throw new Error(typeof data?.error==='string'?data.error:'connection-error')
    }
    return response
  }
  return {
    limits:async(signal?:AbortSignal):Promise<ImportLimits>=>(await request('limits','','',undefined,signal)).json(),
    preview:async(workspace:string,file:Blob,signal:AbortSignal):Promise<Preview>=>(await request('preview',workspace,'',file,signal)).json(),
    cancel:async(workspace:string,token:string)=>{await request('cancel',workspace,token)},
    async confirm(workspace:string,token:string,signal:AbortSignal,progress:(n:number)=>void):Promise<Report>{
      const response=await request('confirm',workspace,token,undefined,signal)
      if(!response.body)throw new Error('connection-error')
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending='',report:Report|undefined
      try{
        for(;;){
          const {value,done}=await reader.read()
          if(done)break
          pending+=value
          let end
          while((end=pending.indexOf('\n'))!==-1){
            const line=JSON.parse(pending.slice(0,end))
            pending=pending.slice(end+1)
            if(report)throw new Error('connection-error')
            if(typeof line.error==='string')throw new Error(line.error)
            if(Number.isSafeInteger(line.done))progress(line.done)
            else if(Array.isArray(line.report?.rows)&&Array.isArray(line.report.branches))report=line.report
            else throw new Error('connection-error')
          }
        }
        if(pending.trim()||!report)throw new Error('connection-error')
        return report
      }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
    }
  }
}
export type Api=ReturnType<typeof transport>
