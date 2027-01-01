import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, ScanLine, X } from "lucide-react";
import { qrFriend, type Profile } from "../lib/data";
import { Button } from "./ui/button";
export function FriendQR({
  profile,
  compact,
  demo,
  scanned,
  refresh,
  addContact,
}: {
  profile: Profile;
  compact: boolean;
  demo: boolean;
  scanned: (code: string) => void;
  refresh: () => Promise<void>;
  addContact: ReactNode;
}) {
  const [open, set] = useState(false),
    [invite, show] = useState<string>(),
    [match, review] = useState<{
      name: string;
      currency: string;
      code: string;
    }>(),
    [contact, connected] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const viewer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!invite) return;
    const timeout = setTimeout(() => show(undefined), 120000);
    return () => {
      clearTimeout(timeout);
      if (!demo) void qrFriend("cancel", invite).catch(() => {});
    };
  }, [invite, demo]);
  useEffect(() => {
    if (match) viewer.current?.showModal();
  }, [match]);
  async function issue() {
    if (invite) {
      show(undefined);
      return;
    }
    lock(true);
    fail("");
    try {
      show(demo ? "demo" : (await qrFriend("show")).code);
    } catch (err) {
      fail((err as Error).message);
    } finally {
      lock(false);
    }
  }
  async function found(code: string, legacy: boolean) {
    if (legacy) {
      scanned(code);
      return;
    }
    lock(true);
    fail("");
    connected("");
    try {
      const info = await qrFriend("preview", code);
      review({ name: info.name, currency: info.currency, code });
    } catch (err) {
      fail((err as Error).message);
    } finally {
      lock(false);
    }
  }
  async function connect() {
    if (!match || busy) return;
    lock(true);
    fail("");
    try {
      const result = await qrFriend("connect", match.code);
      review(undefined);
      await refresh();
      connected(result.contact);
    } catch (err) {
      fail((err as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className={compact ? "people-actions" : "panel friend-qr"}>
        {compact ? (
          <div className="panel">
            <h2>Private contact</h2>
            <p>For someone who doesn’t use Hisab. Only you see the entries.</p>
            {addContact}
          </div>
        ) : (
          <h2>My friend QR</h2>
        )}
        <div className={compact ? "panel connect-choice" : "qr-options"}>
          {compact && <h2>Connect on Hisab</h2>}
          <p>
            Scan a friend’s QR to sync new transactions between your accounts.
          </p>
          <div className="actions">
            <Button
              disabled={busy}
              onClick={() => {
                fail("");
                set(true);
              }}
            >
              <ScanLine />
              Scan QR
            </Button>
            <Button disabled={busy} variant="outline" onClick={issue}>
              <QrCode />
              {invite ? "Hide QR" : "Show my QR"}
            </Button>
          </div>
          {invite && (
            <div className="invite">
              <QRCodeSVG
                value={"hisab:connect:" + invite}
                size={184}
                marginSize={4}
                level="M"
                title="Hisab connection code"
              />
              <strong>{profile.name}</strong>
              <small>
                {demo
                  ? "Demo QR only. Sign in to sync with a friend."
                  : "Show only to the person you want to connect with. One scan connects both accounts. Expires in two minutes."}
              </small>
            </div>
          )}
          {error && !match && <p role="alert">{error}</p>}
          {contact && (
            <Link href={"/people/" + contact}>
              Connected · Open shared ledger →
            </Link>
          )}
        </div>
      </section>
      {open && (
        <Scanner
          demo={demo}
          own={profile.friend_code}
          close={() => set(false)}
          found={found}
        />
      )}
      {match && (
        <dialog
          ref={viewer}
          aria-label="Connect on Hisab"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) review(undefined);
          }}
        >
          <div className="heading">
            <h2>Connect with {match.name}?</h2>
            <Button
              disabled={busy}
              aria-label="Close"
              variant="ghost"
              onClick={() => review(undefined)}
            >
              <X />
            </Button>
          </div>
          <p>
            New {match.currency} entries, bill shares, repayments and changes
            will appear in both accounts. Private contacts and earlier private
            transactions stay separate.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="notice-actions actions">
            <Button disabled={busy} onClick={connect}>
              Connect &amp; sync
            </Button>
          </div>
        </dialog>
      )}
    </>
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
  found: (code: string, legacy: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [error, fail] = useState("");
  const callbacks = useRef({ close, found });
  useEffect(() => {
    callbacks.current = { close, found };
  }, [close, found]);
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
            const match =
              /^hisab:(friend|connect):([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(
                result.data,
              );
            const code = match?.[2]?.toLowerCase();
            if (demo) fail("Sign in to send friend requests.");
            else if (!code || code === own)
              fail("Scan another person’s Hisab QR code.");
            else {
              release();
              callbacks.current.close();
              callbacks.current.found(code, match?.[1] === "friend");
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
  }, [demo, own]);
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
        {error || "Center their QR code. Check their name before connecting."}
      </p>
    </dialog>
  );
}
