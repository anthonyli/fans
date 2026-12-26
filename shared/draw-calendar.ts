// All timestamps are UNIX seconds. Monday midnight in Beijing is Sunday 16:00 UTC.
export const weekSeconds=7*86400
export const maxDrawWeeks=52
export const defaultDrawWeeks=8
export const minDrawBudget=10 // One cent for each of the ten packets.
const epochMonday=Date.UTC(1970,0,4,16)/1000
export const mondayOf=(time:number)=>epochMonday+Math.floor((time-epochMonday)/weekSeconds)*weekSeconds
export const signupEnd=(starts:number)=>starts+6*86400
export const sundayDraw=(starts:number)=>signupEnd(starts)+19*3600
export const isCalendarRound=(r:{starts:number,draw_at:number})=>r.draw_at===sundayDraw(r.starts)

export function firstWeek(now:number,previous?:number){
 const minimum=Math.max(now,(previous??0)+weekSeconds)
 const monday=mondayOf(minimum)
 return monday<((previous??0)+weekSeconds)||now>=signupEnd(monday)?monday+weekSeconds:monday
}

export type Schedule={starts:number,closes:number,draw_at:number}
export function drawPhase(round:Schedule,now:number){
 if(now<round.starts)return 'upcoming'
 if(now<round.closes)return 'open'
 if(now<round.draw_at)return 'waiting'
 return 'drawing'
}
