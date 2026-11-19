export interface Limits {maxConversations:number; maxMessagesPerConversation:number; maxTitleBytes:number}
export const defaults: Limits = {maxConversations:1000, maxMessagesPerConversation:5000, maxTitleBytes:80}
export type Block =
  | {type:'text'|'reasoning'|'attachment'; text:string}
  | {type:'call'; id?:string; name:string; args:string}
  | {type:'result'; id?:string; text:string; error:boolean}
export interface Message {
  id:string; parent:string|null; time:number; fraction:string; timestamp:string
  role:'user'|'assistant'; blocks:Block[]; ignored:number
}
export interface Branch {
  selected:string|null; lastTime:string|null
  forks:{parent:string|null; children:string[]}[]
  leaves:{id:string; depth:number; time:string; excerpt:string}[]
}
export interface Conversation {
  status:'ready'|'empty'|'empty-path'; id:string; title:string; createdAt:number; updatedAt:number
  sourceCount:number; messages:Message[]; branch:Branch; ignored:number
}
export type Row = Conversation | {status:'failed';reason:string; sourceCount:number}
export class ParseError extends Error {}
