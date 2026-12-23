import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { androidSocketName, decodeCoverageResponse } from "./protocol.mjs";

const exec = promisify(execFile);
const maxBytes = 32 * 1024 * 1024;
const iosPort = 18687;

async function run(program, args) {
  const { stdout } = await exec(program, args, { encoding: "utf8", timeout: 10000 });
  return stdout.trim();
}

async function writeAtomic(path, data) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(data), { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

function readSocket(port, timeout) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const chunks = [];
    let received = 0;
    const timer = setTimeout(() => socket.destroy(new Error("等待原生覆盖率响应超时")), timeout);
    socket.on("data", (chunk) => {
      received += chunk.length;
      if (received > maxBytes) {
        socket.destroy(new Error("原生覆盖率响应超过大小限制"));
        return;
      }
      chunks.push(chunk);
    });
    socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    socket.on("error", reject);
    socket.on("close", (hadError) => {
      clearTimeout(timer);
      if (!hadError && !socket.readableEnded) reject(new Error("覆盖率连接在响应完成前关闭"));
    });
  });
}

async function readWhenReady(port, app, timeout) {
  const deadline = Date.now() + timeout;
  while (true) {
    try {
      const raw = await readSocket(port, Math.max(1, deadline - Date.now()));
      if (raw) return decodeCoverageResponse(raw, app);
    } catch (error) {
      if (!["ECONNREFUSED", "ECONNRESET"].includes(error.code)) throw error;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("原生覆盖率接口未就绪；请启动同批覆盖率测试包");
    await sleep(Math.min(200, remaining));
  }
}

async function requestFromDevice({ platform, device, app, timeout }) {
  if (
    !/^[A-Za-z0-9.:-]+$/.test(device ?? "") ||
    !/^[A-Za-z0-9_]+(?:[.-][A-Za-z0-9_]+)+$/.test(app ?? "")
  ) {
    throw new Error("请提供有效的设备 ID 和应用 ID");
  }
  if (platform === "android") {
    const adb = (...args) => run("adb", ["-s", device, ...args]);
    const port = Number(await adb("forward", "tcp:0", `localabstract:${androidSocketName(app)}`));
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error("ADB 未返回有效的转发端口");
    try {
      return await readWhenReady(port, app, timeout);
    } finally {
      try {
        await adb("forward", "--remove", `tcp:${port}`);
      } catch (error) {
        // 不让转发清理失败掩盖采集错误，也不丢弃已经收到的覆盖率。
        console.warn(`无法移除 ADB 覆盖率转发 tcp:${port}：${error.message}`);
      }
    }
  }
  if (platform === "ios") {
    if (!/^[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}$/.test(device)) {
      throw new Error("iOS 只支持指定 UDID 的模拟器");
    }
    const listing = JSON.parse(await run("xcrun", ["simctl", "list", "devices", "booted", "-j"]));
    const booted = Object.values(listing.devices)
      .flat()
      .filter(({ state }) => state === "Booted");
    if (booted.length !== 1 || booted[0].udid.toLowerCase() !== device.toLowerCase()) {
      throw new Error("iOS 覆盖率使用宿主 loopback；请只启动目标模拟器");
    }
    await run("xcrun", ["simctl", "get_app_container", device, app, "app"]);
    return readWhenReady(iosPort, app, timeout);
  }
  throw new Error("只支持 android 和 ios");
}

function assertCoverage(coverage) {
  if (!coverage || typeof coverage !== "object" || Array.isArray(coverage)) {
    throw new Error("App 未返回有效的 JS 覆盖率；请确认业务代码已插桩并执行");
  }
  const files = Object.values(coverage);
  if (
    files.length === 0 ||
    files.some(
      (file) =>
        !file?.path ||
        !file.s ||
        !file.f ||
        !file.b ||
        !file.statementMap ||
        !file.fnMap ||
        !file.branchMap,
    )
  ) {
    throw new Error("App 未返回完整的 Istanbul 覆盖率；请确认已安装对应的测试包");
  }
}

export async function requestCoverage(
  { platform, app, device, timeout = 12000 },
  request = requestFromDevice,
) {
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647) {
    throw new Error("timeout 必须是 1 至 2147483647 之间的整数（毫秒）");
  }
  const coverage = await request({ platform, device, app, timeout });
  assertCoverage(coverage);
  return coverage;
}

export async function saveCoverage(output, coverage, label = "snapshot") {
  assertCoverage(coverage);
  await mkdir(output, { recursive: true });
  const name = label.replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 40) || "snapshot";
  const path = join(output, `coverage-${Date.now()}-${name}-${randomUUID()}.json`);
  await writeAtomic(path, coverage);
  return path;
}
