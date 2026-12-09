"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Mic } from "lucide-react";

type DictationBridge = {
  onmessage: ((event: MessageEvent<string>) => void) | null;
  postMessage: (message: string) => void;
};

export type DictationControls = { start: () => void; cancel: () => void };

type DictateNoteProps = {
  onText: (text: string) => void;
  onListeningChange?: (listening: boolean) => void;
  disabled?: boolean;
  target?: "note" | "location";
  controls?: Ref<DictationControls>;
};

export default function DictateNote({ onText, onListeningChange, disabled, target = "note", controls }: DictateNoteProps) {
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef<DictationBridge | null>(null);
  useEffect(() => () => {
    if (!active.current) return;
    active.current.onmessage = null;
    active.current.postMessage("cancel");
  }, []);

  function start() {
    if (disabled || active.current) return;
    const bridge = (window as Window & { NosmoDictation?: DictationBridge }).NosmoDictation;
    if (!bridge) {
      setNotice("Use the microphone on your keyboard to dictate into this field.");
      return;
    }
    if (bridge.onmessage) {
      setNotice("Finish the current dictation first.");
      return;
    }
    active.current = bridge;
    setListening(true);
    onListeningChange?.(true);
    setNotice(target === "location" ? "Say the location name." : "Speak your note.");
    bridge.onmessage = event => {
      bridge.onmessage = null;
      active.current = null;
      setListening(false);
      onListeningChange?.(false);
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

  function cancel() {
    const bridge = active.current;
    if (bridge) {
      bridge.onmessage = null;
      active.current = null;
      bridge.postMessage("cancel");
      setListening(false);
      onListeningChange?.(false);
    }
    setNotice("");
  }

  function dictate() {
    if (!active.current) {
      start();
      return;
    }
    active.current.postMessage("stop");
    setNotice("Finishing dictation…");
  }

  useImperativeHandle(controls, () => ({ start, cancel }));

  return <div className="dictation-controls">
    <button type="button" disabled={disabled && !listening} onClick={dictate}><Mic />{listening ? "Finish dictation" : target === "location" ? "Dictate location" : "Dictate note"}</button>
    {notice && <small role="status">{notice}</small>}
  </div>;
}
