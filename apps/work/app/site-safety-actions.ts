export type ActionState = "open" | "reported-done";
export type ActionTracking = {dueDate:string;state:ActionState;completionNote:string};
export const ACTION_EMPTY:ActionTracking={dueDate:"",state:"open",completionNote:""};
export function isCalendarDate(value:string):boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
export function validateAction(action:string,tracking:ActionTracking):string|null {
  if(!action.trim())return tracking.dueDate||tracking.state!=="open"||tracking.completionNote.trim()?"Enter a follow-up action before tracking it.":null;
  if(tracking.dueDate&&!isCalendarDate(tracking.dueDate))return "Enter a valid target date.";
  if(tracking.state!=="open"&&tracking.state!=="reported-done")return "Invalid follow-up state.";
  if(tracking.state==="reported-done"&&!tracking.completionNote.trim())return "Describe what was done before recording reported completion.";
  if(tracking.completionNote.length>1000)return "Completion notes must be at most 1000 characters.";
  return null;
}
export function actionBucket(action:string,tracking:ActionTracking,today:string):"none"|"open"|"overdue"|"reported-done" {
  if(!action.trim())return "none";
  if(tracking.state==="reported-done")return "reported-done";
  return tracking.dueDate&&isCalendarDate(tracking.dueDate)&&tracking.dueDate<today?"overdue":"open";
}
export function localDay(now:Date):string {
  return [String(now.getFullYear()).padStart(4,"0"),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
}
