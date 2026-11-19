import test from 'node:test'
import assert from 'node:assert/strict'
import {parseConversation} from '../src/index.ts'
const time='2026-02-01T00:00:00Z'
const msg=(id,parent,content,extra={})=>({uuid:id,parent_message_uuid:parent,sender:'human',created_at:time,content,...extra})
const row=(messages,opts)=>parseConversation({uuid:'conv',created_at:time,chat_messages:messages},opts)
const visible=[{type:'text',text:'hello'}]
test('mixed root sentinels, multiple roots, empty paths and intermediate nodes',()=>{
  const a=msg('a','00000000-0000-0000-0000-000000000000',[])
  const b=msg('b',null,visible)
  assert.equal(row([a,b]).status,'empty-path')
  assert.equal(row([a]).status,'empty')
  assert.deepEqual(row([msg('c','a',visible),a,b]).messages.map(m=>m.id),['c'])
})
test('thinking, tools and injected content never leak into fallback text or leaf excerpts',()=>{
  const r=row([msg('a','',[{type:'thinking',thinking:'private'}],{sender:'assistant',text:'private'}),
    msg('b','a',[{type:'injected_prompt_block',text:'private'}],{text:'private'})])
  assert.equal(r.messages.length,1)
  assert.deepEqual(r.messages[0].blocks,[{type:'reasoning',text:'private'}])
  assert.equal(r.ignored,1)
  assert.equal(r.branch.leaves[0].excerpt,'')
  assert.equal(row([msg('c',null,[],{text:'flat'})]).title,'flat')
})
test('attachment-only row is an empty path; mixed rows keep attachments',()=>{
  const only=row([msg('a',null,[],{files:[{file_name:'dir/scan.png'}]})])
  assert.equal(only.status,'empty-path')
  assert.match(only.messages[0].blocks[0].text,/scan.png/)
  const mixed=row([msg('a',null,[{type:'text',text:'hello'}],{files:[{file_name:'dir/scan.png'}]})])
  assert.equal(mixed.status,'ready')
  assert.equal(mixed.messages[0].blocks.length,2)
  assert.equal(row([msg('a',null,[{type:'text',text:'字🙂字'}])],{maxTitleBytes:7}).title,'字🙂')
})
test('submillisecond branch times compare chronologically',()=>{
  const r=row([msg('a',null,visible,{created_at:'2026-01-01T00:00:00.123001Z'}),
    msg('b',null,visible,{created_at:'2026-01-01T00:00:00.123002Z'})])
  assert.equal(r.branch.selected,'b')
})
