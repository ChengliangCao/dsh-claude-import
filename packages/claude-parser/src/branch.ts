import {ParseError,type Message,type Branch} from './types.ts'
function compare(a:string,b:string){return a<b?-1:a>b?1:0}
export function selectBranch(messages:Message[]) {
  const byId=new Map<string,Message>(), children=new Map<string|null,Message[]>()
  for(const m of messages){
    if(byId.has(m.id))throw new ParseError('duplicate-message')
    byId.set(m.id,m)
    const siblings=children.get(m.parent)??[]
    siblings.push(m)
    children.set(m.parent,siblings)
  }
  for(const m of messages)if(m.parent!==null&&!byId.has(m.parent))throw new ParseError('orphan')
  const branch:Branch={selected:null,lastTime:null,forks:[],leaves:[]}
  for(const [parent,kids] of children){
    kids.sort((a,b)=>b.time-a.time||compare(b.fraction.padEnd(a.fraction.length,'0'),a.fraction.padEnd(b.fraction.length,'0'))||compare(a.id,b.id))
    if(kids.length>1)branch.forks.push({parent,children:kids.map(m=>m.id).sort()})
  }
  const stack=(children.get(null)??[]).map(m=>({m,depth:1}))
  let visited=0
  while(stack.length){
    const {m,depth}=stack.pop()!
    visited++
    const kids=children.get(m.id)
    if(kids)for(const child of kids)stack.push({m:child,depth:depth+1})
    else {
      let excerpt=''
      for(const b of m.blocks)if(b.type==='text'){
        for(const ch of b.text){if(Array.from(excerpt).length===60)break;excerpt+=ch}
        break
      }
      branch.leaves.push({id:m.id,depth,time:m.timestamp,excerpt})
    }
  }
  if(visited!==messages.length)throw new ParseError('cycle')
  branch.forks.sort((a,b)=>compare(a.parent??'',b.parent??''))
  branch.leaves.sort((a,b)=>compare(a.id,b.id))
  const path:Message[]=[]
  for(let next=children.get(null)?.[0];next;next=children.get(next.id)?.[0])path.push(next)
  branch.selected=path.at(-1)?.id??null
  branch.lastTime=path.at(-1)?.timestamp??null
  return {path,branch}
}
