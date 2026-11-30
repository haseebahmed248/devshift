import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Chromium rewrites file URLs in its own canonical form, such as an uppercase drive letter, so compare the files they
// name rather than the strings. Windows paths are case-insensitive.
export function pointsToFile(url: string | undefined, file: string) {
  try { return resolve(fileURLToPath(url ?? '')).toLowerCase() === resolve(file).toLowerCase() }
  catch { return false }
}
