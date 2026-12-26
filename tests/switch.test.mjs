import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { test } from 'node:test'
import { devServerLabel, workloadRows } from '../dist/core/discovery.js'
import { Engine } from '../dist/core/engine.js'
import { Store } from '../dist/core/store.js'

const MB = 1024 ** 2
const balancedMode = '00000000-0000-0000-0000-000000000000'
const bestMode = 'ded574b5-45a0-4f42-8737-46345c09c238'
const balancedPlan = '381b4222-f694-41f0-9685-ff5bb260df2e'
const secret = 'fixture-token-not-for-journal'
const code = 'C:\\Apps\\Code\\Code.exe'
const devenv = 'C:\\VS\\Common7\\IDE\\devenv.exe'
const node = 'C:\\node\\node.exe'
const npmCli = 'C:\\node\\node_modules\\npm\\bin\\npm-cli.js'

// Creation times increase with `order`, so every child starts after its parent.
const process = (pid, parentPid, name, path, args, megabytes, order, extra = {}) => ({
  name, pid, parentPid, path, args, started: `2026-01-01T10:${String(order).padStart(2, '0')}:00.0000000Z`,
  memoryBytes: megabytes === null ? null : megabytes * MB * 2, privateMemoryBytes: megabytes === null ? null : megabytes * MB,
  cpuTicks: 1_000, ...extra,
})

/** A developer PC: VS Code with `npm run dev` in its terminal, Visual Studio with a solution, build servers, and LocalDB. */
const developerPc = () => [
  process(10, 1, 'explorer.exe', null, null, null, 0),
  process(100, 10, 'Code.exe', code, [code], 500, 1),
  process(101, 100, 'Code.exe', code, [code, '--type=renderer'], 300, 2),
  process(102, 100, 'pwsh.exe', null, null, null, 3),
  process(103, 102, 'node.exe', node, [node, npmCli, 'run', 'dev', '--', '--token=' + secret], 50, 4, { cwd: 'C:\\work\\shop' }),
  process(104, 103, 'cmd.exe', null, null, null, 5),
  process(105, 104, 'node.exe', node, [node, 'C:\\work\\shop\\node_modules\\vite\\bin\\vite.js'], 200, 6, { cwd: 'C:\\work\\shop' }),
  process(200, 10, 'devenv.exe', devenv, [devenv, 'C:\\work\\Api.sln'], 900, 7),
  process(201, 200, 'ServiceHub.RoslynCodeAnalysisService.exe', null, null, 400, 8),
  process(300, 10, 'VBCSCompiler.exe', 'C:\\VS\\Roslyn\\VBCSCompiler.exe', ['VBCSCompiler.exe', '-pipename:abc'], 150, 9),
  process(301, 10, 'MSBuild.exe', 'C:\\VS\\MSBuild\\MSBuild.exe', ['MSBuild.exe', '/nodemode:1', '/nodeReuse:true'], 100, 10),
  process(400, 10, 'sqlservr.exe', 'C:\\Program Files\\Microsoft SQL Server\\170\\LocalDB\\Binn\\sqlservr.exe', ['sqlservr.exe', '-c'], 250, 11),
]

const emulator = 'C:\\Android\\emulator\\emulator.exe'
const qemu = 'C:\\Android\\emulator\\qemu\\qemu-system-x86_64.exe'
const python = 'C:\\Python32\\python.exe'

/** Apps Gaming Mode can't close: the Android Emulator, a dev server whose folder can't be read, and an elevated database. */
const keptRunning = () => [
  process(500, 10, 'emulator.exe', emulator, [emulator, '-avd', 'Pixel'], 40, 13, { owned: true }),
  process(501, 500, 'qemu-system-x86_64.exe', qemu, [qemu], 2000, 14, { owned: true }),
  process(600, 10, 'python.exe', python, [python, 'C:\\work\\api\\manage.py', 'runserver'], 300, 15, { owned: true }),
  process(700, 10, 'postgres.exe', 'C:\\pg\\bin\\postgres.exe', ['postgres.exe', '-D', 'C:\\pg\\data'], 400, 16, { owned: false }),
]

