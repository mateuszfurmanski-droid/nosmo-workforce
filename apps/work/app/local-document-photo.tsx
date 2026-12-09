"use client";

import { useEffect, useRef, useState } from "react";
import { parseAvailabilityDate } from "./availability-date";

const choices = {
  cscs_card: { label: "CSCS card", category: "Cards & licences" },
  certificate: { label: "Training certificate", category: "Certificates & training" },
  id_document: { label: "Private ID document", category: "ID / Right to Work" },
  other: { label: "Other document", category: "Other" },
} as const;

type PhotoType = keyof typeof choices;
const MIN_DOCUMENT_NAME_LENGTH = 3;
export type LocalDocumentPhotoFields = {
  title: string;
  documentType: PhotoType;
  category: typeof choices[PhotoType]["category"];
  expiryDate: string;
};

export default function LocalDocumentPhoto({ file, onSave, onClose }: {
  file: File;
  onSave: (file: File, fields: LocalDocumentPhotoFields) => Promise<void>;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<PhotoType>("other");
  const [expiry, setExpiry] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [horizontalCrop, setHorizontalCrop] = useState(0);
  const [verticalCrop, setVerticalCrop] = useState(0);
  const preview = useRef<HTMLImageElement>(null);
  const pending = useRef(false);
  const cleanTitle = title.trim();
  const hasName = Array.from(cleanTitle).length >= MIN_DOCUMENT_NAME_LENGTH;
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);

  async function scanImage() {
    const source = preview.current;
    if (!source || (!rotation && !horizontalCrop && !verticalCrop)) return file;
    const insetX = Math.round(source.naturalWidth * horizontalCrop / 100);
    const insetY = Math.round(source.naturalHeight * verticalCrop / 100);
    const width = Math.max(1, source.naturalWidth - 2 * insetX);
    const height = Math.max(1, source.naturalHeight - 2 * insetY);
    const scale = Math.min(1, 2400 / Math.max(width, height));
    const swap = rotation % 180 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((swap ? height : width) * scale));
    canvas.height = Math.max(1, Math.round((swap ? width : height) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Document canvas unavailable");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.drawImage(source, insetX, insetY, width, height, -width * scale / 2, -height * scale / 2, width * scale, height * scale);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => {
      if (value) resolve(value);
      else reject(new Error("Document image could not be encoded"));
    }, "image/jpeg", 0.92));
    return new File([blob], "document-scan.jpg", { type: "image/jpeg" });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasName || pending.current || !loaded) return;
    if (expiry && !parseAvailabilityDate(expiry)) {
      setError("Enter a valid expiry date.");
      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave(await scanImage(), { title: cleanTitle, documentType: type, category: choices[type].category, expiryDate: expiry });
      onClose();
    } catch {
      setError("Couldn’t save this document. Your photo is still here. Try Save again.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <div className="backdrop">
    <form className="document-photo-modal document-scan-review" role="dialog" aria-modal="true" aria-labelledby="scan-review-title" onSubmit={save}>
      <h2 id="scan-review-title">Review document photo</h2>
      <div className="document-scan-body">
        <label>Document name
          <input required minLength={MIN_DOCUMENT_NAME_LENGTH} maxLength={120} value={title} disabled={saving}
            aria-describedby={!hasName ? "scan-name-help" : undefined} onChange={event => setTitle(event.target.value)} />
        </label>
        {!hasName && <p id="scan-name-help" className="document-scan-hint">Enter at least {MIN_DOCUMENT_NAME_LENGTH} characters to save.</p>}
        <label>Document type<select value={type} disabled={saving} onChange={event => setType(event.target.value as PhotoType)}>
          {Object.entries(choices).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
        </select></label>
        <label>Expiry date (optional)<input type="date" value={expiry} disabled={saving} onChange={event => setExpiry(event.target.value)} /></label>
        <details className="document-scan-tools">
          <summary>Crop and rotate</summary>
          <button type="button" disabled={!loaded || saving} onClick={() => setRotation(value => (value + 90) % 360)}>Rotate 90°</button>
          <label>Crop sides<input type="range" disabled={!loaded || saving} min={0} max={35} value={horizontalCrop} onChange={event => setHorizontalCrop(event.target.valueAsNumber)} /></label>
          <label>Crop top and bottom<input type="range" disabled={!loaded || saving} min={0} max={35} value={verticalCrop} onChange={event => setVerticalCrop(event.target.valueAsNumber)} /></label>
        </details>
        {url && <div className="document-scan-preview">
          <img ref={preview} src={url} alt="Document photo preview"
            style={{ rotate: `${rotation}deg`, clipPath: `inset(${verticalCrop}% ${horizontalCrop}%)` }}
            onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setError("This photo could not be opened. Take another photo."); }} />
        </div>}
      </div>
      <footer className="document-scan-footer">
        {error && <p role="alert">{error}</p>}
        <div className="document-photo-actions">
          <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="document-scan-save" type="submit" disabled={saving || !loaded || !hasName}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </footer>
    </form>
  </div>;
}
