import type {Block,Conversation,Message} from '../../claude-parser/src/types.ts'
export interface SeedEvent {
  type:string; seq:number; time:number; data:Record<string,unknown>
  surfaceOp?:'append'; sourceEventSeqs?:number[]
}
export interface Header {id:string; version:number; createdAt:number; cwd:string; isSeeded:false}
type Call=Extract<Block,{type:'call'}>
type Result=Extract<Block,{type:'result'}>

// Only native pairs with uninterrupted results can safely be replayed to a provider.
function pairTools(messages:Message[]){
  const pairs=new Map<Block,string>()
  let serial=0
  for(const [i,m] of messages.entries()){
    if(m.role!=='assistant')continue
    const calls=m.blocks.filter((b):b is Call=>b.type==='call')
    if(!calls.length)continue
    const results:Result[]=[]
    scan: for(let j=i+1;j<messages.length&&messages[j].role==='user';j++){
      for(const b of messages[j].blocks){
        if(b.type!=='result')break scan
        results.push(b)
      }
    }
    // An unpaired result among native results would introduce a user message in
    // the middle of a pending multi-call. Keep the ambiguous batch as history.
    const matching=new Map<Result,Call>()
    for(const r of results){
      const candidates=r.id?calls.filter(c=>c.id===r.id):
        calls.length===1&&!calls[0].id&&results.length===1&&messages[i+1].blocks[0]===r?calls:[]
      if(candidates.length===1)matching.set(r,candidates[0])
    }
    if(matching.size!==results.length||new Set(matching.values()).size!==matching.size)continue
    for(const [result,call] of matching){
      const key='claude_call_'+(++serial)
      pairs.set(call,key);pairs.set(result,key)
    }
  }
  return pairs
}
export function makeSeed(row:Conversation,sessionId:string){
  const pairs=pairTools(row.messages), events:SeedEvent[]=[]
  const calls=new Map<string,number>()
  let time=row.createdAt,turn=0,step=0,open=false,answered=false,degraded=0
  function add(type:string,data:Record<string,unknown>,surface=false,source?:number){
    const seq=events.length
    events.push({type,seq,time,data,...(surface?{surfaceOp:'append' as const}:{}),...(source===undefined?{}:{sourceEventSeqs:[source]})})
    return seq
  }
  const messageId=()=>sessionId+'-'+events.length
  function endTurn(){
    if(!open)return
    add('step/end',{turn,step})
    add('turn/end',{turn,reason:answered?{kind:'completed'}:{kind:'error',error:{code:'CLAUDE_NO_REPLY',message:'No reply in export'}}})
    open=false
  }
  function startTurn(){
    turn++;step=1;open=true;answered=false
    add('turn/start',{turn});add('step/start',{turn,step})
    if(turn===1)add('system/message',{turn,step,message:{id:messageId(),role:'system',source:{kind:'system-prompt'},content:[]}},true)
  }
  for(const m of row.messages){
    const rest=m.blocks.filter(b=>b.type!=='result'||!pairs.has(b))
    const isPrompt=m.role==='user'&&rest.length>0
    // Commit native results before any ordinary text from the same human message.
    for(const b of m.blocks){
      if(b.type!=='result'||!pairs.has(b))continue
      time=Math.max(time,m.time)
      const callId=pairs.get(b)!
      add('tool/result',{turn,step,message:{id:messageId(),role:'tool',source:{kind:'tool',callId},toolCallId:callId,
        isError:b.error,content:[{type:'text',text:b.text}]}},true,calls.get(callId))
    }
    if(!rest.length)continue
    if(isPrompt)endTurn()
    if(!open){
      if(turn)time=Math.max(time,m.time)
      startTurn()
    }else if(m.role==='assistant'&&answered){
      add('step/end',{turn,step});step++;time=Math.max(time,m.time);add('step/start',{turn,step})
    }
    time=Math.max(time,m.time)
    const content=rest.map(b=>{
      if(b.type==='call'&&pairs.has(b))return {type:'tool-call',id:pairs.get(b)!,name:b.name,arguments:b.args}
      if(b.type==='call'){degraded++;return {type:'text',text:'[历史工具调用 '+b.name+'] '+b.args}}
      if(b.type==='result'){degraded++;return {type:'text',text:'[历史工具结果] '+b.text}}
      return {type:b.type==='reasoning'?'reasoning':'text',text:b.text}
    })
    const assistant=m.role==='assistant'
    const source=assistant?{kind:'model',provider:'claude-export',model:'claude-export'}:{kind:'user'}
    const message={id:messageId(),role:m.role,source,content}
    if(assistant)add('assistant/message',{turn,step,message,stream:[]},true)
    else add('user/message',message,true)
    for(const b of rest){
      if(b.type!=='call'||!pairs.has(b))continue
      const callId=pairs.get(b)!
      calls.set(callId,add('tool/call',{turn,step,callId,name:b.name,arguments:b.args}))
    }
    if(assistant)answered=true
  }
  endTurn()
  add('session/title',{title:row.title,messageSeqs:[],source:{kind:'user'}})
  return {events,degraded}
}
