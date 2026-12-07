"use client";
import { useEffect, useRef, useState } from "react";

type Evidence = {
  id: string; site: string; object: string; note: string;
  recordedAt: string; originalName: string; photo: Blob;
};
const DB = "nosmo-site-evidence-v1";
const STORE = "photos";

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
      const tx = db.transaction(STORE, mode);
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
  return url ? <img src={url} alt={alt} style={{width:"100%",maxHeight:250,objectFit:"contain"}}/> : null;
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

export default function SiteEvidence() {
  const [site, setSite] = useState("");
  const [object, setObject] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [records, setRecords] = useState<Evidence[]>([]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    listEvidence().then(rows => {
      if (active) { setRecords(rows); setReady(true); }
    }).catch(() => { if (active) setError("Local photo storage unavailable. No photo was saved."); });
    return () => { active = false; };
  }, []);
  function pick(file: File | undefined) {
    if (!file) return;
    setMessage(""); setError("");
    if (!file.type.startsWith("image/") || file.size > 25 * 1024 * 1024 || !file.size) {
      setError("Select an image up to 25 MB."); return;
    }
    setPhoto(file);
  }
  async function save() {
    if (!ready || !photo || !site.trim() || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const record: Evidence = {
        id: crypto.randomUUID(), site: site.trim(), object: object.trim(), note: note.trim(),
        recordedAt: new Date().toISOString(), originalName: photo.name, photo
      };
      await storeEvidence(record);
      setRecords(old => [record, ...old]);
      setPhoto(null); setNote(""); setObject("");
      setMessage("Saved on this device.");
    } catch { setError("Photo not saved. Check local storage and retry."); }
    finally { pending.current = false; setBusy(false); }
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
  const filtered = records.filter(row => !filter || row.site === filter).sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt));
  const fieldStyle = {display:"grid",gap:4,marginTop:10};
  const inputStyle = {width:"100%",minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)",boxSizing:"border-box" as const};
  return <div aria-label="Site photo evidence">
    <p>Keep work photos by site and object. Local storage only; no cloud sync. Export important evidence before clearing app data.</p>
    <label style={fieldStyle}>Site / project (required)<input style={inputStyle} value={site} maxLength={120} onChange={e=>setSite(e.target.value)} disabled={busy}/></label>
    <label style={fieldStyle}>Object / location (optional)<input style={inputStyle} value={object} maxLength={120} placeholder="e.g. Door D-017" onChange={e=>setObject(e.target.value)} disabled={busy}/></label>
    <label style={fieldStyle}>Notes<textarea style={inputStyle} value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} disabled={busy}/></label>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginTop:12}}>
      <label className="camera-capture">Take photo<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>{pick(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/></label>
      <label className="camera-capture">Import photo<input type="file" accept="image/*" disabled={busy} onChange={e=>{pick(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/></label>
    </div>
    {photo && <div style={{marginTop:10}}><Photo blob={photo} alt="Unsaved work photo"/><button type="button" disabled={busy} onClick={()=>setPhoto(null)}>Discard selection</button></div>}
    <button type="button" className="camera-save" disabled={!ready || !photo || !site.trim() || busy} onClick={save}>{busy ? "Working…" : "Save site photo"}</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    <h3>Site gallery ({records.length})</h3>
    <label style={fieldStyle}>Filter by site<select style={inputStyle} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All sites</option>{Array.from(new Set(records.map(row=>row.site))).sort().map(name=><option key={name}>{name}</option>)}</select></label>
    {ready && !filtered.length && <p>No saved photos for this selection.</p>}
    {filtered.map(row=><article key={row.id} style={{marginTop:12,padding:10,border:"1px solid var(--line)",borderRadius:8,overflowWrap:"anywhere"}}>
      <Photo blob={row.photo} alt={row.object || row.site}/>
      <strong>{row.site}</strong>{row.object && <p>{row.object}</p>}
      <p>Recorded: {new Date(row.recordedAt).toLocaleString()}</p>{row.note && <p>{row.note}</p>}
      <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
        <button type="button" onClick={()=>download(row)}>Download original</button>
        <button type="button" disabled={busy} onClick={()=>remove(row.id)}>Delete</button>
      </div>
    </article>)}
  </div>;
}
