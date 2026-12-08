export type ReportItem = { heading:string; fields: [string,string][]; image?:string };
export function escapeHtml(value:string):string {
  return value.replace(/[&<>"']/g, ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch] ?? ch));
}
export function renderSiteReport(title:string, notice:string, items:ReportItem[], exportedAt:string):string {
  const e=escapeHtml;
  const body=items.map((item,i)=>`<article><h2>${i+1}. ${e(item.heading)}</h2><dl>${item.fields.map(([label,value])=>`<dt>${e(label)}</dt><dd>${e(value)}</dd>`).join("")}</dl>${item.image && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.image)?`<img src="${item.image}" alt="Site evidence photograph">`:""}</article>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${e(title)}</title><style>body{font:15px system-ui,sans-serif;color:#17242a;max-width:820px;margin:24px auto;padding:0 16px}header{border-bottom:3px solid #137d77;padding-bottom:12px}h1{font-size:24px}h2{font-size:18px}small{color:#46555c}article{border:1px solid #ccd4d8;border-radius:5px;padding:14px;margin:15px 0;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:minmax(90px,1fr) 3fr;gap:7px 14px}dt{font-weight:bold}dd{margin:0;white-space:pre-wrap}img{max-width:100%;max-height:420px;object-fit:contain}footer{font-size:12px;color:#46555c}@media print{body{margin:0;max-width:none}article{break-inside:avoid}img{max-height:260px}@page{margin:15mm}}</style></head><body><header><strong>NOSMO WORK | Powered by NEXUS</strong><h1>${e(title)}</h1><p>${e(notice)}</p><small>Exported: ${e(exportedAt)} · Records: ${items.length}</small></header>${body}<footer>Locally generated report. Verify the information before sharing. In your browser, choose Print / Save as PDF.</footer></body></html>`;
}
export async function reportPhoto(blob:Blob):Promise<string> {
  const url=URL.createObjectURL(blob);
  try {
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("Image cannot be decoded"));image.src=url;});
    const ratio=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image processing unavailable");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const result=canvas.toDataURL("image/jpeg",0.8);if(!result.startsWith("data:image/jpeg;base64,"))throw new Error("Image encoding failed");
    return result;
  }finally{URL.revokeObjectURL(url);}
}
export function downloadSiteReport(html:string, filename:string) {
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
