import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ScanLine, X } from "lucide-react";
import type { Profile } from "../lib/data";
import { Button } from "./ui/button";
export function FriendQR({
  profile,
  compact,
  demo,
  scanned,
}: {
  profile: Profile;
  compact: boolean;
  demo: boolean;
  scanned: (code: string) => void;
}) {
  const [open, set] = useState(false);
  return (
    <section className="panel friend-qr">
      {!compact && (
        <>
          <h2>My friend QR</h2>
          <QRCodeSVG
            value={"hisab:friend:" + (profile.friend_code ?? "demo")}
            size={172}
            marginSize={4}
            level="M"
            title="Hisab friend code"
          />
          <strong>{profile.name}</strong>
          <small>
            {demo
              ? "Sample QR · Sign in to share your own code."
              : "Have a friend scan this in Hisab to send you a request."}
          </small>
        </>
      )}
      <Button variant="outline" onClick={() => set(true)}>
        <ScanLine />
        Scan friend QR
      </Button>
      {open && (
        <Scanner
          demo={demo}
          own={profile.friend_code}
          close={() => set(false)}
          found={scanned}
        />
      )}
    </section>
  );
}
function Scanner({
  demo,
  own,
  close,
  found,
}: {
  demo: boolean;
  own?: string;
  close: () => void;
  found: (code: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [error, fail] = useState("");
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let stream: MediaStream | undefined,
      stop = false,
      timer: number;
    const release = () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    async function scan() {
      if (!navigator.mediaDevices?.getUserMedia) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      if (stop) {
        release();
        return;
      }
      const v = video.current!;
      v.srcObject = stream;
      await v.play();
      const { default: decode } = await import("jsqr");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      function frame() {
        if (stop) return;
        if (v.videoWidth && v.readyState >= 2) {
          const side = Math.min(v.videoWidth, v.videoHeight);
          const size = Math.min(side, 560);
          canvas.width = canvas.height = size;
          ctx.drawImage(
            v,
            (v.videoWidth - side) / 2,
            (v.videoHeight - side) / 2,
            side,
            side,
            0,
            0,
            size,
            size,
          );
          const result = decode(
            ctx.getImageData(0, 0, size, size).data,
            size,
            size,
          );
          if (result) {
            const code =
              /^hisab:friend:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
                .exec(result.data)?.[1]
                ?.toLowerCase();
            if (demo) fail("Sign in to send friend requests.");
            else if (!code || code === own)
              fail("Scan another person’s Hisab QR code.");
            else {
              release();
              close();
              found(code);
              return;
            }
          }
        }
        timer = window.setTimeout(frame, 200);
      }
      frame();
    }
    void scan().catch(() => {
      if (!stop)
        fail(
          "Camera unavailable. Allow camera access on HTTPS or paste a friend code instead.",
        );
      release();
    });
    return () => {
      release();
      modal.close();
    };
  }, [close, demo, found, own]);
  return (
    <dialog ref={dialog} aria-label="Scan friend QR" onCancel={close}>
      <div className="heading">
        <h2>Scan friend QR</h2>
        <Button variant="ghost" aria-label="Close scanner" onClick={close}>
          <X />
        </Button>
      </div>
      <video ref={video} muted playsInline />
      <p role="status">
        {error ||
          "Center their QR code. You’ll confirm before sending a request."}
      </p>
    </dialog>
  );
}
