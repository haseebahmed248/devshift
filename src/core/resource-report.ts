import { win32 } from 'node:path'
import type { Category } from '../shared/contracts.js'
import { executableCategory } from './discovery.js'
import { sameIdentity } from './model.js'
import type { Device, JournalStep, ResourceReading } from './model.js'

export const resourceReportTitle = 'Gaming resource report'

function executableName(path: string | null | undefined, category: Category | null, fallback: string) {
  const name = path ? win32.basename(path).toLowerCase() : ''
  if (category === 'Emulator' && /^qemu-system-.+\.exe$/.test(name)) return 'QEMU'
  // SQL Server Agent is also an explicitly supported database service image.
  if (category === 'Database' && name === 'sqlagent.exe') return name
  return category && executableCategory(name) === category ? name : fallback
}

/** Use executable names and categories only. Switch labels can contain project or service instance names. */
export function affectedApps(steps: JournalStep[], device: Device) {
  const processes = new Map(device.scan.processes.map(process => [process.pid, process]))
  return steps.flatMap(step => {
    const capture = step.captured
    switch (capture.kind) {
      case 'app': return ['Closed ' + executableName(capture.identity.path, 'Editor', 'Editor') + ' (Editor)']
      case 'devserver': return ['Stopped ' + executableName(capture.identity.path, 'Runtime', 'Dev server') + ' (Runtime)']
      case 'node': return ['Stopped Node.js (Runtime)']
      case 'pause': return ['Paused ' + executableName(capture.identity.path, 'Runtime', 'Dev server') + ' (Runtime)']
      case 'throttle': {
        const process = processes.get(capture.identity.pid)
        const category = executableCategory(process && sameIdentity(capture.identity, process)
          ? process.name : win32.basename(capture.identity.path))
        return ['Throttled ' + executableName(capture.identity.path, category, 'Development tool') + ' (' + (category ?? 'Development tool') + ')']
      }
      case 'service': {
        const service = device.scan.services.find(entry => entry.fingerprint === capture.fingerprint && entry.name === capture.name)
        return ['Stopped ' + executableName(service?.path, 'Database', 'Database service') + ' (Database)']
      }
      case 'buildservers': return ['Stopped .NET build servers (Build tool)']
      case 'localdb': return ['Stopped SQL Server LocalDB (Database)']
      default: return []
    }
  })
}

function memory(bytes: number | null | undefined) {
  if (bytes == null) return 'Unavailable'
  return bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(1) + ' GB' : Math.round(bytes / 1024 ** 2) + ' MB'
}

const cpu = (value: number | null | undefined) => value == null ? 'Unavailable' : value.toFixed(1) + '%'

export function reportSummary(before: ResourceReading | null, after: ResourceReading | null) {
  const parts: string[] = []
  if (before?.availableMemory != null && after?.availableMemory != null) {
    const difference = after.availableMemory - before.availableMemory
    parts.push(difference > 0 ? 'Freed ' + memory(difference) + ' of RAM.'
      : difference < 0 ? 'Available RAM decreased by ' + memory(-difference) + '.' : 'Available RAM was unchanged.')
  } else parts.push('Available RAM change unavailable.')
  if (before?.cpu != null && after?.cpu != null) parts.push('Total CPU usage went from ' + cpu(before.cpu) + ' to ' + cpu(after.cpu) + '.')
  else parts.push('CPU usage change unavailable.')
  return parts.join(' ')
}

export function resourceReport(before: ResourceReading | null, after: ResourceReading | null, apps: string[]) {
  const specs = before ?? after
  return [
    'DevShift Gaming Mode resource report',
    'Windows version: ' + (specs?.windowsVersion ?? 'Unavailable'),
    'Total RAM: ' + memory(before?.totalMemory ?? after?.totalMemory),
    'CPU model: ' + (specs?.cpuModel ?? 'Unavailable'),
    '',
    'Confirmed workload changes:',
    ...(apps.length ? apps.map(app => '- ' + app) : ['None']),
    '',
    'Available RAM before: ' + memory(before?.availableMemory),
    'Available RAM after: ' + memory(after?.availableMemory),
    'Total CPU usage before: ' + cpu(before?.cpu),
    'Total CPU usage after: ' + cpu(after?.cpu),
    reportSummary(before, after),
    '',
    'System-wide readings include activity from other applications.',
  ].join('\n')
}
