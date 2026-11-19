import {ParseError,defaults,type Row,type Limits} from './types.ts'
import {object,id,date,textValue} from './validate.ts'
import {normalizeMessage,titleText} from './normalize.ts'
import {selectBranch} from './branch.ts'
export * from './types.ts'
export function parseConversation(value:unknown,options:Partial<Limits>={}):Row {
  const limits={...defaults,...options}
  let sourceCount=0
  try {
    const c=object(value), key=id(c.uuid)
    if(!Array.isArray(c.chat_messages))throw new ParseError('invalid-messages')
    sourceCount=c.chat_messages.length
    if(sourceCount>limits.maxMessagesPerConversation)throw new ParseError('too-many-messages')
    const createdAt=date(c.created_at).time,updatedAt=c.updated_at==null?createdAt:date(c.updated_at).time
    const all=c.chat_messages.map(normalizeMessage)
    const {path,branch}=selectBranch(all)
    const messages=path.filter(m=>m.blocks.length>0)
    const firstUser=messages.filter(m=>m.role==='user').flatMap(m=>m.blocks).find(b=>b.type==='text')
    const title=[textValue(c.name),textValue(c.summary),firstUser?.type==='text'?firstUser.text:'',new Date(createdAt).toISOString().slice(0,10)]
      .map(t=>titleText(t,limits.maxTitleBytes)).find(Boolean)!
    // Attachment metadata has no bytes in Claude exports: a path containing
    // only attachment placeholders is not a usable conversation and must not
    // create an empty DSH session (the 55 empty shells include those rows).
    const substantive=messages.some(m=>m.blocks.some(b=>b.type!=='attachment'))
    const status=messages.length?(substantive?'ready':'empty-path'):all.some(m=>m.blocks.length)?'empty-path':'empty'
    return {status,id:key,title,createdAt,updatedAt,sourceCount,messages,branch,ignored:path.reduce((n,m)=>n+m.ignored,0)}
  } catch(error) {
    return {status:'failed',sourceCount,reason:error instanceof ParseError?error.message:'invalid-conversation'}
  }
}
export function parseExport(value:unknown,options:Partial<Limits>={}):Row[] {
  if(!Array.isArray(value))throw new ParseError('invalid-export')
  if(value.length>(options.maxConversations??defaults.maxConversations))throw new ParseError('too-many-conversations')
  return value.map(v=>parseConversation(v,options))
}
