import { Camera } from "lucide-react";
import { useState } from "react";

export function PhotoPicker({
  removable,
  onPhoto,
}: {
  removable?: boolean;
  onPhoto: (value: string) => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="photo-picker">
      <label>
        <Camera size={17} />
        {busy ? "Uploading…" : "Upload photo"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError("");
            try {
              if (
                !["image/jpeg", "image/png", "image/webp"].includes(
                  file.type,
                ) ||
                file.size > 10 * 1024 * 1024
              )
                throw Error("Choose a JPEG, PNG or WebP up to 10 MB.");
              const image = await createImageBitmap(file);
              const side = Math.min(image.width, image.height);
              const canvas = document.createElement("canvas");
              canvas.width = canvas.height = 240;
              const ctx = canvas.getContext("2d")!;
              ctx.fillStyle = "#f2f6f6";
              ctx.fillRect(0, 0, 240, 240);
              ctx.drawImage(
                image,
                (image.width - side) / 2,
                (image.height - side) / 2,
                side,
                side,
                0,
                0,
                240,
                240,
              );
              image.close();
              const data = canvas.toDataURL("image/jpeg", 0.82);
              if (data.length > 120000) throw Error("Choose a smaller image.");
              await onPhoto(data);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {removable && (
        <button
          type="button"
          disabled={busy}
          className="remove-photo"
          onClick={async () => {
            if (!window.confirm("Remove your profile photo?")) return;
            setBusy(true);
            setError("");
            try {
              await onPhoto("");
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Remove photo
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
