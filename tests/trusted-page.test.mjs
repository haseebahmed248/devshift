import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointsToFile } from '../dist/main/trusted-page.js'

const page = String.raw`c:\Users\Jane Doe\devshift\dist\renderer\index.html`
const windowsOnly = { skip: process.platform !== 'win32' }

test('accepts the page whatever case its drive letter has', windowsOnly, () => {
  assert.equal(pointsToFile('file:///C:/Users/Jane%20Doe/devshift/dist/renderer/index.html', page), true)
  assert.equal(pointsToFile('file:///c:/Users/Jane%20Doe/devshift/dist/renderer/index.html', page), true)
})

test('rejects other pages and other schemes', windowsOnly, () => {
  assert.equal(pointsToFile('file:///C:/Users/Jane%20Doe/devshift/dist/renderer/other.html', page), false)
  assert.equal(pointsToFile('https://example.com/devshift/dist/renderer/index.html', page), false)
  assert.equal(pointsToFile(undefined, page), false)
})
