import { jsPDF } from "jspdf";
import { ledger, labels, signed, decimal } from "./ledger";
import type { Data, Contact } from "./data";

export function downloadStatement(data: Data, contact: Contact) {
  const profile = data.profile!;
  const { rows, running, balances, sides } = ledger(
    data.transactions.filter((e) => e.contact_id === contact.id),
  );
  const net = balances.get(contact.id) ?? 0;
  const side = sides.get(contact.id);
  const money = (n: number) =>
    profile.currency + " " + decimal(n).replace(/\B(?=(\d{3})+\.)/g, ",");
  const green = "#00683f",
    red = "#ab233f",
    ink = "#1f2937",
    muted = "#515c68";
  const tone = (n: number) => (n > 0 ? green : n < 0 ? red : ink);
  const status = (n: number) =>
    n > 0 ? "Owed to you" : n < 0 ? "You owe" : "Settled";
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  // Render with the device's fonts to preserve names and notes in local scripts.
  const canvas = document.createElement("canvas");
  canvas.width = 1785;
  canvas.height = 2526;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(3, 3);
  function text(
    value: string,
    x: number,
    y: number,
    size = 11,
    color = ink,
    bold = false,
    align: CanvasTextAlign = "left",
    width = 510,
  ) {
    ctx.font = (bold ? "bold " : "") + size + "px system-ui, sans-serif";
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, width);
  }
  let y = 0,
    page = 0;
  function start() {
    page++;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 595, 842);
    text("YaraPay", 36, 48, 21, ink, true);
    text("Hisab statement", 559, 48, 13, muted, true, "right");
    text(profile.name + "   /   " + contact.name, 36, 78, 15, ink, true);
    text(
      (data.offline ? "Saved offline copy · " : "") +
        new Date().toLocaleDateString("en-GB") +
        "   ·   " +
        rows.length +
        " posted entries including archived",
      36,
      100,
      10,
      muted,
    );
    text("You owe", 36, 135, 10, red, true);
    text("Owed to you", 212, 135, 10, green, true);
    text("Net · " + status(net), 388, 135, 10, tone(net), true);
    text(money(side?.youOwe ?? 0), 36, 154, 13, red, true, "left", 160);
    text(money(side?.theyOwe ?? 0), 212, 154, 13, green, true, "left", 160);
    text(money(net), 388, 154, 13, tone(net), true, "left", 165);
    ctx.fillStyle = ink;
    ctx.fillRect(36, 178, 523, 28);
    text("Date", 44, 196, 10, "white");
    text("Transaction", 120, 196, 10, "white");
    text("Amount", 406, 196, 10, "white", false, "right");
    text("Running balance", 551, 196, 10, "white", false, "right");
    y = 228;
  }
  function finish() {
    text("YaraPay  /  Personal ledger", 36, 818, 10, muted);
    text("Page " + page, 559, 818, 10, muted, false, "right");
    if (page > 1) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, 595, 842);
  }
  start();
  if (!rows.length) text("No posted transactions.", 36, y);
  for (const e of rows.reverse()) {
    const balance = running.get(e.id)!;
    const lines: string[] = [];
    let line = "";
    ctx.font = "10px system-ui, sans-serif";
    const detail = [
      e.category,
      e.description,
      e.bank,
      e.archived ? "Archived" : "",
    ]
      .filter(Boolean)
      .join(" · ");
    for (const word of detail.split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width <= 168) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const c of word) {
        if (ctx.measureText(line + c).width > 168) {
          lines.push(line);
          line = "";
        }
        line += c;
      }
    }
    if (line) lines.push(line);
    const h = 38 + lines.length * 14;
    if (y > 228 && y + h > 798) {
      finish();
      start();
    }
    text(e.day, 44, y, 10);
    text(labels[e.kind], 120, y, 11, ink, true);

    text(money(e.amount), 406, y, 11, tone(signed(e)), true, "right", 106);
    text(
      signed(e) > 0 ? "In your favor" : "In their favor",
      406,
      y + 15,
      9,
      muted,
      false,
      "right",
    );
    text(money(balance), 551, y, 11, tone(balance), true, "right", 130);
    text(status(balance), 551, y + 15, 9, tone(balance), false, "right");
    y += 16;
    for (const line of lines) {
      if (y > 782) {
        finish();
        start();
        text(e.day, 44, y, 10);
        text("Continued", 120, y, 10, muted);
        y += 16;
      }
      text(line, 120, y, 10, muted);
      y += 14;
    }
    y += 22;
    ctx.fillStyle = "#dcdfe0";
    ctx.fillRect(36, y - 20, 523, 1);
  }
  finish();
  pdf.save(
    "YaraPay-" + contact.name.replace(/[^\p{L}\p{N}]+/gu, "-") + "-hisab.pdf",
  );
}
