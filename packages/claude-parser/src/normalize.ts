import type {Block,Message} from './types.ts'
import {ParseError} from './types.ts'
import {object,id,date,list,textValue} from './validate.ts'
import type {Dict} from './validate.ts'
const roots=new Set(['','00000000-0000-0000-0000-000000000000','00000000-0000-4000-8000-000000000000'])
function attachment(item:Dict):Block {
  const file=textValue(item.file_name)||textValue(item.filename)||textValue(item.name)||textValue(item.type)||'file'
  const label=file.split(/[\\/]/).pop()||'file'
  return {type:'attachment',text:'[附件：'+label+'，原导出无文件内容]'}
}
function resultText(v:unknown):string {
  if(typeof v==='string')return v
  if(Array.isArray(v))return v.map(item=>{
    if(typeof item==='string')return item
    if(item && typeof item==='object' && item.type==='text') return textValue(item.text)
    if(item && typeof item==='object' && ['image','document'].includes(item.type)) return '[附件，原导出无文件内容]'
    return ''
  }).filter(Boolean).join('\n')
  return v==null?'':JSON.stringify(v)
}
export function normalizeMessage(value:unknown):Message {
  const m=object(value)
  if(m.sender!=='human'&&m.sender!=='assistant')throw new ParseError('invalid-role')
  const role=m.sender==='human'?'user':'assistant'
  const parent=m.parent_message_uuid
  const output:Block[]=[]
  let ignored=0, allowFlat=true
  for(const raw of list(m.content)){
    const b=object(raw)
    switch(b.type){
      case 'text': if(textValue(b.text).trim())output.push({type:'text',text:textValue(b.text)}); break
      case 'thinking':
        allowFlat=false
        if(role==='assistant'&&textValue(b.thinking).trim())output.push({type:'reasoning',text:textValue(b.thinking)})
        break
      case 'tool_use':
        allowFlat=false
        if(!textValue(b.name).trim())throw new ParseError('invalid-tool')
        output.push({type:'call',id:textValue(b.id)||textValue(b.tool_use_id)||undefined,name:textValue(b.name),args:JSON.stringify(b.input??{})})
        break
      case 'tool_result':
        allowFlat=false
        output.push({type:'result',id:textValue(b.tool_use_id)||undefined,text:resultText(b.content),error:b.is_error===true})
        break
      case 'image': case 'document': output.push(attachment(b)); break
      default: ignored++; allowFlat=false
    }
  }
  if(!output.length&&allowFlat&&textValue(m.text).trim())output.push({type:'text',text:textValue(m.text)})
  for(const raw of [...list(m.attachments),...list(m.files)])output.push(attachment(typeof raw==='string'?{name:raw}:object(raw)))
  return {id:id(m.uuid),parent:parent==null||roots.has(parent as string)?null:id(parent),
    ...date(m.created_at),role,blocks:output,ignored}
}
export function titleText(input:string,budget:number):string {
  const clean=input.replace(/(?:\x1b\]|\x9d)[\s\S]*?(?:\x07|\x1b\\|$)/g,'')
    .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g,'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g,'')
    .replace(/\s+/gu,' ').trim()
  let title='',bytes=0
  for(const ch of clean){
    const cp=ch.codePointAt(0)!
    bytes+=cp<128?1:cp<2048?2:cp<65536?3:4
    if(bytes>budget)break
    title+=ch
  }
  return title.trimEnd()
}
