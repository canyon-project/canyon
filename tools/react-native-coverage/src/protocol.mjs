import { createHash } from "node:crypto";

export function androidSocketName(app) {
  const digest = createHash("sha256").update(app).digest("hex").slice(0, 32);
  return `canyon-rn-coverage-${digest}`;
}

export function decodeCoverageResponse(raw, app) {
  const separator = raw.indexOf("\n");
  if (separator < 0) throw new Error("无效的 React Native 覆盖率响应");
  if (raw.slice(0, separator) !== app)
    throw new Error(`覆盖率连接返回了其他应用的数据，期望：${app}`);
  return JSON.parse(raw.slice(separator + 1));
}
