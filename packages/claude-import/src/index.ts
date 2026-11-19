import {createRequire} from 'node:module'
import {join} from 'node:path'
import {stat} from 'node:fs/promises'
import {routes} from './routes.ts'
import type {ImportLimits} from './protocol.ts'
import type {ImportIndex,Persistence} from './storage.ts'
import type {Header,SeedEvent} from './seed.ts'
import type {Workspace} from './importer.ts'

// Resolve runtime services from the running Harness installation, including
// Desktop's ASAR. All records are written through injected services.
const resourceDir=(process as NodeJS.Process & {resourcesPath?:string}).resourcesPath
const install=process.env.DSH_INSTALL_DIR??(resourceDir&&join(resourceDir,'app.asar/dsh/node_modules/@deepseek-ai/dsh'))
const runtime=createRequire(install?join(install,'package.json'):import.meta.url)
if(runtime('@deepseek-ai/dsh-session/package.json').version!=='0.2.2-rc.3')throw new Error('claude-import: unsupported DSH version')
const {Session,SESSION_FORMAT_VERSION}=runtime('@deepseek-ai/dsh-session')
const Schema=runtime('@deepseek-ai/schemastery')
const {defineDomain,domainTable}=runtime('@deepseek-ai/dsh-storage-domain')
const {z}=runtime('zod')
const indexDomain=defineDomain({name:'claude_import',version:1,tables:{sources:domainTable(z.object({
  sessionId:z.string(),state:z.enum(['pending','complete']),count:z.number().int().positive(),digest:z.string(),
  createdAt:z.number(),updatedAt:z.number()
}))}})
export const name='claude-import'
export const inject=['connection','workspaceRegistry','sessionPersistence','storageDomain']
export const Config=Schema.object(Object.fromEntries(Object.entries({
  maxUploadBytes:512*1024*1024,maxConversations:1000,maxMessagesPerConversation:5000,maxTitleBytes:80
}).map(([key,n])=>[key,Schema.natural().min(1).default(n)])))
interface Host {
  workspaceRegistry:{get(id:string):Workspace|undefined}
  storageDomain:{open(spec:unknown):Promise<{table(name:string):ImportIndex;close():Promise<void>}>}
  sessionPersistence:Persistence
  get(key:'sessionProjectionCache'):{coldSnapshot(h:Header,cut:number,e:SeedEvent[]):unknown}|undefined
  connection:{fetch:{register(route:ReturnType<typeof routes>['definitions'][number]):()=>Promise<void>}}
  effect(register:()=>()=>Promise<void>,label:string):unknown
}
export async function apply(ctx:Host,config:ImportLimits){
  const domain=await ctx.storageDomain.open(indexDomain)
  const host=routes({
    workspace:async id=>{
      const ws=ctx.workspaceRegistry.get(id)
      if(!ws)return undefined
      try{return (await stat(ws.path)).isDirectory()?ws:undefined}catch{return undefined}
    },
    index:domain.table('sources'),persistence:ctx.sessionPersistence,version:SESSION_FORMAT_VERSION,
    validate:(h,e)=>{Session.create(h.id,e,h)},
    project:(h,e)=>ctx.get('sessionProjectionCache')?.coldSnapshot(h,0,e)
  },config)
  ctx.effect(()=>async()=>{await host.dispose();await domain.close()},'claude-import: release uploads and index')
  ctx.effect(()=>{
    const disposers=host.definitions.map(definition=>ctx.connection.fetch.register(definition))
    return async()=>{for(const dispose of disposers.reverse())await dispose()}
  },'claude-import: exact Fetch routes')
}
