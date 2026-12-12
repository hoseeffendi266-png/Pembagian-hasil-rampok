import { calculate, type Calculation } from "./calc";
import { fileStamp, formatDateTime, percentId, rupiah, slug } from "./format";
import { heistTypeLabel } from "./heist-types";
import { summarizePayout } from "./payout";
import type { AppData, Heist } from "./types";

export function download(filename: string, content: BlobPart, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJson(data: AppData) {
  download(`backup-rampokan-${fileStamp()}.json`, JSON.stringify(data, null, 2), "application/json");
}

const csvCell = (v: string | number) => {
  const s = String(v);
  // cegah formula injection saat dibuka di Excel/Sheets
  const safe = /^[=+\-@]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csvRow = (cells: (string | number)[]) => cells.map(csvCell).join(",");

export function exportCsv(heist: Heist, calc: Calculation = calculate(heist)) {
  const title = heist.title || "Rampokan tanpa judul";
  const lines: string[] = [];
  lines.push(csvRow(["Laporan Pembagian Rampokan"]));
  lines.push(csvRow(["Judul", title]));
  lines.push(csvRow(["Waktu", formatDateTime(heist.updatedAt)]));
  lines.push(csvRow(["Jenis heist", heistTypeLabel(heist.type) ?? "Belum dipilih"]));
  lines.push(csvRow(["Maksimal peserta", calc.maxParticipants ?? "-"]));
  lines.push("");
  lines.push(csvRow(["Ringkasan", "Rupiah"]));
  lines.push(csvRow(["Total hasil rampokan (uang kotor)", calc.gross]));
  lines.push(csvRow(["Total harga bersih alat", calc.toolCostNet]));
  lines.push(csvRow(["Total penggantian alat (uang kotor)", calc.totalReimbursement]));
  lines.push(csvRow(["Uang siap dibagikan", calc.distributable]));
  lines.push(csvRow(["Jumlah peserta", calc.participantCount]));
  const pay = summarizePayout(heist, calc);
  if (calc.isValid) {
    lines.push(csvRow(["Peserta sudah menerima uang", pay.paidCount]));
    lines.push(csvRow(["Peserta belum menerima uang", pay.unpaidCount]));
    lines.push(csvRow(["Total uang sudah dibagikan", pay.paidAmount]));
    lines.push(csvRow(["Total uang belum dibagikan", pay.unpaidAmount]));
    lines.push(csvRow(["Progress pembagian uang", percentId(pay.percent)]));
  }
  lines.push("");
  lines.push(csvRow(["No", "Nama Peserta", "Bagian Hasil", "Penggantian Alat", "Total Diterima", "Status", "Waktu Dibagikan"]));
  if (calc.isValid) {
    const byId = new Map(heist.participants.map((p) => [p.id, p]));
    calc.rows.forEach((r, i) => {
      const paidAt = byId.get(r.participantId)?.paidAt ?? null;
      lines.push(csvRow([i + 1, r.name, r.share, r.reimbursement, r.total, paidAt ? "Sudah Dibagikan" : "Belum Dibagikan", paidAt ? formatDateTime(paidAt) : ""]));
    });
    lines.push(
      csvRow([
        "",
        "Total",
        calc.rows.reduce((s, r) => s + r.share, 0),
        calc.totalReimbursement,
        calc.totalPaidOut,
        `${pay.paidCount}/${pay.total} dibagikan`,
        "",
      ]),
    );
  } else {
    lines.push(csvRow(["", "Pembagian tidak valid: " + calc.issues.filter((i) => i.level === "error").map((i) => i.message).join(" ")]));
  }
  lines.push("");
  lines.push(csvRow(["Pembeli", "Alat", "Jumlah", "Harga Bersih Satuan", "Uang Kotor Dibutuhkan Satuan", "Total Harga Bersih", "Total Penggantian (Uang Kotor)"]));
  calc.purchaseLines.forEach((l) =>
    lines.push(csvRow([l.buyerName, l.toolName, l.quantity, l.unitPrice, l.unitGross, l.totalPrice, l.reimbursement])),
  );
  download(`rampokan-${slug(title)}-${fileStamp()}.csv`, "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8");
}

export async function exportPdf(heist: Heist, calc: Calculation = calculate(heist)) {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableMod.default;
  const pay = summarizePayout(heist, calc);
  const title = heist.title || "Rampokan tanpa judul";
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const green: [number, number, number] = [22, 101, 62];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Laporan Pembagian Rampokan", margin, 52);
  doc.setFontSize(12);
  doc.text(title, margin, 72);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(`Jenis: ${heistTypeLabel(heist.type) ?? "belum dipilih"}  |  Dicatat: ${formatDateTime(heist.updatedAt)}  |  Peserta: ${calc.participantCount}/${calc.maxParticipants ?? "-"}`, margin, 88);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 104,
    head: [["Ringkasan", "Jumlah"]],
    body: [
      ["Total hasil rampokan (uang kotor)", rupiah(calc.gross)],
      ["Total harga bersih alat", rupiah(calc.toolCostNet)],
      ["Total penggantian alat (uang kotor)", "-" + rupiah(calc.totalReimbursement)],
      ["Uang siap dibagikan", rupiah(calc.distributable)],
      ["Bagian hasil per orang", calc.isValid ? rupiah(calc.baseShare) : "-"],
      ...(calc.isValid
        ? [
            ["Peserta sudah menerima uang", `${pay.paidCount} dari ${pay.total} (${percentId(pay.percent)})`],
            ["Total uang sudah dibagikan", rupiah(pay.paidAmount)],
            ["Total uang belum dibagikan", rupiah(pay.unpaidAmount)],
          ]
        : []),
    ],
    theme: "grid",
    headStyles: { fillColor: green },
    columnStyles: { 1: { halign: "right" } },
    styles: { fontSize: 9 },
    margin: { left: margin, right: margin },
  });

  const afterSummary = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  if (calc.isValid) {
    autoTable(doc, {
      startY: afterSummary + 18,
      head: [["No", "Nama Peserta", "Bagian Hasil", "Penggantian Alat", "Total Diterima", "Status"]],
      body: [
        ...calc.rows.map((r, i) => {
          const paidAt = heist.participants.find((p) => p.id === r.participantId)?.paidAt ?? null;
          return [
            String(i + 1),
            r.name + (r.hasPurchases ? " (beli alat)" : ""),
            rupiah(r.share),
            rupiah(r.reimbursement),
            rupiah(r.total),
            paidAt ? `Sudah\n${formatDateTime(paidAt)}` : "Belum",
          ];
        }),
        ["", "Total", rupiah(calc.rows.reduce((s, r) => s + r.share, 0)), rupiah(calc.totalReimbursement), rupiah(calc.totalPaidOut), `${pay.paidCount}/${pay.total}`],
      ],
      theme: "grid",
      headStyles: { fillColor: green },
      columnStyles: { 0: { halign: "center", cellWidth: 30 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { cellWidth: 82 } },
      styles: { fontSize: 9 },
      margin: { left: margin, right: margin },
    });
  }

  if (calc.purchaseLines.length > 0) {
    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    autoTable(doc, {
      startY: y + 18,
      head: [["Pembeli", "Alat", "Jml", "Harga Bersih", "Uang Kotor", "Total Bersih", "Penggantian"]],
      body: calc.purchaseLines.map((l) => [
        l.buyerName,
        l.toolName,
        String(l.quantity),
        rupiah(l.unitPrice),
        rupiah(l.unitGross),
        rupiah(l.totalPrice),
        rupiah(l.reimbursement),
      ]),
      theme: "grid",
      headStyles: { fillColor: green },
      columnStyles: { 2: { halign: "center" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
      styles: { fontSize: 9 },
      margin: { left: margin, right: margin },
    });
  }

  const end = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  doc.setFontSize(8);
  doc.setTextColor(110);
  const note = calc.isValid
    ? calc.remainder > 0
      ? `Sisa pembulatan ${rupiah(calc.remainder)} dibagikan Rp1 kepada ${calc.remainder} peserta secara acak-deterministik. Total dibayarkan sama dengan total hasil rampokan.`
      : "Pembagian habis tanpa sisa pembulatan. Total dibayarkan sama dengan total hasil rampokan."
    : "Pembagian tidak valid: " + calc.issues.filter((i) => i.level === "error").map((i) => i.message).join(" ");
  doc.text(doc.splitTextToSize(note, 515), margin, end + 24);

  doc.save(`rampokan-${slug(title)}-${fileStamp()}.pdf`);
}
