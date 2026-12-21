export type LanguageCode = 'id' | 'en'

export type TranslationMode = 'auto' | 'offline'
export type TranslationDirection = 'auto' | 'en-id' | 'id-en'
export type TranslationSource = 'online' | 'offline'

export interface Settings {
  shortcut: string
  launchAtLogin: boolean
  mode: TranslationMode
  direction: TranslationDirection
}

export type PopupState =
  | { status: 'loading'; original: string }
  | {
      status: 'done'
      original: string
      translated: string
      from: string
      to: LanguageCode
      source: TranslationSource
      note?: string
      pronunciation?: string
    }
  | { status: 'empty' }
  | { status: 'error'; message: string }

export type SpeakTarget = 'original' | 'translated'

export interface SpeakResult {
  ok: boolean
  error?: string
}

export interface SaveSettingsResult {
  ok: boolean
  error?: string
  settings: Settings
}

export interface QutieApi {
  onPopupState: (listener: (state: PopupState) => void) => () => void
  copyText: (text: string) => void
  closePopup: () => void
  swapDirection: () => void
  speak: (target: SpeakTarget) => Promise<SpeakResult>
  resizePopup: (height: number) => void
  getSettings: () => Promise<Settings>
  saveSettings: (settings: Settings) => Promise<SaveSettingsResult>
  getNetworkStatus: () => Promise<boolean>
  onNetworkStatus: (listener: (online: boolean) => void) => () => void
  platform: NodeJS.Platform
}
