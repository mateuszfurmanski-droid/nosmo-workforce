export type MarkKind = "arrow" | "line" | "rectangle" | "circle";
export type Point = {x:number;y:number};
export type PhotoMark = {kind:MarkKind;start:Point;end:Point;color:string};
export const MARK_COLORS = ["#ff3030","#ffd500","#00d9ff","#ffffff"] as const;
export function normalizedPoint(x:number,y:number,width:number,height:number):Point {
  if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw new Error("Invalid image bounds");
  return {x:Math.max(0,Math.min(1,x/width)),y:Math.max(0,Math.min(1,y/height))};
}
export function paintMark(ctx:CanvasRenderingContext2D,mark:PhotoMark,width:number,height:number) {
  const x=mark.start.x*width,y=mark.start.y*height,ex=mark.end.x*width,ey=mark.end.y*height;
  const dx=ex-x,dy=ey-y;
  const thickness=Math.max(2,Math.min(width,height)*0.006);
  ctx.save();ctx.strokeStyle=mark.color;ctx.lineWidth=thickness;ctx.lineCap="round";ctx.lineJoin="round";
  ctx.beginPath();
  if(mark.kind==="rectangle"){ctx.rect(Math.min(x,ex),Math.min(y,ey),Math.abs(dx),Math.abs(dy));}
  else if(mark.kind==="circle"){ctx.ellipse((x+ex)/2,(y+ey)/2,Math.abs(dx)/2,Math.abs(dy)/2,0,0,2*Math.PI);}
  else {
    ctx.moveTo(x,y);ctx.lineTo(ex,ey);
    if(mark.kind==="arrow"&&Math.hypot(dx,dy)>0){
      const angle=Math.atan2(dy,dx),size=Math.min(Math.hypot(dx,dy)*0.45,Math.max(thickness*5,12));
      ctx.moveTo(ex-size*Math.cos(angle-Math.PI/6),ey-size*Math.sin(angle-Math.PI/6));
      ctx.lineTo(ex,ey);ctx.lineTo(ex-size*Math.cos(angle+Math.PI/6),ey-size*Math.sin(angle+Math.PI/6));
    }
  }
  ctx.stroke();ctx.restore();
}
