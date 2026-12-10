import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";
import { cleanup, signup } from "./helpers.js";

afterAll(cleanup);

// Inserts a document straight into the database for the given owner.
async function insertDocument(userId: string, filename: string) {
  const { rows } = await pool.query(
    "INSERT INTO documents (user_id, filename, status) VALUES ($1, $2, 'ready') RETURNING id",
    [userId, filename],
  );
  return rows[0].id as string;
}

describe("user isolation", () => {
  it("a user sees their own document", async () => {
    const a = await signup();
    const docId = await insertDocument(a.userId, "contract.pdf");
    const res = await a.agent.get(`/documents/${docId}`);
    expect(res.status).toBe(200);
    expect(res.body.document.filename).toBe("contract.pdf");
  });

  it("another user gets 404 for it, the same answer as for a document that does not exist", async () => {
    const a = await signup();
    const b = await signup();
    const docId = await insertDocument(a.userId, "secret-policy.pdf");

    const stolen = await b.agent.get(`/documents/${docId}`);
    expect(stolen.status).toBe(404);

    const missing = await b.agent.get("/documents/00000000-0000-4000-8000-000000000000");
    expect(missing.status).toBe(404);
    expect(stolen.body).toEqual(missing.body); // no hint that the document exists
  });

  it("another user's list never contains it, even if they ask for it with ?user_id=", async () => {
    const a = await signup();
    const b = await signup();
    await insertDocument(a.userId, "a-only.pdf");
    await insertDocument(b.userId, "b-only.pdf");

    const list = await b.agent.get("/documents").query({ user_id: a.userId });
    expect(list.status).toBe(200);
    const names = list.body.documents.map((d: { filename: string }) => d.filename);
    expect(names).toEqual(["b-only.pdf"]);
  });

  it("needs a login, and a malformed id is a clean 404", async () => {
    expect((await request(app).get("/documents")).status).toBe(401);
    const a = await signup();
    expect((await a.agent.get("/documents/not-a-uuid")).status).toBe(404);
    expect((await a.agent.get("/documents/1; DROP TABLE documents")).status).toBe(404);
  });
});
