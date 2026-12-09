"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

type DictationBridge = {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage: (message: string) => void;
};

export default function DictateNote({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef<DictationBridge | null>(null);
  useEffect(() => () => {
    if (!active.current) return;
    active.current.onmessage = null;
    active.current.postMessage("cancel");
  }, []);

  function dictate() {
    if (active.current) {
      active.current.postMessage("stop");
      setNotice("Finishing dictation…");
      return;
    }
    const bridge = (window as Window & { NosmoDictation?: DictationBridge }).NosmoDictation;
    if (!bridge) {
      setNotice("Use the microphone on your keyboard to dictate into this field.");
      return;
    }
    active.current = bridge;
    setListening(true);
    setNotice("Speak your note.");
    bridge.onmessage = event => {
      bridge.onmessage = null;
      active.current = null;
      setListening(false);
      try {
        const { text, error } = JSON.parse(event.data);
        if (typeof text === "string" && text.trim()) {
          onText(text.trim());
          setNotice("Dictation added. You can edit the text.");
          return;
        }
        setNotice(typeof error === "string" ? error : "No text returned.");
      } catch {
        setNotice("No text returned.");
      }
    };
    bridge.postMessage((document.documentElement.lang || navigator.language).startsWith("pl") ? "pl-PL" : "en-GB");
  }

  return <div className="dictation-controls">
    <button type="button" disabled={disabled} onClick={dictate}><Mic />{listening ? "Finish dictation" : "Dictate note"}</button>
    {notice && <small role="status">{notice}</small>}
  </div>;
}
