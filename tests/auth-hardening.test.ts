import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter, getClientIp } from "../lib/auth/rate-limit.ts";
import { isAccountType } from "../lib/auth/account-type.ts";

test("rate limiter allows up to the limit, then blocks", () => {
  const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
  const now = 1_000_000;
  assert.equal(limiter.check("ip", now).allowed, true);
  assert.equal(limiter.check("ip", now).allowed, true);
  assert.equal(limiter.check("ip", now).allowed, true);
  const blocked = limiter.check("ip", now + 1_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 59);
});

test("rate limiter keys are independent and windows reset", () => {
  const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 });
  assert.equal(limiter.check("a", 0).allowed, true);
  assert.equal(limiter.check("b", 0).allowed, true);
  assert.equal(limiter.check("a", 500).allowed, false);
  assert.equal(limiter.check("a", 1_000).allowed, true);
});

test("rate limiter stays bounded in memory", () => {
  const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
  limiter.check("a", 0);
  limiter.check("b", 0);
  limiter.check("c", 0);
  // "a" was evicted, so it starts a fresh window.
  assert.equal(limiter.check("a", 0).allowed, true);
});

test("client IP comes from the first x-forwarded-for entry", () => {
  assert.equal(getClientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" })), "203.0.113.5");
  assert.equal(getClientIp(new Headers({ "x-real-ip": "198.51.100.7" })), "198.51.100.7");
  assert.equal(getClientIp(new Headers()), "unknown");
});

test("only known account types are accepted", () => {
  for (const value of ["fan", "athlete", "coach", "gym_owner", "partner"]) {
    assert.equal(isAccountType(value), true);
  }
  for (const value of ["admin", "", "FAN", null, undefined, 1]) {
    assert.equal(isAccountType(value), false);
  }
});
