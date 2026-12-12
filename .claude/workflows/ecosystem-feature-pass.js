export const meta = {
  name: 'ecosystem-feature-pass',
  description: 'Per feature of the Elite Ecosystem: build (worktree) -> check -> fix once.',
  whenToUse: 'args = [{id, goal, refs?, hard?, tier?}]. tier: haiku (simple) | sonnet (mid) | opus (hard); hard=true -> opus. Checks always run on haiku.',
  phases: [{ title: 'Build' }, { title: 'Check' }, { title: 'Fix' }],
}
// Adapted from Flare-Animate/Flare (.claude/workflows/flare-feature-pass.js, BSD-3-Clause).
const RES = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, branch: { type: 'string' }, notes: { type: 'string' } },
  required: ['ok', 'notes'],
}
const rules = `FIRST read AGENTS.md and follow it. Keep the token budget tight: grep before read, batch tool calls, no long logs, final report <= 6 lines. The app is app/ (Electron + React + TypeScript strict + SQLite). Behaviour lives in app/src/main (pure helpers in app/src/shared); the renderer only shows and calls window.api. New feature = main module + ipcMain.handle in index.ts + preload bridge + type in shared/tipos.ts + screen + test in app/tests. Validate everything from the renderer in main. New files under 500 lines. User-facing text in PT-PT. Every behaviour gets a test that can fail, failure paths included; never weaken a test. Docs in docs/ change in the same commit. Small conventional commits. Commit on your worktree branch. Do NOT push or merge. Never print secrets. Never mark done without a runnable check.`
const items = Array.isArray(args) ? args : []
if (!items.length) return 'no args'
const out = await pipeline(
  items,
  (f) => agent(`${rules}\nFeature: ${f.goal}\nReference repos (port ideas, respect licences): ${(f.refs || []).join(', ') || 'none'}\nReturn ok, branch name, notes.`,
    { label: `build:${f.id}`, phase: 'Build', schema: RES, isolation: 'worktree', model: f.tier || (f.hard ? 'opus' : 'sonnet') }),
  (b, f) => !b ? null : agent(`${rules}\nIn branch ${b.branch}: verify feature "${f.goal}". Run: cd app && npm ci --ignore-scripts=false (only if node_modules is missing) && npm run check. Report failures precisely (file, line, message). ok=true only if all pass and the feature's own tests exercise it.`,
    { label: `check:${f.id}`, phase: 'Check', schema: RES, model: 'haiku' }).then((t) => ({ b, t })),
  (r, f) => !r ? null : r.t && r.t.ok ? r : agent(`${rules}\nFix the failures in branch ${r.b.branch} for "${f.goal}":\n${r.t ? r.t.notes : 'the checker died'}. Fix the behaviour the test pins, not the test; smallest change first. Then run cd app && npm run check.`,
    { label: `fix:${f.id}`, phase: 'Fix', schema: RES, isolation: 'worktree', model: f.tier || (f.hard ? 'opus' : 'sonnet') }).then((x) => ({ b: x || r.b, t: x })),
)
return out.map((r, i) => ({ id: items[i].id, branch: r && r.b && r.b.branch, ok: !!(r && r.t && r.t.ok), notes: r && r.t && r.t.notes }))
