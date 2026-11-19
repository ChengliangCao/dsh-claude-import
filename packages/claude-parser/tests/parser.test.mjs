import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseExport, parseConversation} from '../src/index.ts'
const fixture = JSON.parse(readFileSync(new URL('../../../fixtures/conversations.sample.json', import.meta.url)))
const branched = () => structuredClone(fixture[1])
test('sample preserves 6 + 4 + 2 source messages and reports both leaves', () => {
  const rows = parseExport(fixture)
  assert.deepEqual(rows.map(r=>r.status), ['ready','ready','empty','ready'])
  assert.deepEqual(rows.filter(r=>r.status==='ready').map(r=>r.messages.length), [6,4,2])
  assert.deepEqual(rows.map(r=>r.sourceCount),[6,6,0,2])
  assert.deepEqual(rows[1].messages.map(m=>m.id),['b1','b2','b3b','b4b'])
  assert.deepEqual(rows[1].branch.forks,[{parent:'b2',children:['b3a','b3b']}])
  assert.deepEqual(rows[1].branch.leaves.map(l=>[l.id,l.depth]),[['b4a',4],['b4b',4]])
  assert.equal(rows[1].branch.lastTime,'2026-01-02T09:03:05.000Z')
  assert.equal(rows[3].title,fixture[3].summary.slice(0,80).trimEnd())
})
test('latest immediate sibling wins independent of input order and leaf time',()=>{
  const c=branched()
  c.chat_messages[4].created_at='2030-01-01T00:00:00Z'
  c.chat_messages.reverse()
  assert.equal(parseConversation(c).branch.selected,'b4b')
  c.chat_messages.find(m=>m.uuid==='b3b').created_at=c.chat_messages.find(m=>m.uuid==='b3a').created_at
  assert.equal(parseConversation(c).branch.selected,'b4a')
})
test('rejects invalid exports and isolates structural failures',()=>{
  assert.throws(()=>parseExport({}), /invalid-export/)
  assert.throws(()=>parseExport(fixture,{maxConversations:2}),/too-many-conversations/)
  for(const [code,change] of [
    ['duplicate-message',m=>m[2].uuid=m[0].uuid],['orphan',m=>m[1].parent_message_uuid='missing'],
    ['cycle',m=>m[0].parent_message_uuid='b4a'],['invalid-role',m=>m[4].sender='system'],
    ['invalid-time',m=>m[1].created_at='yesterday']]){
    const c=branched();change(c.chat_messages)
    assert.equal(parseExport([c,fixture[0]])[0].reason,code)
    assert.equal(parseExport([c,fixture[0]])[1].status,'ready')
  }
  assert.equal(parseConversation(branched(),{maxMessagesPerConversation:1}).reason,'too-many-messages')
})
