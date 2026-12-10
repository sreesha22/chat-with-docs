import request from "supertest";
import { expect } from "vitest";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";

const createdEmails: string[] = [];
export const PASSWORD = "correct-horse-battery";

// Signs up a brand-new user. The returned agent keeps the login cookie, like a browser.
export async function signup() {
  const email = `test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  createdEmails.push(email);
  const agent = request.agent(app);
  const res = await agent.post("/auth/signup").send({ email, password: PASSWORD });
  expect(res.status).toBe(201);
  return { agent, email, userId: res.body.user.id as string };
}

// Deletes the test users (their documents and chunks go with them) and closes the pool.
export async function cleanup() {
  await pool.query("DELETE FROM users WHERE email = ANY($1)", [createdEmails]);
  await pool.end();
}
