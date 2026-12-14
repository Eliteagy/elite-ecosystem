import { cron, http, type Env } from './nucleo'

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return http(env, req, Date.now(), (u, i) => fetch(u, i))
  },
  async scheduled(_c: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(cron(env, (u, i) => fetch(u, i), Date.now()))
  },
}
