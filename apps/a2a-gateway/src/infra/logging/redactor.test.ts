import test from "node:test";
import assert from "node:assert/strict";
import { LogRedactor } from "./redactor.js";

test("LogRedactor 默认脱敏身份证手机号银行卡", () => {
  const redactor = new LogRedactor(true, []);
  const input = "身份证 11010519491231002X 手机 13800138000 银行卡 6222020202020202020";
  const output = redactor.redact(input);
  assert.equal(output.includes("11010519491231002X"), false);
  assert.equal(output.includes("13800138000"), false);
  assert.equal(output.includes("6222020202020202020"), false);
});

test("LogRedactor 支持自定义正则", () => {
  const redactor = new LogRedactor(true, ["token_[a-z0-9]+"]);
  const output = redactor.redact("my token_abc123");
  assert.equal(output.includes("token_abc123"), false);
});

test("LogRedactor 可动态关闭", () => {
  const redactor = new LogRedactor(true, []);
  redactor.update(false, []);
  const output = redactor.redact("13800138000");
  assert.equal(output.includes("13800138000"), true);
});

