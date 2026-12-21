import { useCallback, useEffect, useState } from 'react'
import type { Settings as SettingsModel } from '@shared/types'
import { ShortcutRecorder } from './ShortcutRecorder'

type Feedback = { kind: 'saved' | 'error'; message: string } | null

export function Settings() {
  const [settings, setSettings] = useState<SettingsModel | null>(null)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [online, setOnline] = useState(true)
  const supportsLaunchAtLogin = window.qutie.platform !== 'linux'

  useEffect(() => {
    void window.qutie.getSettings().then(setSettings)
  }, [])

  useEffect(() => {
    void window.qutie.getNetworkStatus().then(setOnline)
    return window.qutie.onNetworkStatus(setOnline)
  }, [])

  const save = useCallback(async (next: SettingsModel) => {
    setSaving(true)
    const result = await window.qutie.saveSettings(next)
    setSettings(result.settings)
    setFeedback(
      result.ok ? { kind: 'saved', message: 'Saved' } : { kind: 'error', message: result.error ?? 'Could not save.' }
    )
    setSaving(false)
  }, [])

  if (!settings) return null

  return (
    <div className="settings">
      <header className="settings-header">
        <h1>Qutie</h1>
        <p>Select text in any app, press your shortcut, and read the translation right there.</p>
      </header>

      <section className="field">
        <h2>Shortcut</h2>
        <ShortcutRecorder
          value={settings.shortcut}
          disabled={saving}
          onChange={(shortcut) => void save({ ...settings, shortcut })}
        />
      </section>

      <section className="field">
        <h2>Mode</h2>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.mode === 'offline' || !online}
            disabled={saving || !online}
            onChange={(event) => void save({ ...settings, mode: event.target.checked ? 'offline' : 'auto' })}
          />
          <span className="toggle-track" aria-hidden="true" />
          <span className="toggle-label">Offline mode (dictionary only)</span>
        </label>
        <p className="field-note status-line">
          <span className={`dot ${online ? 'on' : 'off'}`} aria-hidden="true" />
          {!online
            ? 'No internet connection. Offline mode is active automatically.'
            : settings.mode === 'offline'
              ? 'Online connection available, but offline mode is forced.'
              : 'Connected. Qutie uses the online translator and falls back to the dictionary if it fails.'}
        </p>
      </section>

      <section className="field">
        <h2>Direction</h2>
        <select
          className="select"
          value={settings.direction}
          disabled={saving}
          onChange={(event) => void save({ ...settings, direction: event.target.value as SettingsModel['direction'] })}
        >
          <option value="auto">Automatic (detect the language)</option>
          <option value="en-id">English to Indonesian</option>
          <option value="id-en">Indonesian to English</option>
        </select>
        <p className="field-note">
          Automatic detects which language you selected and translates to the other. You can also swap the direction
          from the popup.
        </p>
      </section>

      <section className="field">
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.launchAtLogin}
            disabled={saving || !supportsLaunchAtLogin}
            onChange={(event) => void save({ ...settings, launchAtLogin: event.target.checked })}
          />
          <span className="toggle-track" aria-hidden="true" />
          <span className="toggle-label">Start Qutie when I log in</span>
        </label>
        {!supportsLaunchAtLogin && (
          <p className="field-note">On Linux, add Qutie to your desktop environment's startup applications.</p>
        )}
      </section>

      <footer className="settings-footer" aria-live="polite">
        {feedback && <span className={`feedback ${feedback.kind}`}>{feedback.message}</span>}
      </footer>
    </div>
  )
}
