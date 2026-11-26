import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { commentsFromDrive, ownerFromFile, paragraphsFromDocument, parseGoogleDocId } from "../src/docs/google.js";
import { scanTarget } from "../src/docs/scan.js";
import { splitParagraphs } from "../src/docs/text.js";
import { Store } from "../src/storage/db.js";

describe("documents", () => {
  it("splits paragraphs and keeps a single block intact", () => {
    expect(splitParagraphs("One line.\n\nTwo lines\nkept together.")).toEqual(["One line.", "Two lines kept together."]);
    expect(splitParagraphs("alpha\nbeta")).toEqual(["alpha", "beta"]);
  });

  it("scores a markdown file and attributes the author", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-doc-"));
    const file = path.join(dir, "memo.md");
    writeFileSync(file, "Please send the numbers.\n\nLet's circle back and leverage our synergies to move the needle.\n");
    const store = new Store(":memory:");
    const result = await scanTarget(file, { author: "Dana Cho", store, save: true, useLlm: false });
    expect(result.flagged).toBe(1);
    expect(result.paragraphs).toHaveLength(2);
    expect(result.paragraphs[1]?.analysis.flagged).toBe(true);
    expect(result.paragraphs[1]?.authorName).toBe("Dana Cho");
    const stored = store.listItems({ platform: "document" });
    expect(stored).toHaveLength(2);
    expect(stored[1]?.authorId).toBe("local:dana-cho");
    store.close();
  });

  it("reads author and text from a docx file", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-docx-"));
    const file = path.join(dir, "note.docx");
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
      </Types>`,
    );
    zip.file(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      </Relationships>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body><w:p><w:r><w:t>Let's circle back and leverage our synergies.</w:t></w:r></w:p></w:body>
      </w:document>`,
    );
    zip.file(
      "docProps/core.xml",
      `<?xml version="1.0" encoding="UTF-8"?>
      <cp:coreProperties xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties">
        <dc:creator>Lina Ortega</dc:creator>
      </cp:coreProperties>`,
    );
    writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
    const result = await scanTarget(file, { save: false, useLlm: false });
    expect(result.contributors).toContain("Lina Ortega");
    expect(result.paragraphs[0]?.authorName).toBe("Lina Ortega");
    expect(result.flagged).toBe(1);
  });

  it("reads text and author from a pdf", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-pdf-"));
    const file = path.join(dir, "note.pdf");
    writeFileSync(file, buildPdf("Let's circle back and leverage synergies", "Lina Ortega"));
    const result = await scanTarget(file, { save: false, useLlm: false });
    expect(result.paragraphs[0]?.authorName).toBe("Lina Ortega");
    expect(result.flagged).toBe(1);
    expect(result.paragraphs[0]?.analysis.phrases.map((phrase) => phrase.canonical)).toEqual(
      expect.arrayContaining(["circle back", "leverage", "synergy"]),
    );
  });

  it("parses a Google Doc body, owner, and comment authors", () => {
    expect(parseGoogleDocId("https://docs.google.com/document/d/abc_DEF-123/edit?usp=sharing")).toBe("abc_DEF-123");
    expect(parseGoogleDocId("gdoc:abc")).toBe("abc");
    expect(parseGoogleDocId("./memo.md")).toBeNull();
    const paragraphs = paragraphsFromDocument({
      body: {
        content: [
          { paragraph: { elements: [{ textRun: { content: "Let's circle back.\n" } }] } },
          {
            table: {
              tableRows: [
                {
                  tableCells: [{ content: [{ paragraph: { elements: [{ textRun: { content: "move the needle\n" } }] } }] }],
                },
              ],
            },
          },
        ],
      },
    });
    expect(paragraphs).toEqual(["Let's circle back.", "move the needle"]);
    expect(
      ownerFromFile({ owners: [{ displayName: "Dana Cho", emailAddress: "dana@example.com", permissionId: "perm1" }] })?.name,
    ).toBe("Dana Cho");
    const comments = commentsFromDrive({
      comments: [
        {
          id: "c1",
          content: "Can we <b>circle back</b>?",
          author: { displayName: "Priya Shah", permissionId: "perm2" },
        },
      ],
    });
    expect(comments[0]).toMatchObject({ authorName: "Priya Shah", text: "Can we circle back ?" });
  });
});

function buildPdf(message: string, author: string): Buffer {
  const content = `BT /F1 18 Tf 72 720 Td (${message.replace(/[()\\]/g, "")}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `6 0 obj\n<< /Author (${author}) /Title (Note) >>\nendobj\n`,
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body));
    body += object;
  }
  const xrefStart = Buffer.byteLength(body);
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  body += `${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body);
}
