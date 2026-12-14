import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { collectRoutes } from './routes/collect.js'

export function createApp() {
  const app = new Hono()

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  )

  app.get('/', (c) => c.text('canyon api'))

  // CI / 直连走 /coverage/*；也兼容 /api/coverage/*
  app.route('/', collectRoutes)
  app.route('/api', collectRoutes)

  return app
}

export default createApp()