/** A process started after the switch, with a creation time in the same format Windows reports. */
const startedNow = (pid, parentPid, name, path) =>
  ({ ...process(pid, parentPid, name, path, [path], 10, 0, { owned: true }), started: new Date(Date.now() + 60_000).toISOString().replace('Z', '0000Z') })

function setup(context, { selfPid, leaveOpen = [], extra = [] } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'devshift-switch-'))
  const path = join(folder, 'test.sqlite')
  const store = new Store(path)
  context.after(() => { store.close(); rmSync(folder, { recursive: true, force: true }) })
  const world = { processes: [...developerPc(), ...extra], modes: { ac: balancedMode, dc: balancedMode }, nextPid: 1000, calls: [] }
  const tree = root => {
    const members = [root]
    for (let index = 0; index < members.length; index++)
      for (const child of world.processes) if (child.parentPid === members[index]) members.push(child.pid)
    return members
  }
  const remove = pids => { world.processes = world.processes.filter(entry => !pids.includes(entry.pid)) }
  const spawned = (name, executable, args, extraFields) =>
    world.processes.push(process(world.nextPid++, 10, name, executable, [executable, ...args], 100, 30, extraFields))
  const unexpected = name => () => { throw new Error('Unexpected host call: ' + name) }

  const host = {
    async read() {
      const scan = {
        processes: world.processes.map(entry => ({ ...entry })), services: [], installed: [], build: 26300,
        power: { active: balancedPlan, plans: [{ id: balancedPlan, name: 'Balanced' }] },
        powerMode: { ...world.modes, pluggedIn: true, energySaver: false },
      }
      return { scan, nodes: [], workloads: workloadRows(scan, [], {}, () => null), scannedAt: new Date().toISOString(), selfPid }
    },
    async closeApp(identity) {
      world.calls.push('close:' + identity.pid)
      if (leaveOpen.includes(identity.pid)) return { changed: false, skipped: true, message: 'It is still open. It may be asking you to save your work.' }
      remove(tree(identity.pid))
      return { changed: true }
    },
    async openApp(launch) {
      world.calls.push('open:' + [launch.executable, ...launch.args].join(' '))
      spawned(win32.basename(launch.executable), launch.executable, launch.args)
      return { changed: true }
    },
    async stopDevServer(identity) {
      world.calls.push('ctrl-c:' + identity.pid)
      remove(tree(identity.pid))
      return { changed: true }
    },
    async startDevServer(launch) {
      world.calls.push('terminal:' + launch.cwd + ' ' + launch.args.join(' '))
      spawned('node.exe', launch.executable, launch.args, { cwd: launch.cwd })
      return { changed: true }
    },
    async stopBuildServers(identities) {
      world.calls.push('build-servers:' + identities.map(identity => identity.pid).join(','))
      remove(identities.map(identity => identity.pid))
      return { changed: true }
    },
    async stopLocalDb(identities) {
      world.calls.push('localdb:' + identities.map(identity => identity.pid).join(','))
      remove(identities.map(identity => identity.pid))
      return { changed: true }
    },
    async throttleApp(identities) {
      world.calls.push('throttle:' + identities.map(identity => identity.pid).join(','))
      return { changed: true, throttled: identities.map(identity => ({ ...identity, priority: 0x20, controlMask: 0, stateMask: 0 })) }
    },
    async unthrottleApp(throttled, born) {
      world.calls.push('unthrottle:' + throttled.map(entry => entry.pid).join(',') + (born.length ? ' lift:' + born.map(entry => entry.pid).join(',') : ''))
      return { changed: true }
    },
    async pauseApp(identities) {
      world.calls.push('pause:' + identities.map(identity => identity.pid).join(','))
      return { changed: true, paused: identities }
    },
    async resumeApp(identities) {
      world.calls.push('resume:' + identities.map(identity => identity.pid).join(','))
      return { changed: true }
    },
    async changePowerMode(expected, next) {
      assert.deepEqual(expected, world.modes)
      world.calls.push('power-mode:' + next.ac + '/' + next.dc)
      world.modes = { ...next }
      return { changed: true }
    },
    async seal(value) { return 'sealed:' + Buffer.from(value).toString('base64') },
    async unseal(value) {
      assert.ok(value.startsWith('sealed:'))
      return Buffer.from(value.slice(7), 'base64').toString()
    },
    changeService: unexpected('changeService'), changePower: unexpected('changePower'),
    stopNode: unexpected('stopNode'), startNode: unexpected('startNode'),
  }
  return { store, path, world, host, engine: new Engine(store, host) }
}

