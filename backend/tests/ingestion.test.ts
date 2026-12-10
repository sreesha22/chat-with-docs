import { describe, expect, it } from "vitest";
import { makeChunks } from "../src/documentIngestion.js";

describe("document chunking", () => {
  it("keeps table-like rows together in a table chunk", () => {
    const chunks = makeChunks([
      "Employee  Department  Start date\nAsha  Engineering  2025-01-01\nOmar  Finance  2025-02-01",
    ]);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].kind).toBe("table");
    expect(chunks[0].content).toContain("Omar  Finance  2025-02-01");
  });

  it("does not create chunks for image-only pages", () => {
    expect(makeChunks(["", "   "])).toEqual([]);
  });

  it("keeps page citations on text chunks", () => {
    const chunks = makeChunks(["Page one content", "Page two content"]);

    expect(chunks.map((chunk) => [chunk.pageStart, chunk.pageEnd])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });
});
