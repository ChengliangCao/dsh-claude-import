import {randomUUID} from 'node:crypto'
import {setImmediate as yieldToHost} from 'node:timers/promises'
import {parseConversation} from '../../claude-parser/src/index.ts'
import {makeSeed,type Header,type SeedEvent} from './seed.ts'
import {records} from './upload.ts'
import {fail,type ImportLimits,type Report,type ReportRow} from './protocol.ts'
import {digest,readComplete,sourceKey,type ImportRecord,type ImportIndex,type Persistence} from './storage.ts'

export interface Workspace {path:string;attachSession(id:string):Promise<void>}
export interface Services {
  workspace(id:string):Promise<Workspace|undefined>; index:ImportIndex; persistence:Persistence; version:number
  validate(header:Header,events:SeedEvent[]):void
  project?(header:Header,events:SeedEvent[]):unknown
}
export async function inspectOrImport(deps:Services,chunks:Uint8Array[],workspaceId:string,limits:ImportLimits,
  write:boolean,signal:AbortSignal,onRow?:(done:number)=>void):Promise<Report>{
  const report:Report={workspaceId,rows:[],branches:[]}, seen=new Set<string>()
  if(!await deps.workspace(workspaceId))fail('workspace-not-found')
  for await(const raw of records(chunks,limits.maxConversations,signal)){
    signal.throwIfAborted()
    const row=parseConversation(raw,limits)
    const item:ReportRow={position:report.rows.length+1,status:row.status,sourceCount:row.sourceCount,selectedCount:0}
    report.rows.push(item)
    if(row.status==='failed')item.reason=row.reason
    else{
      Object.assign(item,{id:row.id,title:row.title,selectedCount:row.messages.length,lastTime:row.branch.lastTime,ignored:row.ignored})
      if(row.branch.forks.length)report.branches.push({...row.branch,id:row.id,title:row.title})
      if(row.status==='ready'){
        const key=sourceKey(workspaceId,row.id)
        const workspace=await deps.workspace(workspaceId)
        let record:ImportRecord|undefined, reserved=false
        try{
          if(!workspace){item.status='failed';item.reason='workspace-not-found';onRow?.(report.rows.length);continue}
          record=deps.index.get(key)
          if(record?.state==='complete'||seen.has(key)){
            item.status='duplicate'
            item.sessionId=record?.sessionId
          }else{
            const id=record?.sessionId??randomUUID()
            const header:Header={id,version:deps.version,createdAt:row.createdAt,cwd:workspace.path,isSeeded:false}
            const seed=makeSeed(row,id)
            item.degraded=seed.degraded
            deps.validate(header,seed.events)
            if(write){
              signal.throwIfAborted()
              item.sessionId=id
              // Finish this unit once reserved, even when cancellation arrives.
              // No cancellation window between a durable append and the index.
              const pending=record??{sessionId:id,state:'pending',count:seed.events.length,digest:digest(seed.events),createdAt:row.createdAt,updatedAt:row.updatedAt}
              if(!record)await deps.index.put(key,pending)
              reserved=true
              const existing=record?await readComplete(deps.persistence,pending,workspace.path):undefined
              if(existing===null||(existing===undefined&&record&&digest(seed.events)!==pending.digest)){
                item.status='recovery';item.reason='incomplete-session'
              }else{
                if(!existing){
                  const handle=await deps.persistence.create(header)
                  try{await handle.append(seed.events);await handle.flush()}finally{await handle.close()}
                }
                await deps.project?.(existing?.header??header,existing?.events??seed.events)
                await workspace.attachSession(id)
                await deps.index.put(key,{...pending,state:'complete'})
                item.status='imported'
              }
            }else if(record){item.status='recovery';item.reason='pending-import';item.sessionId=id}
          }
          if(item.status==='imported'||item.status==='ready'||item.status==='recovery')seen.add(key)
        }catch{
          signal.throwIfAborted()
          item.status=reserved||record?.state==='pending'?'recovery':'failed'
          item.reason=item.status==='recovery'?'pending-import':'invalid-or-unwritable-session'
        }
      }
    }
    onRow?.(report.rows.length)
    await yieldToHost()
  }
  return report
}
