import type {Branch,Limits} from '../../claude-parser/src/types.ts'
export const basePath='/api/claude-import/'
export type Action='limits'|'preview'|'confirm'|'cancel'
export interface ImportLimits extends Limits {maxUploadBytes:number}
export type Status='ready'|'imported'|'empty'|'empty-path'|'duplicate'|'failed'|'recovery'
export interface ReportRow {
  position:number; status:Status; sourceCount:number; selectedCount:number
  title?:string; id?:string; sessionId?:string; lastTime?:string|null; reason?:string; ignored?:number; degraded?:number
}
export interface Report {
  workspaceId:string; rows:ReportRow[]
  branches:({id:string;title:string}&Branch)[]
}
export interface Preview {token:string; report:Report}
export class ImportError extends Error {}
export function fail(code:string):never {throw new ImportError(code)}
export function reason(error:unknown){return error instanceof ImportError?error.message:'import-failed'}
