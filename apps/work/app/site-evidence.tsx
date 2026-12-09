"use client";
import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import SitePhotoViewer from "./site-photo-viewer";
import PhotoMarkup from "./site-photo-markup";
import DictateNote, { type DictationControls } from "./dictate-note";
import LevelCamera from "./level-camera";
import {downloadSiteReport,renderSiteReport,reportPhoto,type ReportItem} from "./site-report";

type Evidence = {
  id: string; site: string; object: string; note: string;
  recordedAt: string; originalName: string; photo: Blob;
  annotatedPhoto?: Blob; annotationUpdatedAt?: string;
  category?: "progress" | "before" | "after" | "defect" | "delivery";
  location?: { latitude: number; longitude: number; accuracy: number; measuredAt: string };
};
const DB = "nosmo-site-evidence-v1";
const STORE = "photos";
const REVIEW_FILENAME = "nosmo-door-d-01-review.json";

type ReviewDocumentBridge = {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage: (payload: string) => void;
};

async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Storage upgrade blocked"));
  });
}
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = mode === "readwrite"
        ? db.transaction(STORE, "readwrite", { durability: "strict" })
        : db.transaction(STORE, "readonly");
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error("Storage transaction aborted"));
      tx.onerror = () => reject(tx.error ?? new Error("Storage transaction failed"));
    });
  } finally { db.close(); }
}
function listEvidence() {
  return transact<Evidence[]>("readonly", store => store.getAll());
}
function storeEvidence(record: Evidence) {
  return transact<IDBValidKey>("readwrite", store => store.add(record));
}
function saveAnnotation(id:string,copy:Blob) {
  return transact<Evidence>("readwrite",store=>{
    const request=store.get(id);
    const tx=store.transaction;
    // Resolve only when both reading and writing the same record have committed.
    request.onsuccess=()=>{if(!request.result){tx.abort();return;}store.put({...request.result,annotatedPhoto:copy,annotationUpdatedAt:new Date().toISOString()});};
    return request;
  });
}
function deleteEvidence(id: string) {
  return transact<undefined>("readwrite", store => store.delete(id));
}
function Photo({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img className="site-evidence-photo" src={url} alt={alt}/> : null;
}
function download(record: Evidence) {
  const url = URL.createObjectURL(record.photo);
  const link = document.createElement("a");
  link.href = url;
  link.download = record.originalName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function SnagTable({ records }: { records: Evidence[] }) {
  const [viewing, setViewing] = useState<Evidence | null>(null);
  const groups = new Map<string, Evidence[]>();
  const snags = records.filter(row => row.category === "defect" && row.object.trim())
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  for (const row of snags) {
    const key = JSON.stringify([row.site.trim().toLowerCase(), row.object.trim().toLowerCase()]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  return <section className="snag-list" aria-label="Saved snags">
    <h3>Snag List ({snags.length})</h3>
    {!snags.length && <p>No snags saved yet.</p>}
    {Array.from(groups, ([key, rows]) => {
      const { site, object } = rows[0];
      const name = site === "Unassigned" ? object : `${site} · ${object}`;
      return <table key={key}>
        <caption>{name}</caption>
        <thead><tr><th scope="col">Photo</th><th scope="col">Description</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <td><button type="button" className="snag-thumbnail" aria-label={`Inspect snag photo: ${row.note || row.object}`} onClick={() => setViewing(row)}>
            <Photo blob={row.photo} alt={row.object}/>
          </button></td>
          <td><p>{row.note || "No description"}</p><time dateTime={row.recordedAt}>{new Date(row.recordedAt).toLocaleString()}</time></td>
        </tr>)}</tbody>
      </table>;
    })}
    {viewing && <SitePhotoViewer blob={viewing.photo} alt={viewing.object} onClose={() => setViewing(null)}/>}
  </section>;
}

export default function SiteEvidence({ initialSnag = false }: { initialSnag?: boolean }) {
  const [snagMode, setSnagMode] = useState(initialSnag);
  const [autoDictate, setAutoDictate] = useState(true);
  const [noteListening, setNoteListening] = useState(false);
  const [locationListening, setLocationListening] = useState(false);
  const [site, setSite] = useState("");
  const [object, setObject] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [levelCamera, setLevelCamera] = useState(false);
  const [category, setCategory] = useState<NonNullable<Evidence["category"]>>("progress");
  const [location, setLocation] = useState<Evidence["location"]>();
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const [records, setRecords] = useState<Evidence[]>([]);
  const [filter, setFilter] = useState("");
  const [categoryFilter,setCategoryFilter]=useState("");
  const [objectFilter,setObjectFilter]=useState("");
  const [viewing,setViewing]=useState<string|null>(null);
  const [marking,setMarking]=useState<string|null>(null);
  const [beforeId,setBeforeId]=useState("");
  const [afterId,setAfterId]=useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pending = useRef(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const noteDictation = useRef<DictationControls>(null);
  useEffect(() => {
    let active = true;
    listEvidence().then(rows => {
      if (active) { setRecords(rows); setReady(true); }
    }).catch(() => { if (active) setError("Local photo storage unavailable. No photo was saved."); });
    return () => { active = false; };
  }, []);
  function pick(file: File | undefined, dictateAfterCapture = false) {
    if (!file) return;
    setMessage(""); setError("");
    if (!file.type.startsWith("image/") || file.size > 25 * 1024 * 1024 || !file.size) {
      setError("Select an image up to 25 MB."); setPhoto(null); locationRequest.current += 1; setLocating(false); setLocation(undefined); return;
    }
    locationRequest.current += 1; setLocating(false); setLocation(undefined); setPhoto(file);
    if (snagMode && autoDictate && dictateAfterCapture) noteDictation.current?.start();
  }
  function discardPhoto() {
    locationRequest.current += 1;
    setLocating(false);
    setLocation(undefined);
    setPhoto(null);
    if (snagMode) {
      noteDictation.current?.cancel();
      setNote("");
    }
  }
  function locate() {
    if (!navigator.geolocation) { setError("Location unavailable on this device."); return; }
    const request = ++locationRequest.current;
    setLocating(true); setLocation(undefined); setError("");
    navigator.geolocation.getCurrentPosition(position => {
      if (request !== locationRequest.current) return;
      setLocation({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,measuredAt:new Date(position.timestamp).toISOString()});
      setLocating(false);
    }, () => { if (request === locationRequest.current) { setLocating(false); setError("Location not obtained. You may save without it."); } }, {enableHighAccuracy:true,timeout:10000,maximumAge:0});
  }
  async function save() {
    if (!ready || !photo || pending.current || noteListening || locationListening || (snagMode && (!object.trim() || !note.trim()))) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const record: Evidence = {
        id: crypto.randomUUID(), site: site.trim() || "Unassigned", object: object.trim(), note: note.trim(),
        recordedAt: new Date().toISOString(), originalName: photo.name, photo, category: snagMode ? "defect" : category, location
      };
      await storeEvidence(record);
      setRecords(old => [record, ...old]);
      setPhoto(null); setNote(""); setLocation(undefined);
      if (snagMode) {
        noteDictation.current?.cancel();
        setMessage(`Snag saved in ${record.object}.`);
      } else {
        setObject("");
        setMessage("Saved on this device.");
      }
    } catch { setError("Photo not saved. Check local storage and retry."); }
    finally { pending.current = false; setBusy(false); }
  }
  async function annotate(id:string,copy:Blob) {
    if(pending.current)throw new Error("Another operation is pending");
    pending.current=true;setBusy(true);
    try{await saveAnnotation(id,copy);setRecords(await listEvidence());setMarking(null);setMessage("Annotated copy saved locally. Original unchanged.");}
    finally{pending.current=false;setBusy(false);}
  }
  async function remove(id: string) {
    if (pending.current || !window.confirm("Delete this local photo permanently?")) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      await deleteEvidence(id);
      setRecords(old => old.filter(row => row.id !== id));
      setMessage("Local photo deleted.");
    } catch { setError("Photo could not be deleted."); }
    finally { pending.current = false; setBusy(false); }
  }
  const filtered = records.filter(row => (!filter || row.site === filter) && (!categoryFilter || (row.category??"progress")===categoryFilter) && (!objectFilter.trim() || row.object.toLocaleLowerCase().includes(objectFilter.trim().toLocaleLowerCase()))).sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt));
  const before = records.find(row=>row.id===beforeId && row.category==="before" && row.object.trim());
  const afterChoices = before ? records.filter(row=>row.category==="after" && row.site===before.site && row.object===before.object && row.recordedAt>=before.recordedAt) : [];
  const after = afterChoices.find(row=>row.id===afterId);
  function exportRegister() {
    const payload = {schema:"nosmo.site-evidence-register.v1",exportedAt:new Date().toISOString(),records:filtered.map(({photo,annotatedPhoto,annotationUpdatedAt,...metadata})=>({...metadata,bytes:photo.size,mimeType:photo.type}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
    const a=document.createElement("a"); a.href=url; a.download="nosmo-site-evidence-register.json"; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function exportPack() {
    if (!filtered.length || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const zip = new JSZip();
      const manifest = filtered.map(({photo,annotatedPhoto,annotationUpdatedAt,...metadata})=>{
        const extension = photo.type === "image/png" ? "png" : photo.type === "image/jpeg" ? "jpg" : photo.type === "image/webp" ? "webp" : "bin";
        const path = "photos/"+metadata.id+"."+extension;
        zip.file(path,photo);
        const annotationPath=annotatedPhoto?"annotations/"+metadata.id+".png":undefined;
        if(annotationPath&&annotatedPhoto)zip.file(annotationPath,annotatedPhoto);
        return {...metadata,path,bytes:photo.size,mimeType:photo.type,...(annotationPath?{annotationPath,annotationUpdatedAt}: {})};
      });
      zip.file("manifest.json",JSON.stringify({schema:"nosmo.site-evidence-pack.v1",exportedAt:new Date().toISOString(),records:manifest},null,2));
      const blob=await zip.generateAsync({type:"blob"});
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");a.href=url;a.download="nosmo-site-evidence.zip";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      setMessage("Evidence pack prepared for download. Share only with authorised recipients.");
    } catch {setError("Evidence pack could not be prepared. Download originals individually.");}
    finally {pending.current=false;setBusy(false);}
  }
  async function exportReport() {
    if (!filtered.length || pending.current) return;
    pending.current=true;setBusy(true);setError("");setMessage("");
    try {
      const items:ReportItem[]=[];
      for(const row of filtered) {
        const fields:ReportItem["fields"]=[["Site",row.site],["Object / location",row.object || "Not specified"],["Category",row.category ?? "progress"],["Recorded",row.recordedAt],["Notes",row.note || "None"],["Evidence ID",row.id]];
        if(row.location) fields.push(["GPS at tagging",row.location.latitude+", "+row.location.longitude+" (accuracy "+Math.round(row.location.accuracy)+" m; "+row.location.measuredAt+")"]);
        let image:string|undefined;
        if(row.annotatedPhoto)fields.push(["Image","Annotated copy — original retained separately"]);
        try { image=await reportPhoto(row.annotatedPhoto??row.photo); } catch {fields.push(["Image","Preview unavailable; original retained in the evidence pack."]);}
        items.push({heading:row.object || row.site,fields,image});
      }
      downloadSiteReport(renderSiteReport("Site photo report","Selected records, as recorded on this device. GPS, if included, is location at tagging, not independently verified capture location. Images are previews; use the ZIP for originals.",items,new Date().toISOString()),"nosmo-site-photo-report.html");
      setMessage("Printable report prepared. Open the downloaded file and choose Print / Save as PDF.");
    }catch{setError("Report could not be generated. Try exporting fewer records.");}
    finally{pending.current=false;setBusy(false);}
  }
  async function exportDoorReview(row: Evidence) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const photo = await reportPhoto(row.photo);
      const payload = JSON.stringify({
        schema: "nosmo.door-defect-review.v1",
        id: row.id,
        site: row.site,
        object: row.object,
        note: row.note,
        recordedAt: row.recordedAt,
        photo,
      });
      if (new Blob([payload]).size > 1_500_000) throw new Error("Review export is too large");
      const bridge = (window as Window & { NosmoReviewDocument?: ReviewDocumentBridge }).NosmoReviewDocument;
      if (bridge) {
        const result = await new Promise<string>((resolve, reject) => {
          bridge.onmessage = event => {
            bridge.onmessage = null;
            resolve(event.data);
          };
          try {
            bridge.postMessage(payload);
          } catch (error) {
            bridge.onmessage = null;
            reject(error);
          }
        });
        if (result === "cancelled") return;
        if (result !== "saved") throw new Error("Android could not save the review file");
      } else {
        download({ ...row, photo: new Blob([payload], { type: "application/json" }), originalName: REVIEW_FILENAME });
      }
      setMessage("D-01 review file ready to import in Nexus. The original stays in this gallery.");
    } catch {
      setError("D-01 review file could not be prepared. Check that the photo opens and try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const fieldStyle = {display:"grid",gap:4,marginTop:10};
  const inputStyle = {width:"100%",minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)",boxSizing:"border-box" as const};
  const dictating = noteListening || locationListening;
  const canCapture = !busy && !dictating && !(snagMode && photo);
  const projectNames = [...new Set(records.map(row => row.site).filter(name => name !== "Unassigned"))].sort();
  const currentSite = (site.trim() || "Unassigned").toLowerCase();
  const siteRecords = records.filter(row => row.site.trim().toLowerCase() === currentSite);
  const locationNames = [...new Set(siteRecords.map(row => row.object).filter(Boolean))].sort();
  const hasSnagsHere = snagMode && siteRecords.some(row => row.category === "defect" && row.object.trim().toLowerCase() === object.trim().toLowerCase());
  const preview = photo && <div className={snagMode ? "snag-preview" : undefined} style={{marginTop:10}}><Photo blob={photo} alt="Unsaved work photo"/><button type="button" disabled={busy} onClick={discardPhoto}>Discard selection</button></div>;
  return <div aria-label="Site photo evidence">
    <div className="camera-mode-switch" role="group" aria-label="Camera mode">
      <button type="button" aria-pressed={!snagMode} disabled={busy || dictating || levelCamera} onClick={() => setSnagMode(false)}>Photo</button>
      <button type="button" aria-pressed={snagMode} disabled={busy || dictating || levelCamera} onClick={() => setSnagMode(true)}>Snag List</button>
    </div>
    {snagMode && <div className="snag-location">
      <label style={fieldStyle}>Project (optional)<input style={inputStyle} value={site} maxLength={120} list="snag-projects" onChange={e => setSite(e.target.value)} disabled={busy || dictating}/></label>
      <datalist id="snag-projects">{projectNames.map(name => <option key={name} value={name}/>)}</datalist>
      <label style={fieldStyle}>Location<input required style={inputStyle} value={object} maxLength={120} list="snag-locations" placeholder="e.g. Level 2, Room 204" onChange={e => setObject(e.target.value)} disabled={busy || dictating}/></label>
      <datalist id="snag-locations">{locationNames.map(name => <option key={name} value={name}/>)}</datalist>
      <DictateNote target="location" onText={text => setObject(text.slice(0, 120))} disabled={busy || noteListening} onListeningChange={setLocationListening}/>
      <label className="snag-auto-dictate"><input type="checkbox" checked={autoDictate} onChange={e => setAutoDictate(e.target.checked)} disabled={busy || dictating}/>Dictate after each photo</label>
    </div>}
    <div className="work-camera-actions">
      <button className="camera-capture" type="button" disabled={!canCapture || levelCamera} onClick={() => cameraInput.current?.click()}>{hasSnagsHere ? "Take next photo" : "Take photo"}</button>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" style={{display:"none"}} disabled={busy} onChange={e=>{pick(e.currentTarget.files?.[0], true);e.currentTarget.value="";}}/>
      <button className="camera-capture" type="button" disabled={!canCapture || levelCamera} onClick={() => setLevelCamera(true)}>Level camera</button>
      <button className="camera-capture" type="button" disabled={!canCapture || levelCamera} onClick={() => galleryInput.current?.click()}>Import photo</button>
      <input ref={galleryInput} type="file" accept="image/*" style={{display:"none"}} disabled={busy} onChange={e=>{pick(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/>
    </div>
    {levelCamera && <LevelCamera onClose={() => setLevelCamera(false)} onPhoto={file => { pick(file, true); setLevelCamera(false); }} />}
    {snagMode && preview}
    <label style={fieldStyle}>{snagMode ? "Snag description" : "Notes"}<textarea style={inputStyle} value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} disabled={busy}/></label>
    <DictateNote controls={noteDictation} disabled={busy || locationListening} onListeningChange={setNoteListening} onText={text => setNote(current => [current.trim(), text].filter(Boolean).join("\n").slice(0, 1000))} />
    {!snagMode && <details className="site-photo-details">
      <summary>Site details (optional)</summary>
      <label style={fieldStyle}>Site / project<input aria-label="Site / project" style={inputStyle} value={site} maxLength={120} onChange={e=>setSite(e.target.value)} disabled={busy}/></label>
      <label style={fieldStyle}>Object / location<input aria-label="Object / location" style={inputStyle} value={object} maxLength={120} placeholder="e.g. Door D-017" onChange={e=>setObject(e.target.value)} disabled={busy}/></label>
      <label style={fieldStyle}>Photo type<select style={inputStyle} value={category} disabled={busy} onChange={e=>setCategory(e.target.value as NonNullable<Evidence["category"]>)}><option value="progress">Progress</option><option value="before">Before</option><option value="after">After</option><option value="defect">Defect / snag</option><option value="delivery">Delivery</option></select></label>
      {photo && <div style={{marginTop:10}}><button type="button" disabled={busy || locating} onClick={locate}>{locating?"Getting location…":"Attach current GPS"}</button>{location && <p>Location at tagging: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} (±{Math.round(location.accuracy)} m) <button type="button" disabled={busy} onClick={()=>setLocation(undefined)}>Remove GPS</button></p>}</div>}
    </details>}
    <button type="button" className="camera-save" disabled={!ready || !photo || busy || locating || dictating || (snagMode && (!object.trim() || !note.trim()))} onClick={save}>{busy ? "Working…" : snagMode ? "Save snag" : "Save site photo"}</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!snagMode && preview}
    {snagMode ? <SnagTable records={records}/> : <>
    <h3>Site gallery ({records.length})</h3>
    <label style={fieldStyle}>Filter by site<select style={inputStyle} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All sites</option>{Array.from(new Set(records.map(row=>row.site))).sort().map(name=><option key={name}>{name}</option>)}</select></label>
    <label style={fieldStyle}>Filter by photo type<select style={inputStyle} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">All photo types</option>{["progress","before","after","defect","delivery"].map(value=><option key={value}>{value}</option>)}</select></label>
    <label style={fieldStyle}>Find object / location<input style={inputStyle} value={objectFilter} onChange={e=>setObjectFilter(e.target.value)}/></label>
    <details className="site-photo-comparison" style={{marginTop:12,border:"1px solid var(--line)",padding:8}}>
      <summary>Compare before / after</summary>
      <p>Choose a before photo with an object reference, then a later after photo for exactly the same site and object. This is a manual comparison, not verification of completed work.</p>
      <label style={fieldStyle}>Before photo<select style={inputStyle} value={beforeId} onChange={e=>{setBeforeId(e.target.value);setAfterId("");}}><option value="">Choose before photo</option>{records.filter(row=>row.category==="before"&&row.object.trim()).map(row=><option key={row.id} value={row.id}>{row.site} / {row.object} / {new Date(row.recordedAt).toLocaleString()}</option>)}</select></label>
      <label style={fieldStyle}>After photo<select style={inputStyle} disabled={!before} value={afterId} onChange={e=>setAfterId(e.target.value)}><option value="">Choose after photo</option>{afterChoices.map(row=><option key={row.id} value={row.id}>{new Date(row.recordedAt).toLocaleString()} / {row.originalName}</option>)}</select></label>
      {before && !afterChoices.length && <p>No later after photo with the same site and object reference.</p>}
      {before&&after&&<div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:8}}><div><strong>Before</strong><Photo blob={before.photo} alt="Before work"/><small>{new Date(before.recordedAt).toLocaleString()}</small></div><div><strong>After</strong><Photo blob={after.photo} alt="After work"/><small>{new Date(after.recordedAt).toLocaleString()}</small></div></div>}
    </details>
    <button type="button" disabled={!filtered.length || busy} onClick={exportRegister}>Export register (JSON, metadata only)</button>
    <button type="button" disabled={!filtered.length || busy} onClick={exportPack}>Export photos and register (ZIP)</button>
    <button type="button" disabled={!filtered.length || busy} onClick={exportReport}>Printable photo report / Save as PDF</button>
    {ready && !filtered.length && <p>No saved photos for this selection.</p>}
    {filtered.map(row=><article key={row.id} style={{marginTop:12,padding:10,border:"1px solid var(--line)",borderRadius:8,overflowWrap:"anywhere"}}>
      <button type="button" aria-label={"Inspect photo: "+(row.object||row.site)} onClick={()=>setViewing(row.id)} style={{display:"block",width:"100%",background:"transparent",padding:0,border:0}}><Photo blob={row.photo} alt={row.object || row.site}/></button>
      {viewing===row.id&&<SitePhotoViewer key={row.id} blob={row.photo} alt={row.object||row.site} onClose={()=>setViewing(null)}/>}
      {marking===row.id&&<PhotoMarkup key={row.id} blob={row.photo} onSave={copy=>annotate(row.id,copy)} onClose={()=>setMarking(null)}/>}
      {row.annotatedPhoto&&<div><small>Annotated copy</small><Photo blob={row.annotatedPhoto} alt="Annotated copy"/></div>}
      <strong>{row.site}</strong>{row.object && <p>{row.object}</p>}
      <p>Recorded: {new Date(row.recordedAt).toLocaleString()} · {row.category ?? "progress"}</p>{row.location && <p>GPS at tagging: {row.location.latitude.toFixed(5)}, {row.location.longitude.toFixed(5)} (±{Math.round(row.location.accuracy)} m)</p>}{row.note && <p>{row.note}</p>}
      <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
        <button type="button" onClick={()=>download(row)}>Download original</button>
        {row.site === "Demo Site 01" && row.object === "D-01" && row.category === "defect" &&
          <button type="button" disabled={busy} onClick={() => void exportDoorReview(row)}>Export D-01 snag to Nexus</button>}
        <button type="button" disabled={busy||marking===row.id} onClick={()=>{if(!row.annotatedPhoto||window.confirm("Replace existing annotated copy? The original remains unchanged.")){setViewing(null);setMarking(row.id);}}}>Annotate photo</button>
        {row.annotatedPhoto&&<button type="button" onClick={()=>download({...row,photo:row.annotatedPhoto!,originalName:"annotated-"+row.id+".png"})}>Download annotated copy</button>}
        <button type="button" disabled={busy} onClick={()=>remove(row.id)}>Delete</button>
      </div>
    </article>)}
    </>}
  </div>;
}
