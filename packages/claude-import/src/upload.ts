import {randomUUID} from 'node:crypto'
import {setImmediate as yieldToHost} from 'node:timers/promises'
import {fail} from './protocol.ts'

// Keep bounded raw chunks. Only one top-level array element is decoded at a time.
export async function readUpload(request:Request,limit:number,signal:AbortSignal):Promise<Uint8Array[]> {
  if(Number(request.headers.get('content-length'))>limit)fail('too-large')
  if(!request.body)fail('invalid-export')
  const reader=request.body.getReader(),chunks:Uint8Array[]=[]
  const abort=()=>{void reader.cancel().catch(()=>{})}
  signal.addEventListener('abort',abort,{once:true})
  try{
    let size=0
    for(;;){
      signal.throwIfAborted()
      const {done,value}=await reader.read()
      signal.throwIfAborted()
      if(done)return chunks
      size+=value.length
      if(size>limit){await reader.cancel();fail('too-large')}
      if(value.length)chunks.push(value)
    }
  }finally{signal.removeEventListener('abort',abort);reader.releaseLock()}
}
const whitespace=(b:number)=>b===32||b===9||b===10||b===13
export async function* records(chunks:Uint8Array[],limit:number,signal:AbortSignal):AsyncGenerator<unknown>{
  let phase:'start'|'item'|'end'='start', depth=0, quoted=false, escape=false
  let needsItem=false, hasValue=false, count=0, scanned=0
  let pieces:Uint8Array[]=[]
  const decode=()=>{
    if(++count>limit)fail('too-many-conversations')
    try{
      const bytes=pieces.length===1?pieces[0]:Buffer.concat(pieces)
      return JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes))
    }catch{fail('invalid-json')}
    finally{pieces=[]}
  }
  for(const chunk of chunks){
    let start=0
    for(let i=0;i<chunk.length;i++){
      if(++scanned>=1024*1024){scanned=0;await yieldToHost();signal.throwIfAborted()}
      const b=chunk[i]
      if(phase!=='item'){
        if(whitespace(b))continue
        if(phase==='start'&&b===91){phase='item';start=i+1;continue}
        fail('invalid-export')
      }
      if(quoted){
        if(escape)escape=false
        else if(b===92)escape=true
        else if(b===34)quoted=false
        continue
      }
      if(!depth&&(b===44||b===93)){
        if(i>start)pieces.push(chunk.subarray(start,i))
        if(hasValue){signal.throwIfAborted();yield decode()}
        else if(b===44||needsItem)fail('invalid-json')
        if(b===93)phase='end'
        needsItem=b===44;hasValue=false;start=i+1
        continue
      }
      if(!hasValue&&whitespace(b)){start=i+1;continue}
      hasValue=true
      if(b===34)quoted=true
      else if(b===123||b===91)depth++
      else if(b===125||b===93){if(--depth<0)fail('invalid-json')}
    }
    if(phase==='item'&&start<chunk.length)pieces.push(chunk.subarray(start))
  }
  signal.throwIfAborted()
  if(String(phase)!=='end')fail('invalid-json')
}

export interface Ticket {token:string;workspaceId:string;chunks:Uint8Array[]}
export class PreviewSlot {
  private current?:Ticket
  private timer?:ReturnType<typeof setTimeout>
  store(workspaceId:string,chunks:Uint8Array[],ttl=5*60_000){
    if(this.current)fail('busy')
    const token=randomUUID()
    this.current={token,workspaceId,chunks}
    this.timer=setTimeout(()=>this.clear(),ttl)
    this.timer.unref()
    return token
  }
  get busy(){return Boolean(this.current)}
  take(workspaceId:string,token:string){
    if(!this.current||this.current.token!==token||this.current.workspaceId!==workspaceId)fail('invalid-preview')
    const ticket=this.current
    this.clear()
    return ticket
  }
  clear(){if(this.timer)clearTimeout(this.timer);this.current=undefined}
}
