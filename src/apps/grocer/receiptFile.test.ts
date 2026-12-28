import { describe, expect, it } from "vitest";
import {
  MAX_PDF_BYTES,
  isPdfReceiptFile,
  prepareReceiptFile,
} from "./receiptFile";

describe("isPdfReceiptFile", () => {
  it("accepts the PDF mime type", () => {
    expect(isPdfReceiptFile({ name: "receipt", type: "application/pdf" })).toBe(
      true,
    );
  });

  it("accepts a .pdf name when the picker reports no type", () => {
    expect(isPdfReceiptFile({ name: "Kuitti.PDF", type: "" })).toBe(true);
  });

  it("rejects photos", () => {
    expect(isPdfReceiptFile({ name: "receipt.jpg", type: "image/jpeg" })).toBe(
      false,
    );
  });
});

describe("prepareReceiptFile (PDF)", () => {
  it("keeps a real PDF whole, with base64 for extraction", async () => {
    const file = new File(["%PDF-1.7 fake body"], "kuitti.pdf", {
      type: "application/pdf",
    });
    const prepared = await prepareReceiptFile(file);
    expect(prepared.kind).toBe("pdf");
    if (prepared.kind !== "pdf") return;
    expect(prepared.mimeType).toBe("application/pdf");
    expect(prepared.fileName).toBe("kuitti.pdf");
    expect(atob(prepared.base64Data)).toBe("%PDF-1.7 fake body");
  });

  it("rejects a renamed non-PDF", async () => {
    const file = new File(["not a pdf"], "kuitti.pdf", {
      type: "application/pdf",
    });
    await expect(prepareReceiptFile(file)).rejects.toThrow(/not really a PDF/);
  });

  it("rejects an oversized PDF", async () => {
    const file = new File([new Uint8Array(MAX_PDF_BYTES + 1)], "big.pdf", {
      type: "application/pdf",
    });
    await expect(prepareReceiptFile(file)).rejects.toThrow(/too large/);
  });
});
