import 'dotenv/config'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import app from '../app.js'
import { migrateTestDb, truncateCoverageTables } from '../db/test-db.js'
import { coverageMapRowId } from '../lib/coverage-map-id.js'
import { db } from '../lib/db.js'
import { mergeStatementHits } from '../lib/merge-hits.js'
import { normalizeTag, tagKey } from '../lib/tag.js'

const BUILD_HASH = 'integration-build-hash'
const FILE_A = '/src/math.ts'
const FILE_B = '/src/util.ts'
const TAG = { source: 'automation', type: 'e2e', env: 'test', trigger: 'vitest' }

function statementMap(count: number) {
  const map: Record<
    string,
    { start: { line: number; column: number }; end: { line: number; column: number } }
  > = {}
  for (let i = 0; i < count; i += 1) {
    map[String(i)] = {
      start: { line: i + 1, column: 0 },
      end: { line: i + 1, column: 8 },
    }
  }
  return map
}

function initPayload() {
  return {
    [FILE_A]: {
      path: FILE_A,
      statementMap: statementMap(2),
      buildHash: BUILD_HASH,
      provider: 'github',
      repoID: 'canyon/demo',
      sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      instrumentCwd: '/repo',
      inputSourceMap: {
        version: 3,
        sources: ['math.ts'],
        mappings: 'AAAA',
      },
    },
    [FILE_B]: {
      path: FILE_B,
      statementMap: statementMap(1),
      buildHash: BUILD_HASH,
      provider: 'github',
      repoID: 'canyon/demo',
      sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      instrumentCwd: '/repo',
    },
  }
}

function clientCoverage(hits: Record<string, Record<string, number>>) {
  return Object.fromEntries(
    Object.entries(hits).map(([path, s]) => [
      path,
      { path, buildHash: BUILD_HASH, s },
    ]),
  )
}

describe('coverage map/init + client (postgres)', () => {
  beforeAll(async () => {
    await migrateTestDb(db)
  })

  beforeEach(async () => {
    await truncateCoverageTables(db)
  })

  afterAll(async () => {
    await db.destroy()
  })

  it('先 init 再多次 client 上报，hit 追加写入并可按语句合并', async () => {
    const initRes = await app.request('/coverage/map/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(initPayload()),
    })
    expect(initRes.status).toBe(201)
    expect(await initRes.json()).toEqual({
      buildHash: BUILD_HASH,
      fileCount: 2,
    })

    const coverageRow = await db
      .selectFrom('canyon_next6_coverage')
      .selectAll()
      .where('id', '=', BUILD_HASH)
      .executeTakeFirst()
    expect(coverageRow).toMatchObject({
      provider: 'github',
      repo_id: 'canyon/demo',
      instrument_cwd: '/repo',
    })

    const maps = await db
      .selectFrom('canyon_next6_coverage_map')
      .selectAll()
      .where('build_hash', '=', BUILD_HASH)
      .execute()
    expect(maps).toHaveLength(2)
    expect(maps.find((m) => m.raw_file_path === FILE_A)?.id).toBe(
      coverageMapRowId(BUILD_HASH, FILE_A),
    )
    expect(
      maps.find((m) => m.raw_file_path === FILE_A)?.input_source_map_hash,
    ).toEqual(expect.any(String))

    const first = await app.request('/coverage/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag: TAG,
        coverage: clientCoverage({
          [FILE_A]: { '0': 1, '1': 0 },
          [FILE_B]: { '0': 0 },
        }),
      }),
    })
    expect(first.status).toBe(201)
    const firstBody = await first.json()
    expect(firstBody).toMatchObject({
      buildHash: BUILD_HASH,
      tagKey: tagKey(normalizeTag(TAG)),
      hitCount: 2,
    })

    const second = await app.request('/coverage/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag: TAG,
        coverage: clientCoverage({
          [FILE_A]: { '0': 2, '1': 3 },
          [FILE_B]: { '0': 1 },
        }),
      }),
    })
    expect(second.status).toBe(201)

    const hits = await db
      .selectFrom('canyon_next6_coverage_hit')
      .selectAll()
      .where('build_hash', '=', BUILD_HASH)
      .where('tag_key', '=', firstBody.tagKey)
      .execute()
    // client 只 insert，不原地合并：2 次上报 × 2 文件
    expect(hits).toHaveLength(4)

    const fileAHits = hits
      .filter((h) => h.raw_file_path === FILE_A)
      .map((h) => h.s)
    const fileBHits = hits
      .filter((h) => h.raw_file_path === FILE_B)
      .map((h) => h.s)

    expect(mergeStatementHits(...fileAHits)).toEqual({ '0': 3, '1': 3 })
    expect(mergeStatementHits(...fileBHits)).toEqual({ '0': 1 })
  })

  it('未 init 时 client 返回 400', async () => {
    const res = await app.request('/api/coverage/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag: TAG,
        coverage: clientCoverage({
          [FILE_A]: { '0': 1 },
        }),
      }),
    })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('map/init')
  })

  it('重复 init 同一 build 不增加 map 行数', async () => {
    const payload = initPayload()
    const raw = JSON.stringify(payload)

    const first = await app.request('/coverage/map/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
    })
    const second = await app.request('/coverage/map/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
    })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)

    const mapCount = await db
      .selectFrom('canyon_next6_coverage_map')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('build_hash', '=', BUILD_HASH)
      .executeTakeFirst()
    expect(Number(mapCount!.count)).toBe(2)
  })
})
