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
export type LocalDocumentPhotoFields = {
  title: string;
  documentType: PhotoType;
  category: typeof choices[PhotoType]["category"];
  expiryDate: string;
};

export default function LocalDocumentPhoto({ file, onSave, onClose }: {
  file: File;
  onSave: (fields: LocalDocumentPhotoFields) => Promise<void>;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<PhotoType>("other");
  const [expiry, setExpiry] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || pending.current || !loaded) return;
    if (expiry && !parseAvailabilityDate(expiry)) {
      setError("Enter a valid expiry date.");
      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave({ title: title.trim(), documentType: type, category: choices[type].category, expiryDate: expiry });
      onClose();
    } catch {
      setError("The document could not be saved on this device.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <div className="backdrop">
    <form className="modal document-photo-modal" role="dialog" aria-modal="true" aria-label="Review document photo" onSubmit={save}>
      <h2>Review document photo</h2>
      <label>Document name<input autoFocus required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Document type<select value={type} onChange={event => setType(event.target.value as PhotoType)}>
        {Object.entries(choices).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
      </select></label>
      <label>Expiry date (optional)<input type="date" value={expiry} onChange={event => setExpiry(event.target.value)} /></label>
      <div className="document-photo-actions">
        <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
        <button className="primary" type="submit" disabled={saving || !loaded || !title.trim()}>Save on this device</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {url && <img src={url} alt="Document photo preview" onLoad={() => setLoaded(true)} onError={() => setError("This photo could not be opened. Take another photo.")} />}
    </form>
  </div>;
}
