import {createRequire} from 'node:module'
import {join} from 'node:path'
import {stat} from 'node:fs/promises'
import {routes} from './routes.ts'
import {assessDshCompatibility} from './compat.ts'
import type {ImportLimits} from './protocol.ts'
import type {ImportIndex,Persistence} from './storage.ts'
import type {Header,SeedEvent} from './seed.ts'
import type {Workspace} from './importer.ts'

// Resolve runtime services from the running Harness installation, including
// Desktop's ASAR. All records are written through injected services.
const resourceDir=(process as NodeJS.Process & {resourcesPath?:string}).resourcesPath
const install=process.env.DSH_INSTALL_DIR??(resourceDir&&join(resourceDir,'app.asar/dsh/node_modules/@deepseek-ai/dsh'))
const runtime=createRequire(install?join(install,'package.json'):import.meta.url)
const sessionModule=runtime('@deepseek-ai/dsh-session')
const storageModule=runtime('@deepseek-ai/dsh-storage-domain')
const schemaModule=runtime('@deepseek-ai/schemastery')
const zodModule=runtime('zod')
const dshVersion=runtime('@deepseek-ai/dsh-session/package.json').version
const compatibility=assessDshCompatibility({
  version:dshVersion,session:sessionModule,storageDomain:storageModule,schema:schemaModule,zod:zodModule
})
if(!compatibility.ok)throw new Error(
  'claude-import: incompatible DSH '+dshVersion+' (missing '+compatibility.missing.join(', ')+')'
)
if(!compatibility.tested)console.warn(
  'claude-import: untested DSH version '+dshVersion+'; required APIs are present, loading in compatibility mode'
)
const {checkSessionLog,SESSION_FORMAT_VERSION}=sessionModule
const Schema=schemaModule
const {defineDomain,domainTable}=storageModule
const {z}=zodModule
const indexDomain=defineDomain({name:'claude_import',version:1,tables:{sources:domainTable(z.object({
  sessionId:z.string(),state:z.enum(['pending','complete']),count:z.number().int().positive(),digest:z.string(),
  createdAt:z.number(),updatedAt:z.number()
}))}})
export const name='claude-import'
export const inject=['connection','workspaceRegistry','sessionData','storageDomain']
export const Config=Schema.object(Object.fromEntries(Object.entries({
  maxUploadBytes:512*1024*1024,maxConversations:1000,maxMessagesPerConversation:5000,maxTitleBytes:80
}).map(([key,n])=>[key,Schema.natural().min(1).default(n)])))
interface WritableSessionData {
  append(events:SeedEvent[]):Promise<void>
  flush():Promise<void>
  close():Promise<void>
}
interface ReadableSessionData {
  header:Header
  readEvents(from?:number,to?:number):Promise<SeedEvent[]>
  close?():Promise<void>
}
interface Host {
  workspaceRegistry:{get(id:string):Workspace|undefined}
  storageDomain:{open(spec:unknown):Promise<{table(name:string):ImportIndex;close():Promise<void>}>}
  sessionData:{
    create(header:Header,options:{seed:SeedEvent[]}):Promise<WritableSessionData>
    open(id:string,options:{mode:'read'}):Promise<ReadableSessionData>
  }
  connection:{fetch:{register(route:ReturnType<typeof routes>['definitions'][number]):()=>Promise<void>}}
  effect(register:()=>()=>Promise<void>,label:string):unknown
}
export async function apply(ctx:Host,config:ImportLimits){
  const domain=await ctx.storageDomain.open(indexDomain)
  // DSH 0.3 session data owns validation, persistence and seed storage. Keep the
  // importer's existing Persistence face so the import/recovery logic is shared.
  const persistence:Persistence={
    async create(header){
      const data=await ctx.sessionData.create(header,{seed:[]})
      return {
        append:async events=>{await data.append(events)},
        flush:async()=>{await data.flush()},
        close:async()=>{await data.close()},
      }
    },
    async open(id,mode){
      const data=await ctx.sessionData.open(id,{mode})
      return {
        header:data.header,
        read:async(offset=0,length)=>{
          const end=length===undefined?undefined:offset+length
          return {events:await data.readEvents(offset,end)}
        },
        close:async()=>{if(typeof data.close==='function')await data.close()},
      }
    },
    async stat(id){
      try{await ctx.sessionData.open(id,{mode:'read'});return true}
      catch(error){
        if((error as {name?:string})?.name==='SessionPersistenceNotFoundError')return undefined
        throw error
      }
    },
  }
  const host=routes({
    workspace:async id=>{
      const ws=ctx.workspaceRegistry.get(id)
      if(!ws)return undefined
      try{return (await stat(ws.path)).isDirectory()?ws:undefined}catch{return undefined}
    },
    index:domain.table('sources'),persistence,version:SESSION_FORMAT_VERSION,
    validate:(h,e)=>{checkSessionLog(h.id,h,e,0,'snapshot')},
  },config)
  ctx.effect(()=>async()=>{await host.dispose();await domain.close()},'claude-import: release uploads and index')
  ctx.effect(()=>{
    const disposers=host.definitions.map(definition=>ctx.connection.fetch.register(definition))
    return async()=>{for(const dispose of disposers.reverse())await dispose()}
  },'claude-import: exact Fetch routes')
}
