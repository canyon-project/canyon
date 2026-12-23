export type CoveragePlatform = "android" | "ios";

export interface CoveragePosition {
  line: number;
  column: number;
}

export interface CoverageRange {
  start: CoveragePosition;
  end: CoveragePosition;
}

export interface FileCoverage {
  path: string;
  statementMap: Record<string, CoverageRange>;
  fnMap: Record<string, { name: string; decl: CoverageRange; loc: CoverageRange; line?: number }>;
  branchMap: Record<
    string,
    { type: string; locations: CoverageRange[]; loc?: CoverageRange; line?: number }
  >;
  s: Record<string, number>;
  f: Record<string, number>;
  b: Record<string, number[]>;
  bT?: Record<string, number[]>;
  inputSourceMap?: unknown;
}

export type IstanbulCoverage = Record<string, FileCoverage>;

export interface RequestCoverageOptions {
  platform: CoveragePlatform;
  app: string;
  device: string;
  /** 等待 App 返回覆盖率的毫秒数，默认 12000。 */
  timeout?: number;
}

/** 从仍在运行的 App 读取当前累计覆盖率，不写文件。 */
export function requestCoverage(options: RequestCoverageOptions): Promise<IstanbulCoverage>;

/** 在宿主机写入独立快照，返回文件路径；不会改写之前的 JSON。 */
export function saveCoverage(
  output: string,
  coverage: IstanbulCoverage,
  label?: string,
): Promise<string>;
