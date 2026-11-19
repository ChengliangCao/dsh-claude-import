import {createHash} from 'node:crypto'
import type {Header,SeedEvent} from './seed.ts'
export interface ImportRecord {
  sessionId:string; state:'pending'|'complete'; count:number; digest:string; createdAt:number; updatedAt:number
}
export interface ImportIndex {
  get(key:string):ImportRecord|undefined
  put(key:string,value:ImportRecord):Promise<void>
}
export interface ReadHandle {header:Header; read(offset?:number,length?:number):Promise<{events:SeedEvent[]}>;close():Promise<void>}
export interface WriteHandle {append(events:SeedEvent[]):Promise<void>;flush():Promise<void>;close():Promise<void>}
export interface Persistence {
  create(header:Header):Promise<WriteHandle>
  open(id:string,mode:'read'):Promise<ReadHandle>
  stat(id:string):Promise<unknown>
}
export function sourceKey(workspace:string,source:string) {
  return createHash('sha256').update(JSON.stringify([workspace,source])).digest('hex')
}
// Storage codecs can reorder object keys. Hash canonical rows independently so
// recovery also works after the user has appended to a complete import.
export function digest(events:SeedEvent[]){
  const hash=createHash('sha256')
  for(const event of events)hash.update(JSON.stringify(event,(_key,value)=>
    value!==null&&typeof value==='object'&&!Array.isArray(value)?
      Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)+'\n')
  return hash.digest('hex')
}
export async function readComplete(persistence:Persistence,record:ImportRecord,cwd:string){
  if(!await persistence.stat(record.sessionId))return undefined
  const h=await persistence.open(record.sessionId,'read')
  try{
    const {events}=await h.read(0,record.count)
    if(h.header.cwd!==cwd||h.header.createdAt!==record.createdAt||events.length!==record.count||digest(events)!==record.digest)return null
    return {header:h.header,events}
  }finally{await h.close()}
}
