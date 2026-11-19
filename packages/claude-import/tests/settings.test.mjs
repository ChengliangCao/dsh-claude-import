import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import vm from 'node:vm'
import {createRequire} from 'node:module'
import React from 'react'
import Renderer from 'react-test-renderer'
import {buildClient} from '../build.mjs'

const require=createRequire(import.meta.url)
const bundle=(await buildClient(false)).outputFiles[0].text
const manifest=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url)))
const {act}=Renderer

function load(){
  const slots=new Map(), dict={}, styles=[]
  let registration
  const document={baseURI:'https://test/',createElement:()=>({remove(){}}),head:{append:s=>styles.push(s)}}
  vm.runInNewContext(bundle,{window:{__ModuleLoader__:{load:r=>{registration=r}}},document,
    fetch,AbortController,URL,Blob,Error,setTimeout})
  assert.equal(registration.id,manifest.name)
  const plugin=registration.factory(name=>{
    assert.ok(['react','react/jsx-runtime'].includes(name));return require(name)
  })
  const ctx={locale:{register:(ns,d)=>{dict[ns]=d},bind:ns=>key=>dict[ns].en[key]},
    sessions:{async refresh(){}},effect:fn=>fn(),
    slots:{inject:(key,fn)=>fn(),register:(options,component)=>slots.set(options.name,{options,component})}}
  plugin.apply(ctx)
  assert.deepEqual([...slots.keys()],['settings.section','settings.section.icon'])
  const {options,component}=slots.get('settings.section')
  assert.equal(options.id,slots.get('settings.section.icon').options.id)
  assert.equal(options.label(),'Import')
  return {component,t:ctx.locale.bind(options.locale)}
}

async function mount(api,items=[]){
  const {component,t}=load()
  let view
  await act(async()=>{view=Renderer.create(React.createElement(component,{api,t,refresh:async()=>{},
    renderFactorySlot:()=>null,useWorkspaces:fn=>fn({items}),useSessions:fn=>fn({byId:{}})}))})
  return view
}
const text=view=>JSON.stringify(view.toJSON())
const button=(view,label)=>view.root.findAllByType('button').find(b=>b.children.includes(label))
test('Settings stays visible through permissions, connection errors, retry and empty workspace',async()=>{
 let mode='owner-only'
 const view=await mount({limits:async()=>{if(mode)throw Error(mode);return {maxUploadBytes:1000}}})
 assert.match(text(view),/Only the owner/);assert.match(text(view),/Choose or add a workspace/)
 assert.match(text(view),/Import from Claude/);assert.match(text(view),/Import from ChatGPT/)
 mode='connection-error';await act(async()=>button(view,'Retry').props.onClick())
 assert.match(text(view),/Could not reach/)
 mode='';await act(async()=>button(view,'Retry').props.onClick())
 assert.doesNotMatch(text(view),/Only the owner|Could not reach/)
 await act(async()=>view.unmount())
})
test('Claude form enforces file limit and renders busy, counts, progress and download actions',async()=>{
 const rows=['ready','ready','ready','empty'].map((status,i)=>({position:i+1,status,selectedCount:[6,4,2,0][i]}))
 const report={rows,branches:[{forks:[{}]}]}, finish=Promise.withResolvers()
 let busy=true
 const view=await mount({limits:async()=>({maxUploadBytes:500}),preview:async()=>{
   if(busy)throw Error('busy');return {token:'ticket',report}
 },confirm:async(w,token,signal,progress)=>{progress(2);await finish.promise;return {...report,rows:rows.map(r=>({...r,status:r.status==='ready'?'imported':r.status}))}}},
 [{workspaceId:'w',title:'Synthetic',sessionIds:[]}])
 const file=async size=>act(async()=>view.root.findByType('input').props.onChange({target:{files:[{name:'conversations.json',size}]}}))
 const click=async label=>act(async()=>button(view,label).props.onClick())
 await file(501);await click('Preview');assert.match(text(view),/exceeds the upload limit/)
 await file(100);await click('Preview');assert.match(text(view),/Another preview or import/)
 busy=false;await click('Preview')
 assert.match(text(view),/Ready 3/);assert.match(text(view),/Empty 1/)
 assert.match(text(view),/Branched conversations/);assert.match(text(view),/Fork points/);assert.match(text(view),/12/)
 await click('Import conversations');assert.equal(view.root.findByType('progress').props.value,2)
 await act(async()=>finish.resolve())
 assert.ok(button(view,'Save import report'));assert.ok(button(view,'Save branch report'))
 await act(async()=>view.unmount())
})
test('duplicate-only completion reports zero imports and preserves the selected path count',async()=>{
 const report={branches:[],rows:[{position:1,status:'duplicate',selectedCount:12}]}
 const view=await mount({limits:async()=>({maxUploadBytes:500}),preview:async()=>({token:'ticket',report}),confirm:async()=>report},
   [{workspaceId:'w',title:'Synthetic',sessionIds:[]}])
 await act(async()=>view.root.findByType('input').props.onChange({target:{files:[{name:'conversations.json',size:100}]}}))
 await act(async()=>button(view,'Preview').props.onClick())
 await act(async()=>button(view,'Import conversations').props.onClick())
 assert.match(text(view),/Imported 0/)
 assert.match(text(view),/12/)
 await act(async()=>view.unmount())
})
