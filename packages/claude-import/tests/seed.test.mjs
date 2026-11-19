import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {parseExport} from '../../claude-parser/src/index.ts'
import {makeSeed} from '../src/seed.ts'
const input=JSON.parse(readFileSync(new URL('../../../fixtures/conversations.sample.json',import.meta.url)))
const seed=(row=input[0])=>makeSeed(parseExport([row])[0],'test-session')
test('records tool results in the calling turn, with a reference and a later continuation step',()=>{
 const {events,degraded}=seed()
 assert.equal(degraded,0)
 assert.equal(events.filter(e=>e.type==='user/message').length,2)
 const call=events.find(e=>e.type==='tool/call'), result=events.find(e=>e.type==='tool/result')
 assert.deepEqual(result.sourceEventSeqs,[call.seq])
 assert.equal(call.data.callId,result.data.message.toolCallId)
 assert.deepEqual([result.data.turn,result.data.step],[2,1])
 const last=events.filter(e=>e.type==='assistant/message').at(-1)
 assert.deepEqual([last.data.turn,last.data.step],[2,2])
 assert.deepEqual(events.map(e=>e.seq),events.map((_,i)=>i))
 assert.ok(events.every((e,i)=>!i||events[i-1].time<=e.time))
 assert.equal(events[2].type,'system/message')
})
test('multiple explicit tool IDs can return out of order; missing IDs downgrade',()=>{
 const c=structuredClone(input[0]), msg=c.chat_messages
 msg[3].content=[{type:'tool_use',id:'a',name:'one'},{type:'tool_use',id:'b',name:'two'}]
 msg[4].content=[{type:'tool_result',tool_use_id:'b',content:'B'},{type:'tool_result',tool_use_id:'a',content:'A'}]
 const s=seed(c),results=s.events.filter(e=>e.type==='tool/result')
 assert.equal(s.degraded,0)
 assert.deepEqual(results.map(e=>s.events[e.sourceEventSeqs[0]].data.name),['two','one'])
 delete msg[4].content[0].tool_use_id
 assert.equal(seed(c).degraded,4)
 assert.equal(seed(c).events.some(e=>e.type==='tool/call'),false)
})
test('unanswered final prompt closes its turn with a stable reason',()=>{
 const c=structuredClone(input[0]);c.chat_messages=c.chat_messages.slice(0,1)
 assert.equal(seed(c).events.find(e=>e.type==='turn/end').data.reason.error.code,'CLAUDE_NO_REPLY')
})