test('closes editors, stops dev servers, build servers, and LocalDB, then restores everything in reverse', async context => {
  const { store, path, world, engine } = setup(context)
  const review = await engine.review('gaming')
  assert.deepEqual(review.items.map(item => item.label),
    ['npm run dev · shop', 'Visual Studio Code', 'Visual Studio · Api', 'Build servers', 'SQL Server LocalDB', 'Power mode'])
  assert.deepEqual(review.items.map(item => item.memoryBytes), [250 * MB, 800 * MB, 1300 * MB, 250 * MB, 250 * MB, null])
  assert.ok(review.items.every(item => item.selected))
  assert.ok(!JSON.stringify(review).includes(secret))
  assert.deepEqual(world.calls, [])

  const result = await engine.execute(review.token)
  assert.equal(result.phase, 'GAMING')
  assert.equal(result.summary, 'Gaming Mode is active. Windows state was verified.')
  assert.deepEqual(world.calls,
    ['ctrl-c:103', 'close:100', 'close:200', 'build-servers:300,301', 'localdb:400', 'power-mode:' + bestMode + '/' + bestMode])
  const journal = JSON.stringify(store.active())
  for (const plaintext of [secret, 'npm-cli.js', 'Api.sln']) assert.ok(!journal.includes(plaintext), plaintext + ' reached the journal')
  assert.ok(!readFileSync(path + '-wal').includes(secret))

  const restore = await engine.review('development')
  assert.deepEqual(restore.items.map(item => item.label),
    ['Power mode', 'SQL Server LocalDB', 'Build servers', 'Visual Studio · Api', 'Visual Studio Code', 'npm run dev · shop'])
  assert.equal((await engine.execute(restore.token)).phase, 'DEVELOPMENT')
  assert.deepEqual(world.calls.slice(6), [
    'power-mode:' + balancedMode + '/' + balancedMode,
    'open:' + devenv + ' C:\\work\\Api.sln',
    'open:' + code,
    'terminal:C:\\work\\shop ' + npmCli + ' run dev -- --token=' + secret,
  ])
  assert.equal(store.active(), null)
})

const reportEntry = store => store.recent().find(entry => entry.title === 'Gaming resource report')
const reading = (available, cpu) => ({
  availableMemory: available * MB, totalMemory: 16 * 1024 * MB, cpu,
  windowsVersion: '10.0.26300', cpuModel: 'Test CPU',
})

test('measures a confirmed Gaming switch independently and persists a private resource report', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const privateEditor = 'C:\\Apps\\private-project.exe'
  const privateVm = 'C:\\Apps\\qemu-system-private-project.exe'
  const { store, host, world, engine } = setup(context, { leaveOpen: [100], extra: [...keptRunning(),
    process(800, 10, 'idea64.exe', privateEditor, [privateEditor], 100, 17),
    process(900, 10, 'qemu-system-private-project.exe', privateVm, [privateVm], 200, 18, { owned: true }),
  ] })
  let reads = 0
  host.measureResources = async () => {
    if (++reads === 1) {
      assert.deepEqual(world.calls, [])
      return reading(3000, 18)
    }
    assert.ok(world.calls.includes('pause:600'))
    return reading(6500, 4)
  }
  const review = await engine.review('gaming')
  assert.equal(reads, 0)
  assert.equal(reportEntry(store), undefined)
  await engine.execute(review.token, ['app:200'])
  assert.equal(engine.state().busy, false)
  assert.equal(reportEntry(store).status, 'pending')
  context.mock.timers.tick(9999)
  assert.equal(reads, 1)
  context.mock.timers.tick(1)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 2)
  const entry = reportEntry(store)
  assert.equal(entry.status, 'succeeded')
  assert.match(entry.message, /Freed 3\.4 GB.*18\.0% to 4\.0%/)
  for (const value of ['Windows version: 10.0.26300', 'Total RAM: 16.0 GB', 'CPU model: Test CPU',
    'Stopped node.exe (Runtime)', 'Paused python.exe (Runtime)', 'Throttled emulator.exe (Emulator)',
    'Closed Editor (Editor)', 'Throttled QEMU (Emulator)',
    'Available RAM before: 2.9 GB', 'Available RAM after: 6.3 GB']) assert.ok(entry.report.includes(value), value)
  for (const value of ['C:\\', 'shop', 'Api', 'npm run', 'manage.py', secret, 'Closed code.exe', 'Closed devenv.exe', 'private-project'])
    assert.ok(!entry.report.includes(value), value)
  await engine.execute((await engine.review('development')).token)
  assert.equal(store.active(), null)
  assert.equal(reportEntry(store).report, entry.report)
})

