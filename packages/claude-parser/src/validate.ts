import {ParseError} from './types.ts'
export type Dict = Record<string,unknown>
export function object(value:unknown):Dict {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new ParseError('invalid-object')
  return value as Dict
}
export function list(value:unknown):unknown[] {
  if(value==null) return []
  if(!Array.isArray(value)) throw new ParseError('invalid-array')
  return value
}
export function id(value:unknown):string {
  if(typeof value!=='string'||!value.trim()) throw new ParseError('invalid-id')
  return value
}
export function date(value:unknown) {
  if(typeof value!=='string') throw new ParseError('invalid-time')
  const match=/^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:Z|[+-]\d\d:\d\d)$/i.exec(value)
  const time=Date.parse(value)
  if(!match||!Number.isFinite(time)||Number(match[2])>23||
    new Date(match[1]+'T00:00:00Z').toISOString().slice(0,10)!==match[1]) throw new ParseError('invalid-time')
  return {time,fraction:(match[5]??'').slice(3).replace(/0+$/,''),timestamp:value}
}
export const textValue=(v:unknown)=>typeof v==='string'?v:''
