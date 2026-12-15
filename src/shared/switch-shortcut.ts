export const defaultSwitchShortcutKeys = 'Ctrl+Alt+Shift+D'

export const switchShortcutHint = 'Use Ctrl+Alt+Shift with a letter or a top-row number. For F1–F11, hold Ctrl with Alt, Shift, or both.'
export const invalidSwitchShortcut = 'That shortcut is reserved by Windows or unsupported. ' + switchShortcutHint

// Windows can accept registrations that override built-in shortcuts. Keep the allowed
// families clear of Windows-key shortcuts, normal text input, F12 and audit mode.
export function supportsSwitchShortcut(keys: unknown): keys is string {
  return typeof keys === 'string' && keys !== 'Ctrl+Shift+F3'
    && /^(?:Ctrl\+Alt\+Shift\+[A-Z0-9]|Ctrl\+(?:Alt|Shift|Alt\+Shift)\+F(?:[1-9]|1[01]))$/.test(keys)
}
