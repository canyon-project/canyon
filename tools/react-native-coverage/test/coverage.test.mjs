import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { requestCoverage, saveCoverage } from "../src/collector.mjs";
import { androidSocketName, decodeCoverageResponse } from "../src/protocol.mjs";
import { createRuntime } from "../src/runtime.js";

const target = { platform: "android", app: "com.example.app", device: "emulator-5554" };
const file = "/repo/src/App.tsx";

function coverage(hit) {
  return {
    [file]: {
      path: file,
      s: { 0: hit },
      f: {},
      b: { 0: [hit, 0] },
      statementMap: {},
      fnMap: {},
      branchMap: {},
    },
  };
}

function bridge(getCoverage) {
  let requestId;
  let response;
  const respond = createRuntime({
    native: {
      readRequest: async () => {
        const id = requestId;
        requestId = undefined;
        return id ?? "";
      },
      respond: async (id, json) => {
        assert.equal(id, "runner-connection");
        response = JSON.parse(json);
      },
    },
    getCoverage,
  });
  return {
    respond,
    request: async () => {
      requestId = "runner-connection";
      await respond();
      return response;
    },
  };
}

test("没有 runner 请求时不读取覆盖率；收到请求仅返回原始计数和位置", async () => {
  let reads = 0;
  const app = bridge(() => {
    reads++;
    return coverage(1);
  });
  await app.respond();
  assert.equal(reads, 0);
  assert.deepEqual(await requestCoverage(target, app.request), coverage(1));
  assert.equal(reads, 1);
});

test("同一个采集点重复采集，仍分别写盘且不修改数据", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "canyon-coverage-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  let hits = 1;
  const app = bridge(() => coverage(hits));
  const first = await requestCoverage(target, app.request);
  assert.deepEqual(await readdir(output), []);
  const initialPath = await saveCoverage(output, first, "媒体列表");
  hits = 4;
  const laterPath = await saveCoverage(
    output,
    await requestCoverage(target, app.request),
    "媒体列表",
  );
  assert.notEqual(initialPath, laterPath);
  assert.deepEqual(JSON.parse(await readFile(initialPath, "utf8")), coverage(1));
  assert.deepEqual(JSON.parse(await readFile(laterPath, "utf8")), coverage(4));
});

test("未采到完整的 Istanbul 数据时明确报错", async () => {
  await assert.rejects(
    () => requestCoverage(target, bridge(() => undefined).request),
    /未返回有效/,
  );
  await assert.rejects(() => requestCoverage(target, async () => ({})), /未返回完整/);
  await assert.rejects(() => requestCoverage({ ...target, timeout: 0 }, appNeverCalled), /timeout/);
});

function appNeverCalled() {
  assert.fail("无效参数不应发起设备连接");
}

test("传输层校验应用 ID，并且不把它写入 Istanbul 对象", () => {
  const frame = `${target.app}\n${JSON.stringify(coverage(2))}`;
  assert.deepEqual(decodeCoverageResponse(frame, target.app), coverage(2));
  assert.throws(() => decodeCoverageResponse(frame, "com.other.app"), /其他应用/);
  assert.throws(() => decodeCoverageResponse(JSON.stringify(coverage(2)), target.app), /无效/);
});

test("Android 套接字名对任意长度的 applicationId 使用同样长度的摘要", () => {
  assert.equal(androidSocketName("abc"), "canyon-rn-coverage-ba7816bf8f01cfea414140de5dae2223");
  const longId = `com.${"example.".repeat(40)}app`;
  assert.equal(androidSocketName(longId).length, androidSocketName(target.app).length);
  assert.notEqual(androidSocketName(longId), androidSocketName(target.app));
});
