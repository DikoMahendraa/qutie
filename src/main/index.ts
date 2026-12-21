import { app, clipboard, ipcMain, screen } from 'electron'
import { IPC } from '@shared/constants'
import type { PopupState, SaveSettingsResult, Settings, SpeakResult, SpeakTarget, TranslationDirection } from '@shared/types'
import { hasStoredSettings, loadSettings, persistSettings } from './settings-store'
import { pronunciationOf, translateOffline } from './dictionary'
import { isOnline, watchNetwork } from './network'
import { SelectionError, captureSelectedText } from './selection'
import { applyShortcut, releaseShortcuts } from './shortcuts'
import { SpeechError, speak, stopSpeaking } from './speech'
import { TranslationError, translate } from './translator'
import { createTray } from './tray'
import {
  broadcastNetworkStatus,
  createPopupWindow,
  hidePopup,
  isPopupVisible,
  openSettingsWindow,
  resizePopup,
  showPopup,
  updatePopup
} from './windows'

const POPUP_HIDE_SETTLE_MS = 150

let settings: Settings
let translating = false
let shortcutActive = false

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function messageFor(error: unknown): string {
  if (error instanceof SelectionError || error instanceof TranslationError) return error.message
  return 'Something went wrong. Please try again.'
}

const FALLBACK_NOTE = 'The online service is unavailable, so this is an offline result.'

type DoneState = Extract<PopupState, { status: 'done' }>

interface Outcome {
  state: DoneState
  spoken: string
}

function withPronunciation(state: DoneState, spoken: string): DoneState {
  const english = state.from === 'en' ? state.original : state.to === 'en' ? spoken : ''
  return { ...state, pronunciation: pronunciationOf(english) }
}

async function runTranslation(original: string, direction: TranslationDirection): Promise<Outcome> {
  const offline = (note?: string): Outcome => {
    const result = translateOffline(original, direction)
    const state: DoneState = {
      status: 'done',
      original,
      translated: result.translated,
      from: result.from,
      to: result.to,
      source: 'offline',
      note: [note, result.note].filter(Boolean).join(' ') || undefined
    }
    return { state: withPronunciation(state, result.spoken), spoken: result.spoken }
  }

  if (settings.mode === 'offline' || !isOnline()) return offline()

  try {
    const result = await translate(original, undefined, direction)
    const state: DoneState = {
      status: 'done',
      original,
      translated: result.translated,
      from: result.from,
      to: result.to,
      source: 'online'
    }
    return { state: withPronunciation(state, result.translated), spoken: result.translated }
  } catch (error) {
    try {
      return offline(FALLBACK_NOTE)
    } catch {
      throw error
    }
  }
}

let lastDone: { original: string; from: string; to: string; spoken: string } | null = null

async function resolveState(original: string, direction: TranslationDirection): Promise<PopupState> {
  try {
    const { state, spoken } = await runTranslation(original, direction)
    lastDone = { original, from: state.from, to: state.to, spoken }
    return state
  } catch (error) {
    lastDone = null
    return { status: 'error', message: messageFor(error) }
  }
}

async function speakResult(target: unknown): Promise<SpeakResult> {
  if (!lastDone || (target !== 'original' && target !== 'translated')) {
    return { ok: false, error: 'There is nothing to read aloud yet.' }
  }
  const side: SpeakTarget = target
  const text = side === 'original' ? lastDone.original : lastDone.spoken
  const language = side === 'original' ? lastDone.from : lastDone.to
  if (language !== 'en' && language !== 'id') {
    return { ok: false, error: 'Voices are available for English and Indonesian only.' }
  }
  try {
    await speak(text, language)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof SpeechError ? error.message : 'Could not read the text aloud.' }
  }
}

async function swapDirection(): Promise<void> {
  if (translating || !lastDone) return
  translating = true
  stopSpeaking()

  try {
    const { original, from } = lastDone
    updatePopup({ status: 'loading', original })
    updatePopup(await resolveState(original, from === 'en' ? 'id-en' : 'en-id'))
  } finally {
    translating = false
  }
}

async function translateSelection(): Promise<void> {
  if (translating) return
  translating = true
  stopSpeaking()

  try {
    if (isPopupVisible()) {
      hidePopup()
      await sleep(POPUP_HIDE_SETTLE_MS)
    }

    const anchor = screen.getCursorScreenPoint()
    let original: string

    try {
      original = (await captureSelectedText()).trim()
    } catch (error) {
      await showPopup({ status: 'error', message: messageFor(error) }, anchor)
      return
    }

    if (!original) {
      await showPopup({ status: 'empty' }, anchor)
      return
    }

    await showPopup({ status: 'loading', original }, anchor)

    updatePopup(await resolveState(original, settings.direction))
  } finally {
    translating = false
  }
}

function applyLaunchAtLogin(enabled: boolean): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: enabled })
}

function registerIpc(): void {
  ipcMain.on(IPC.popupCopy, (_event, text: unknown) => {
    if (typeof text === 'string') void clipboard.writeText(text).catch(() => undefined)
  })

  ipcMain.on(IPC.popupClose, () => hidePopup())

  ipcMain.handle(IPC.popupSpeak, (_event, target: unknown) => speakResult(target))

  ipcMain.on(IPC.popupSwap, () => void swapDirection())

  ipcMain.on(IPC.popupResize, (_event, height: unknown) => {
    if (typeof height === 'number' && Number.isFinite(height)) resizePopup(height)
  })

  ipcMain.handle(IPC.settingsGet, (): Settings => settings)

  ipcMain.handle(IPC.networkGet, (): boolean => isOnline())

  ipcMain.handle(IPC.settingsSave, (_event, next: Settings): SaveSettingsResult => {
    const candidate: Settings = {
      shortcut: typeof next?.shortcut === 'string' ? next.shortcut.trim() : '',
      launchAtLogin: Boolean(next?.launchAtLogin),
      mode: next?.mode === 'offline' ? 'offline' : 'auto',
      direction: next?.direction === 'en-id' || next?.direction === 'id-en' ? next.direction : 'auto'
    }

    if (!candidate.shortcut) {
      return { ok: false, error: 'Choose a shortcut first.', settings }
    }

    if (candidate.shortcut !== settings.shortcut || !shortcutActive) {
      const result = applyShortcut(candidate.shortcut, () => void translateSelection())
      if (!result.ok) return { ok: false, error: result.error, settings }
      shortcutActive = true
    }

    settings = candidate
    persistSettings(settings)
    applyLaunchAtLogin(settings.launchAtLogin)
    return { ok: true, settings }
  })
}

const hasLock = app.requestSingleInstanceLock()

if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => openSettingsWindow())

  app.on('window-all-closed', () => undefined)

  app.on('will-quit', () => releaseShortcuts())

  app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.hide()

    const isFirstRun = !hasStoredSettings()
    settings = loadSettings()

    registerIpc()
    watchNetwork(broadcastNetworkStatus)
    createPopupWindow()
    createTray({ translateSelection: () => void translateSelection(), openSettings: openSettingsWindow })

    shortcutActive = applyShortcut(settings.shortcut, () => void translateSelection()).ok
    applyLaunchAtLogin(settings.launchAtLogin)

    if (isFirstRun || !shortcutActive) openSettingsWindow()
  })
}
