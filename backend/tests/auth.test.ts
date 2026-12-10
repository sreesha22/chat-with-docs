import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";
import { cleanup, PASSWORD, signup } from "./helpers.js";

afterAll(cleanup);

describe("auth", () => {
  it("signup sets an httpOnly cookie and never returns the password", async () => {
    const email = `test-${Date.now()}-a@example.com`;
    const res = await request(app).post("/auth/signup").send({ email, password: PASSWORD });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain("password");
    expect(res.headers["set-cookie"]?.[0]).toMatch(/HttpOnly/i);
    // clean this one up manually (it was not made through helpers)
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
  });

  it("rejects a short password and a bad email", async () => {
    const short = await request(app).post("/auth/signup").send({ email: "x@example.com", password: "short" });
    expect(short.status).toBe(400);
    const bad = await request(app).post("/auth/signup").send({ email: "not-an-email", password: PASSWORD });
    expect(bad.status).toBe(400);
  });

  it("rejects a duplicate email (even in different letter case)", async () => {
    const { agent, email } = await signup();
    const res = await agent.post("/auth/signup").send({ email: email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(409);
  });

  it("login works with the right password and fails with the wrong one", async () => {
    const { email } = await signup();
    const good = await request(app).post("/auth/login").send({ email, password: PASSWORD });
    expect(good.status).toBe(200);
    const bad = await request(app).post("/auth/login").send({ email, password: "wrong-password-123" });
    expect(bad.status).toBe(401);
    const unknown = await request(app).post("/auth/login").send({ email: "nobody@example.com", password: PASSWORD });
    expect(unknown.status).toBe(401);
    // same message for both, so attackers cannot tell which emails exist
    expect(unknown.body.error).toBe(bad.body.error);
  });

  it("/auth/me needs a valid cookie", async () => {
    const { agent, email } = await signup();
    const ok = await agent.get("/auth/me");
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe(email);

    expect((await request(app).get("/auth/me")).status).toBe(401);
    const forged = await request(app).get("/auth/me").set("Cookie", "token=not.a.real.token");
    expect(forged.status).toBe(401);
  });

  it("rejects tokens signed with the wrong secret or with no signature", async () => {
    const { userId } = await signup();
    const wrongSecret = jwt.sign({}, "x".repeat(40), { subject: userId });
    const res1 = await request(app).get("/auth/me").set("Cookie", `token=${wrongSecret}`);
    expect(res1.status).toBe(401);
    const unsigned = jwt.sign({}, "", { subject: userId, algorithm: "none" });
    const res2 = await request(app).get("/auth/me").set("Cookie", `token=${unsigned}`);
    expect(res2.status).toBe(401);
  });

  it("logout clears the cookie", async () => {
    const { agent } = await signup();
    const res = await agent.post("/auth/logout");
    expect(res.status).toBe(200);
    expect((await agent.get("/auth/me")).status).toBe(401);
  });
});
