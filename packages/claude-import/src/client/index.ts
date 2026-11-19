import {ImportSettings,ImportIcon} from './ImportSettings.tsx'
import {transport,type Carrier} from './transport.ts'
import en from '../../locale/en.json'
import zh from '../../locale/zh.json'
import styles from './styles.css'
export const inject=['slots','sessions','locale']
interface Client {
  slots:{inject(name:string,apply:()=>unknown):unknown;register(options:unknown,component:typeof ImportSettings|typeof ImportIcon):unknown}
  sessions:{refresh():Promise<void>};locale:{bind(ns:string):(key:string)=>string;register(ns:string,dict:unknown):()=>void}
  effect(fn:()=>()=>void,label:string):unknown
}
export function apply(ctx:Client){
  ctx.effect(()=>ctx.locale.register('claudeImport',{en:en.ui,zh:zh.ui}),'claude-import locale')
  ctx.effect(()=>{const style=document.createElement('style');style.textContent=styles;document.head.append(style);return ()=>style.remove()},'claude-import styles')
  const globals=globalThis as typeof globalThis&{__DSH_TRANSPORT__?:{fetch?:Carrier}}
  // Desktop serves the shell from dsh-app://app; its protocol handler forwards
  // /api requests to the loopback Host with the owner cookie. Keep using the
  // document base so the request takes that path instead of a cross-origin
  // HTTP call (which the Host trust fence rejects with 403).
  const base=document.baseURI
  const api=transport(base,globals.__DSH_TRANSPORT__?.fetch??globalThis.fetch.bind(globalThis))
  const injected={api,refresh:()=>ctx.sessions.refresh()}
  const id='claude-import'
  const t=ctx.locale.bind('claudeImport')
  ctx.slots.inject('settings.section',()=>ctx.slots.register({
    name:'settings.section',id,order:30,label:()=>t('nav'),locale:'claudeImport',inject:()=>injected
  },ImportSettings))
  ctx.slots.inject('settings.section.icon',()=>ctx.slots.register({name:'settings.section.icon',id},ImportIcon))
}
