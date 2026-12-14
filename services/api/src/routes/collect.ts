import { Hono } from 'hono'

import { parseCoverageClientPayload } from '../lib/coverage-client-parse.js'
import { db } from '../lib/db.js'
import {
  CoverageMapInitError,
  parseIstanbulCoveragePayload,
} from '../lib/istanbul-coverage.js'
import { ingestCoverageClient } from '../services/coverage-client.js'
import { initCoverageMap } from '../services/coverage-map-init.js'

export const collectRoutes = new Hono()

/** 写入 istanbul 初始 coverage map（语句结构，不含命中合并） */
collectRoutes.post('/coverage/map/init', async (c) => {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: '无效的 JSON' }, 400)
  }

  try {
    const { meta, files } = parseIstanbulCoveragePayload(body)
    const result = await initCoverageMap(db, meta, files)
    return c.json(result, 201)
  } catch (err) {
    if (err instanceof CoverageMapInitError) {
      return c.json({ error: err.message }, err.status as 400)
    }
    console.error(err)
    return c.json({ error: '服务器错误' }, 500)
  }
})

/** 上报命中：携带 tag，直接 insert hit */
collectRoutes.post('/coverage/client', async (c) => {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: '无效的 JSON' }, 400)
  }

  try {
    const parsed = parseCoverageClientPayload(body)
    const result = await ingestCoverageClient(db, parsed)
    return c.json(result, 201)
  } catch (err) {
    if (err instanceof CoverageMapInitError) {
      return c.json({ error: err.message }, err.status as 400)
    }
    console.error(err)
    return c.json({ error: '服务器错误' }, 500)
  }
})
