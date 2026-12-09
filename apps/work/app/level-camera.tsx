"use client";

import { useEffect, useRef, useState } from "react";

export default function LevelCamera({ onPhoto, onClose }: { onPhoto: (file: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [angle, setAngle] = useState<number>();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [capturing, setCapturing] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let stream: MediaStream | undefined;
    let stopped = false;
    function stop() {
      stream?.getTracks().forEach(track => track.stop());
      setReady(false);
    }
    function hide() {
      if (document.hidden) {
        stopped = true;
        stop();
      }
    }
    function orient(event: DeviceOrientationEvent) {
      const rotation = screen.orientation?.angle ?? 0;
      const tilt = rotation === 90 || rotation === 270 ? event.beta : event.gamma;
      if (tilt !== null) {
        const nearHorizontal = ((tilt + 270) % 180) - 90;
        setAngle(Math.round(nearHorizontal * (rotation >= 180 ? -10 : 10)) / 10);
      }
    }
    window.addEventListener("deviceorientation", orient);
    document.addEventListener("visibilitychange", hide);
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } },
        });
        if (stopped || !video.current) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (!stopped) setReady(true);
      } catch {
        if (!stopped) setError("Camera preview is unavailable. Use Take photo or Import photo.");
      }
    }
    void open();
    return () => {
      mounted.current = false;
      stopped = true;
      stream?.getTracks().forEach(track => track.stop());
      window.removeEventListener("deviceorientation", orient);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  function capture() {
    const frame = video.current;
    if (!frame?.videoWidth || capturing) return;
    setCapturing(true);
    const canvas = document.createElement("canvas");
    canvas.width = frame.videoWidth;
    canvas.height = frame.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCapturing(false);
      setError("The camera frame could not be captured.");
      return;
    }
    context.drawImage(frame, 0, 0);
    canvas.toBlob(blob => {
      if (!mounted.current) return;
      if (blob) onPhoto(new File([blob], "site-photo.jpg", { type: "image/jpeg" }));
      else {
        setCapturing(false);
        setError("The camera frame could not be captured.");
      }
    }, "image/jpeg", 0.9);
  }

  return <section className="level-camera" aria-label="Camera with level">
    <div className="level-camera-preview">
      <video ref={video} autoPlay muted playsInline aria-label="Live camera preview" />
      {angle !== undefined && <span className={Math.abs(angle) <= 1 ? "level-line level" : "level-line"} style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true" />}
    </div>
    <p>{angle === undefined ? "Waiting for level sensor" : `${angle.toFixed(1)}° · ${Math.abs(angle) <= 1 ? "Level" : "Tilt"}`}</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={onClose}>Close level camera</button>
    <button type="button" onClick={capture} disabled={!ready || capturing}>Capture photo</button>
  </section>;
}
