import { describe, expect, it } from 'vitest'

import { parseCoverageClientPayload } from './coverage-client-parse.js'
import {
  CoverageMapInitError,
  parseIstanbulCoveragePayload,
} from './istanbul-coverage.js'

describe('parseIstanbulCoveragePayload', () => {
  it('解析 map/init 载荷', () => {
    const parsed = parseIstanbulCoveragePayload({
      '/src/a.ts': {
        path: '/src/a.ts',
        statementMap: { '0': { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } } },
        buildHash: 'build-1',
        provider: 'github',
        repoID: 'org/repo',
      },
    })

    expect(parsed.buildHash).toBe('build-1')
    expect(parsed.files).toHaveLength(1)
    expect(parsed.meta.provider).toBe('github')
  })

  it('空对象抛错', () => {
    expect(() => parseIstanbulCoveragePayload({})).toThrow(CoverageMapInitError)
  })
})

describe('parseCoverageClientPayload', () => {
  it('解析 client 载荷', () => {
    const parsed = parseCoverageClientPayload({
      tag: { source: 'automation', type: 'e2e', env: 'test', trigger: 'local' },
      coverage: {
        '/src/a.ts': {
          path: '/src/a.ts',
          buildHash: 'build-1',
          s: { '0': 1, '1': 0 },
        },
      },
    })

    expect(parsed.buildHash).toBe('build-1')
    expect(parsed.tag.type).toBe('e2e')
    expect(parsed.files[0]?.s).toEqual({ '0': 1, '1': 0 })
  })

  it('缺少 tag 抛错', () => {
    expect(() =>
      parseCoverageClientPayload({
        coverage: {
          '/src/a.ts': { path: '/src/a.ts', buildHash: 'build-1', s: { '0': 1 } },
        },
      }),
    ).toThrow(CoverageMapInitError)
  })
})
