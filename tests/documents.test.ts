import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { chunkText, docxText, pptxText, xlsxText } from "@/lib/doc-text";
import { fileKind, readableMime, safeFileName } from "@/lib/file-types";
import { DocumentReadSchema } from "@/lib/ai/schemas";

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe("file types", () => {
  it("recognises common field documents", () => {
    expect(fileKind("bill.PDF", "")).toBe("pdf");
    expect(fileKind("IMG_001.jpg", "image/jpeg")).toBe("image");
    expect(fileKind("PTT-2026.opus", "")).toBe("audio");
    expect(readableMime("PTT-2026.opus", "")).toBe("audio/ogg");
    expect(fileKind("sales.xlsx", "")).toBe("xlsx");
    expect(fileKind("old.doc", "application/msword")).toBeNull();
  });

  it("makes storage-safe names", () => {
    expect(safeFileName("Sunita bill (March).pdf")).toBe("Sunita_bill_March_.pdf");
    expect(safeFileName("..\\..\\evil.pdf")).not.toContain("..");
  });
});

describe("office files", () => {
  it("reads Word paragraphs and tables", () => {
    const data = zip({
      "word/document.xml":
        '<w:document><w:body><w:p><w:r><w:t>Soap base &amp; oils</w:t></w:r></w:p>' +
        "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Price</w:t></w:r></w:p></w:tc></w:tr>" +
        "<w:tr><w:tc><w:p><w:r><w:t>Soap base</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>₹200/kg</w:t></w:r></w:p></w:tc></w:tr></w:tbl>" +
        "</w:body></w:document>",
    });
    const text = docxText(data);
    expect(text).toContain("Soap base & oils");
    expect(text).toContain("Item | Price");
    expect(text).toContain("Soap base | ₹200/kg");
  });

  it("reads Excel sheets with shared strings and gaps", () => {
    const data = zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="Sales" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml": "<sst><si><t>Month</t></si><si><t>Units</t></si><si><t>March</t></si></sst>",
      "xl/worksheets/sheet1.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>450</v></c></row></sheetData></worksheet>',
    });
    expect(xlsxText(data)).toBe("Sheet: Sales\nMonth |  | Units\nMarch |  | 450");
  });

  it("reads PowerPoint slides in order", () => {
    const data = zip({
      "ppt/slides/slide2.xml": "<p:sld><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>",
      "ppt/slides/slide1.xml": "<p:sld><a:p><a:r><a:t>First</a:t></a:r></a:p></p:sld>",
    });
    expect(pptxText(data)).toBe("Slide 1\nFirst\n\nSlide 2\nSecond");
  });
});

describe("chunking", () => {
  it("covers the whole text with overlapping passages", () => {
    const text = Array.from({ length: 200 }, (_, i) => `Line ${i} about soap costs.`).join("\n");
    const chunks = chunkText(text, 500, 100);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.length <= 500)).toBe(true);
    expect(chunks[0].startsWith("Line 0")).toBe(true);
    expect(chunks.at(-1)!.endsWith("Line 199 about soap costs.")).toBe(true);
  });

  it("returns nothing for empty text", () => {
    expect(chunkText("   ")).toEqual([]);
  });
});

describe("document read schema", () => {
  it("drops invalid facts and fills defaults", () => {
    const r = DocumentReadSchema.parse({
      summary: "A bill.",
      facts: [{ section: "economics", statement: "Soap base costs ₹200/kg", value: 200, unit: "₹/kg" }, { section: "nope" }],
    });
    expect(r.facts).toHaveLength(1);
    expect(r.facts[0].value).toBe("200");
    expect(r.doc_type).toBe("document");
    expect(r.proposals).toEqual([]);
  });
});