test('cancels an in-flight after reading when restoring and never resurrects the old cycle', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const { store, host, engine } = setup(context)
  let resolveAfter
  let reads = 0
  host.measureResources = async () => ++reads === 1 ? reading(5000, 10) : new Promise(resolve => { resolveAfter = resolve })
  await engine.execute((await engine.review('gaming')).token)
  context.mock.timers.tick(10_000)
  assert.equal(reads, 2)
  const save = store.save.bind(store)
  let rejected = false
  context.mock.method(store, 'save', (cycle, active) => {
    if (!rejected && cycle.history.some(entry => entry.title === 'Gaming resource report' && entry.status === 'skipped')) {
      rejected = true
      throw new Error('Temporary journal write failure')
    }
    return save(cycle, active)
  })
  await engine.execute((await engine.review('development')).token)
  assert.equal(rejected, true)
  const cancelled = reportEntry(store)
  assert.equal(cancelled.status, 'skipped')
  assert.match(cancelled.message, /cancelled/)
  resolveAfter(reading(10000, 2))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(store.active(), null)
  assert.deepEqual(reportEntry(store), cancelled)
})

test('retries a temporarily unavailable report save without measuring again', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const { store, host, engine } = setup(context)
  let reads = 0
  host.measureResources = async () => ++reads === 1 ? reading(5000, 10) : reading(6000, 5)
  await engine.execute((await engine.review('gaming')).token)
  context.mock.method(store, 'save', () => {
    throw new Error('Temporary journal write failure')
  }, { times: 1 })
  context.mock.timers.tick(10_000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reportEntry(store).status, 'pending')
  context.mock.timers.tick(1000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 2)
  assert.equal(reportEntry(store).status, 'succeeded')
  assert.match(reportEntry(store).message, /Freed 1000 MB.*10\.0% to 5\.0%/)
  assert.equal((await engine.execute((await engine.review('development')).token)).phase, 'DEVELOPMENT')
  assert.equal(store.active(), null)
})

test('does not compare readings after the timer was delayed by sleep', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  let now = Date.now()
  context.mock.method(Date, 'now', () => now)
  const { store, host, engine } = setup(context)
  let reads = 0
  host.measureResources = async () => { reads++; return reading(5000, 10) }
  await engine.execute((await engine.review('gaming')).token)
  now += 60_000
  context.mock.timers.tick(10_000)
  assert.equal(reads, 1)
  assert.equal(reportEntry(store).status, 'skipped')
  assert.match(reportEntry(store).report, /Available RAM after: Unavailable/)
})

test('recovers a pending resource report after an interrupted app exit', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const { store, host, engine } = setup(context)
  host.measureResources = async () => reading(5000, 20)
  await engine.execute((await engine.review('gaming')).token)
  assert.equal(reportEntry(store).status, 'pending')
  const restarted = new Engine(store, host)
  assert.equal(restarted.state().phase, 'GAMING')
  assert.equal(reportEntry(store).status, 'skipped')
  assert.match(reportEntry(store).report, /Available RAM after: Unavailable/)
  await restarted.execute((await restarted.review('development')).token)
  assert.equal(store.active(), null)
})

