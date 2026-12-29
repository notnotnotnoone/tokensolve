import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import worker, { type Env } from "./worker.ts";

function fake(): Env {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(import.meta.dirname, "schema.sql"), "utf8"));
  const statement = (sql: string, values: any[] = []): any => ({
    bind: (...next: any[]) => statement(sql, next),
    run: async () => db.prepare(sql).run(...values),
    all: async () => ({ results: db.prepare(sql).all(...values) }),
  });
  return { DB: { prepare: (sql) => statement(sql) }, SALT: "test" };
}
const send = (env: Env, body: unknown, address = "1.1.1.1") =>
  worker.fetch(new Request("https://x/report", { method: "POST", headers: { "cf-connecting-ip": address }, body: typeof body === "string" ? body : JSON.stringify(body) }), env);
const read = async (env: Env) => (await worker.fetch(new Request("https://x/figures"), env)).json();
const rate = (value: number, plan = "Claude Pro") => ({ measured: [{ plan, limit: "five_hour", dollarsPerPercent: value, stretches: 3 }] });

test("each sender counts once a day, and the middle figure comes back", async () => {
  const env = fake();
  await send(env, rate(9), "a");
  await send(env, rate(0.3), "a");
  await send(env, rate(0.4), "b");
  await send(env, rate(500), "c");
  expect(await read(env)).toEqual([{ plan: "Claude Pro", kind: "five_hour", value: 0.4, reports: 3 }]);
});

test("unlisted plans, silly numbers and junk are not kept", async () => {
  const env = fake();
  await send(env, rate(0.3, "My plan"));
  await send(env, rate(-1));
  await send(env, { fixes: { "Claude Pro": { price: "free" }, Other: { price: 5 } } });
  expect((await send(env, "not json")).status).toBe(400);
  expect((await send(env, "x".repeat(30_000))).status).toBe(413);
  expect(await read(env)).toEqual([]);
  await send(env, { fixes: { "Claude Pro": { price: 25 } } });
  expect(await read(env)).toEqual([{ plan: "Claude Pro", kind: "price", value: 25, reports: 1 }]);
});
