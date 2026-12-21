import { execFile, type ChildProcess } from 'node:child_process'

const MAX_SPOKEN_LENGTH = 600
const SPEECH_TIMEOUT_MS = 60000
const MISSING_VOICE_EXIT_CODE = 3

export type SpeechLanguage = 'en' | 'id'

export class SpeechError extends Error {}

let current: ChildProcess | null = null

export function stopSpeaking(): void {
  current?.kill()
  current = null
}

function missingVoiceMessage(language: SpeechLanguage): string {
  const name = language === 'id' ? 'Indonesian' : 'English'
  switch (process.platform) {
    case 'darwin':
      return `No ${name} voice is installed. Add one in System Settings > Accessibility > Spoken Content > System Voice > Manage Voices.`
    case 'win32':
      return `No ${name} voice is installed. Add the ${name} language pack in Windows Settings > Time & language > Language & region.`
    default:
      return `Could not speak. Install "espeak-ng" (or "speech-dispatcher") to hear ${name} voices.`
  }
}

function commandFor(text: string, language: SpeechLanguage): { command: string; args: string[]; env?: NodeJS.ProcessEnv } {
  switch (process.platform) {
    case 'darwin':
      return { command: 'say', args: ['-v', language === 'id' ? 'Damayanti' : 'Samantha', '--', text] }
    case 'win32':
      return {
        command: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-Command',
          `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like '${language}*' } | Select-Object -First 1; if (-not $v) { exit ${MISSING_VOICE_EXIT_CODE} }; $s.SelectVoice($v.VoiceInfo.Name); $s.Speak($env:QUTIE_SPEECH_TEXT)`
        ],
        env: { ...process.env, QUTIE_SPEECH_TEXT: text }
      }
    default:
      return { command: 'espeak-ng', args: ['-v', language, '--', text] }
  }
}

export function speak(rawText: string, language: SpeechLanguage): Promise<void> {
  const text = rawText.trim().slice(0, MAX_SPOKEN_LENGTH)
  if (!text) return Promise.reject(new SpeechError('There is nothing to read aloud.'))

  stopSpeaking()
  const { command, args, env } = commandFor(text, language)

  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { timeout: SPEECH_TIMEOUT_MS, windowsHide: true, env }, (error, _stdout, stderr) => {
      if (current === child) current = null
      if (!error) return resolve()
      if (child.killed) return resolve()

      const code = (error as { code?: unknown }).code
      const voiceMissing =
        code === MISSING_VOICE_EXIT_CODE || (process.platform === 'darwin' && /voice .* not found/i.test(String(stderr)))
      reject(new SpeechError(code === 'ENOENT' || voiceMissing ? missingVoiceMessage(language) : 'Could not read the text aloud.'))
    })
    current = child
  })
}