test('keeps measurement failures separate from switch results and reports increases honestly', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const { store, host, engine } = setup(context)
  let reads = 0
  host.measureResources = async () => {
    if (++reads === 1) return reading(5000, null)
    return reading(4500, 30)
  }
  assert.equal((await engine.execute((await engine.review('gaming')).token)).phase, 'GAMING')
  context.mock.timers.tick(10_000)
  await new Promise(resolve => setImmediate(resolve))
  assert.match(reportEntry(store).message, /Available RAM decreased by 500 MB.*CPU usage change unavailable/)
  await engine.execute((await engine.review('development')).token)
  host.measureResources = async () => { throw new Error('Unavailable') }
  assert.equal((await engine.execute((await engine.review('gaming')).token)).phase, 'GAMING')
  context.mock.timers.tick(10_000)
  await new Promise(resolve => setImmediate(resolve))
  const latest = store.active().history.find(entry => entry.title === 'Gaming resource report')
  assert.equal(latest.status, 'skipped')
  assert.match(latest.report, /Available RAM before: Unavailable/)
})

test('skips unticked actions, remembers them, and never reopens an editor that stayed open', async context => {
  const { store, world, engine } = setup(context, { leaveOpen: [100] })
  const review = await engine.review('gaming')
  await assert.rejects(engine.execute(review.token, ['app:999']), /preview changed/)

  const second = await engine.review('gaming')
  const result = await engine.execute(second.token, ['app:200'])
  assert.ok(!world.calls.includes('close:200'))
  assert.deepEqual(store.skips, ['app:devenv.exe'])
  assert.equal(result.phase, 'PARTIAL_SUCCESS')
  const steps = store.active().steps
  assert.ok(!steps.some(step => step.id === 'app:200'))
  const vscode = steps.find(step => step.id === 'app:100')
  assert.equal(vscode.gaming.status, 'skipped')
  assert.equal(vscode.gaming.effect, 'possible')

  const restore = await engine.review('development')
  assert.ok(restore.items.some(item => item.id === 'app:100'))
  assert.equal((await engine.execute(restore.token)).phase, 'DEVELOPMENT')
  assert.ok(!world.calls.some(call => call.startsWith('open:' + code)))

  const next = await engine.review('gaming')
  assert.equal(next.items.find(item => item.label === 'Visual Studio · Api').selected, false)
  assert.equal(next.items.find(item => item.label === 'Visual Studio Code').selected, true)
})

test('keeps open the editor that DevShift itself runs from', async context => {
  const devshift = process(106, 102, 'electron.exe', 'C:\\work\\devshift\\electron.exe', null, 120, 12)
  const { engine } = setup(context, { selfPid: 106, extra: [devshift] })
  const review = await engine.review('gaming')
  assert.ok(!review.items.some(item => item.label === 'Visual Studio Code'))
  assert.ok(review.notices.includes('Visual Studio Code stays open because DevShift is running from it.'))
  assert.ok(review.items.some(item => item.label === 'Visual Studio · Api'))
})

test('names dev servers without exposing their arguments', () => {
  const runtime = (args, cwd) => process(1, 0, 'node.exe', node, args, null, 1, { cwd })
  assert.equal(devServerLabel(runtime([node, npmCli, 'run', 'dev', '--token=' + secret], 'C:\\work\\shop')), 'npm run dev · shop')
  assert.equal(devServerLabel(runtime([node, npmCli, 'start'], 'C:\\work\\api')), 'npm start · api')
  assert.equal(devServerLabel(runtime([node, npmCli, 'run', 'dev --token=' + secret], null)), 'npm run')
  assert.equal(devServerLabel(runtime([node, 'C:\\work\\api\\node_modules\\nodemon\\bin\\nodemon.js', secret], 'C:\\work\\api')), 'node nodemon.js · api')
  const watch = { ...process(2, 0, 'dotnet.exe', 'C:\\dotnet\\dotnet.exe', ['dotnet.exe', 'watch', 'run'], null, 1), cwd: 'C:\\work\\Api' }
  assert.equal(devServerLabel(watch), 'dotnet watch · Api')
})

