import {useEffect,useRef,useState,type ReactNode,type RefObject} from 'react'
import type {Api} from './transport.ts'
import type {ImportLimits,Preview,Report,Status} from '../protocol.ts'
import en from '../../locale/en.json'
type T=(key:string)=>string
interface WorkspaceItem {workspaceId:string;title:string;sessionIds:string[]}
interface SessionItem {id:string;retainedBy:{mainView?:number}}
export interface Props {
  t:T;api:Api;refresh:()=>Promise<void>
  useWorkspaces<S>(fn:(s:{items:WorkspaceItem[]})=>S):S
  useSessions<S>(fn:(s:{byId:Record<string,SessionItem>})=>S):S
  renderFactorySlot(key:'workspace.picker',input:{open:boolean;anchorRef:RefObject<HTMLButtonElement>;
    selectedId?:string;onPick:(id:string)=>void;onClose:()=>void}):ReactNode
}
const codes=Object.keys(en.ui)
function errorText(error:unknown,t:T){
  const key='error.'+(error instanceof Error?error.message:'')
  return t(codes.includes(key)?key:'error.connection-error')
}
function download(filename:string,data:unknown){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url;link.download=filename;link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function Results({report,t,finished}:{report:Report;t:T;finished:boolean}){
  const counts=new Map<Status,number>([[finished?'imported':'ready',0],['empty',0],['failed',0]])
  let messages=0,ignored=0,degraded=0
  for(const row of report.rows){
    counts.set(row.status,(counts.get(row.status)??0)+1)
    messages+=row.selectedCount
    ignored+=row.ignored??0;degraded+=row.degraded??0
  }
  const forks=report.branches.reduce((sum,branch)=>sum+branch.forks.length,0)
  return <div className="ci-results" aria-live="polite">
    <p>{[...counts].map(([status,n])=>t('status.'+status)+' '+n).join(' · ')} · {t('messages')} {messages}</p>
    <p>{t('branched')} {report.branches.length} · {t('forks')} {forks}</p>
    {(ignored>0||degraded>0)&&<p>{t('ignored')} {ignored} · {t('degraded')} {degraded}</p>}
    <ul>{report.rows.map(row=><li key={row.position}>
      <strong>{row.title||'#'+row.position}</strong> · {t('status.'+row.status)}
      {row.lastTime&&<div>{t('leaf')} <time dateTime={row.lastTime}>{new Date(row.lastTime).toLocaleString()}</time></div>}
      {row.reason&&<div>{errorText(new Error(row.reason),t)}</div>}
    </li>)}</ul>
  </div>
}
export function ImportIcon({size,active}:{size:number;active:boolean}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={active?2:1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
  </svg>
}

export function ImportSettings(props:Props){
  const {t}=props
  const [revision,setRevision]=useState(0)
  return <section className="ci-page">
    <h2>{t('nav')}</h2><p>{t('description')}</p>
    <section aria-labelledby="ci-claude-title">
      <h3 id="ci-claude-title">{t('claude')}</h3>
      <ClaudeForm key={revision} {...props} reset={()=>setRevision(v=>v+1)}/>
    </section>
    <section className="ci-coming" aria-labelledby="ci-chatgpt-title">
      <h3 id="ci-chatgpt-title">{t('chatgpt')}</h3><span>{t('soon')}</span>
    </section>
  </section>
}

function ClaudeForm({api,t,refresh,useWorkspaces,useSessions,renderFactorySlot,reset}:Props&{reset:()=>void}){
  const [limits,setLimits]=useState<ImportLimits>()
  const [accessError,setAccessError]=useState<unknown>()
  const [attempt,setAttempt]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    setAccessError(undefined)
    api.limits(controller.signal).then(
      value=>{if(!controller.signal.aborted)setLimits(value)},
      error=>{if(!controller.signal.aborted)setAccessError(error)}
    )
    return ()=>controller.abort()
  },[api,attempt])
  const workspaces=useWorkspaces(s=>s.items)
  const current=useSessions(s=>Object.values(s.byId).find(item=>(item.retainedBy.mainView??0)>0)?.id)
  const [workspace,setWorkspace]=useState(()=>workspaces.find(w=>current&&w.sessionIds.includes(current))?.workspaceId??(workspaces.length===1?workspaces[0].workspaceId:''))
  const [file,setFile]=useState<File>(),[picker,setPicker]=useState(false),[error,setError]=useState('')
  const [preview,setPreview]=useState<Preview>(),[result,setResult]=useState<Report>()
  const [phase,setPhase]=useState<'idle'|'previewing'|'importing'>('idle'),[done,setDone]=useState(0)
  const anchor=useRef<HTMLButtonElement>(null)
  const flight=useRef<AbortController|null>(null),ticket=useRef<{workspace:string;token:string}|null>(null)
  useEffect(()=>{
    return ()=>{
      flight.current?.abort()
      const saved=ticket.current
      if(saved)void api.cancel(saved.workspace,saved.token).catch(()=>{}).finally(()=>refresh().catch(()=>{}))
    }
  },[api,refresh])
  const run=async()=>{
    if(flight.current||!file||!limits||!workspaces.some(w=>w.workspaceId===workspace))return
    setError('')
    if(!file.name.toLowerCase().endsWith('.json')){setError(t('error.unsupported-file'));return}
    if(file.size>limits.maxUploadBytes){setError(t('error.too-large'));return}
    const controller=new AbortController()
    flight.current=controller
    try{
      if(!preview){
        setPhase('previewing')
        const answer=await api.preview(workspace,file,controller.signal)
        if(controller.signal.aborted){await api.cancel(workspace,answer.token).catch(()=>{});return}
        ticket.current={workspace,token:answer.token};setPreview(answer)
      }else{
        setPhase('importing');setDone(0)
        const report=await api.confirm(workspace,preview.token,controller.signal,setDone)
        if(!controller.signal.aborted){ticket.current=null;setResult(report)}
      }
    }catch(e){
      if(!controller.signal.aborted){
        if(preview){await api.cancel(workspace,preview.token).catch(()=>{});ticket.current=null;setPreview(undefined)}
        setError(errorText(e,t))
      }
    }finally{
      if(preview)await refresh().catch(()=>{})
      flight.current=null
      if(!controller.signal.aborted)setPhase('idle')
    }
  }
  const busy=phase!=='idle', locked=busy||!!preview
  const report=result??preview?.report
  const hasWorkspace=workspaces.some(w=>w.workspaceId===workspace)
  return <div className="ci-form">
    {accessError!=null&&<p role="alert">{errorText(accessError,t)} <button onClick={()=>setAttempt(n=>n+1)}>{t('retry')}</button></p>}
    {!accessError&&!limits&&<p role="status">{t('checking')}</p>}
    {!workspaces.length&&<p role="status">{t('noWorkspace')}</p>}
    <label>{t('file')}<input type="file" accept=".json,application/json" disabled={locked}
      onChange={e=>{setFile(e.target.files?.[0]);setError('')}}/></label>
    <label>{t('workspace')}<button ref={anchor} type="button" disabled={locked} aria-expanded={picker}
      onClick={()=>setPicker(!picker)}>{workspaces.find(w=>w.workspaceId===workspace)?.title??t('choose')}</button></label>
    {renderFactorySlot('workspace.picker',{open:picker,anchorRef:anchor,selectedId:workspace||undefined,
      onPick:id=>{setWorkspace(id);setPicker(false);setError('')},onClose:()=>setPicker(false)})}
    {phase==='previewing'&&<p role="status">{t('previewing')}</p>}
    {phase==='importing'&&<p role="status">{t('importing')} {done}/{preview?.report.rows.length}
      <progress value={done} max={preview?.report.rows.length||1}/></p>}
    {report&&<Results report={report} t={t} finished={Boolean(result)}/>}
    {error&&<p role="alert">{error}</p>}
    <div className="ci-actions">{result?<>
      <button onClick={()=>download('claude-import-report.json',{workspaceId:result.workspaceId,rows:result.rows})}>{t('report')}</button>
      <button onClick={()=>download('claude-branch-report.json',result.branches)}>{t('branches')}</button></>:
      <button disabled={busy||!file||!hasWorkspace||!limits} onClick={()=>void run()}>{t(preview?'confirm':'preview')}</button>}
      {(busy||preview)&&<button onClick={reset}>{t(result?'again':'cancel')}</button>}
    </div>
  </div>
}