test('throttles and pauses the apps it cannot close, then restores them in reverse', async context => {
  const { store, world, engine } = setup(context, { extra: keptRunning() })
  const review = await engine.review('gaming')
  assert.deepEqual(review.items.map(item => item.label).slice(4), ['SQL Server LocalDB', 'python manage.py', 'Android Emulator', 'Power mode'])
  const paused = review.items.find(item => item.label === 'python manage.py')
  const throttled = review.items.find(item => item.label === 'Android Emulator')
  assert.deepEqual([paused.selected, paused.memoryBytes], [false, 300 * MB])
  assert.deepEqual([throttled.selected, throttled.memoryBytes], [true, null])
  assert.ok(review.notices.includes('Left running: PostgreSQL.'))
  assert.ok(review.notices.some(notice => notice.startsWith('Paused apps can’t respond')))

  await engine.execute(review.token)
  assert.deepEqual(world.calls.slice(5, 7), ['pause:600', 'throttle:500,501'])
  assert.ok(!world.calls.some(call => call.includes('700')))
  assert.equal(engine.state().pausedApps, 1)

  // Anything the emulator starts while throttled inherits its idle priority.
  world.processes.push(startedNow(502, 501, 'adb.exe', 'C:\\Android\\platform-tools\\adb.exe'))
  const restore = await engine.review('development')
  assert.deepEqual(restore.items.map(item => item.label).slice(0, 4), ['Power mode', 'Android Emulator', 'python manage.py', 'SQL Server LocalDB'])
  await engine.execute(restore.token)
  assert.deepEqual(world.calls.slice(9, 11), ['unthrottle:500,501 lift:502', 'resume:600'])

  assert.deepEqual(store.picks.map(key => key.split(':')[0]), ['pause'])
  assert.equal((await engine.review('gaming')).items.find(item => item.label === 'python manage.py').selected, true)
})

test('never throttles or pauses DevShift or the processes that started it', async context => {
  const devshift = process(800, 600, 'electron.exe', 'C:\\work\\devshift\\electron.exe', null, 120, 17, { owned: true })
  const { engine } = setup(context, { selfPid: 800, extra: [...keptRunning(), devshift] })
  const review = await engine.review('gaming')
  assert.ok(!review.items.some(item => item.label === 'python manage.py'))
  assert.ok(review.items.some(item => item.label === 'Android Emulator'))
})

test('resumes paused apps from the tray without undoing the rest of Gaming Mode', async context => {
  const { world, engine } = setup(context, { extra: keptRunning() })
  await engine.execute((await engine.review('gaming')).token)
  await engine.resumePaused()
  assert.equal(world.calls.at(-1), 'resume:600')
  assert.deepEqual([engine.state().mode, engine.state().pausedApps], ['gaming', 0])
  await assert.rejects(engine.resumePaused(), /No apps are paused/)

  const restore = await engine.review('development')
  assert.ok(!restore.items.some(item => item.label === 'python manage.py'))
  await engine.execute(restore.token)
  assert.equal(world.calls.filter(call => call.startsWith('resume:')).length, 1)
})

test('resumes apps paused by an interrupted switch as soon as DevShift starts again', async context => {
  const { store, world, host, engine } = setup(context, { extra: keptRunning() })
  await engine.execute((await engine.review('gaming')).token)
  const journal = store.active()
  const step = journal.steps.find(entry => entry.captured.kind === 'pause')
  journal.phase = 'SWITCHING_TO_GAMING'
  step.gaming = { ...step.gaming, status: 'running', message: '' }
  delete step.captured.paused
  store.save(journal, true)

  const afterCrash = new Engine(store, host)
  assert.equal(afterCrash.state().pausedApps, 1)
  await afterCrash.resumeInterrupted()
  assert.equal(world.calls.at(-1), 'resume:600')
  assert.deepEqual([afterCrash.state().phase, afterCrash.state().pausedApps], ['RECOVERY_REQUIRED', 0])
  assert.equal(store.active().steps.find(entry => entry.id === step.id).gaming.message, 'DevShift was interrupted, so it resumed this app.')
  assert.ok(!(await afterCrash.review('development')).items.some(item => item.id === step.id))

  // Continuing the switch pauses it again, so restoring has to resume it again.
  await afterCrash.execute((await afterCrash.review('resume')).token)
  assert.equal(world.calls.at(-1), 'pause:600')
  await afterCrash.execute((await afterCrash.review('development')).token)
  assert.equal(world.calls.filter(call => call === 'resume:600').length, 2)
})
