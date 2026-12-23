import { useSyncExternalStore } from 'react'

/** 合成提示音：按键轻响、保存落定、全部补齐三音。全部由 WebAudio 现场合成，不加载音频文件。 */
export type SoundCue = 'press' | 'settle' | 'allclear'

const SOUND_KEY = 'studio-sound-effects'

function readEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

let enabled = readEnabled()
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function soundEnabled(): boolean {
  return enabled
}

export function setSoundEnabled(next: boolean) {
  enabled = next
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
  } catch {
    // 存不下也要改当前页。
  }
  emit()
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, soundEnabled, () => true)
}

type AudioCtor = typeof AudioContext

let context: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (context) {
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
    return context
  }
  const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as AudioCtor | undefined
  if (!Ctor) return null
  try {
    context = new Ctor()
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
    return context
  } catch {
    return null
  }
}

type Note = { freq: number; to?: number; at: number; dur: number; gain: number; type?: OscillatorType }

function playNotes(notes: Note[]) {
  const ac = audioContext()
  if (!ac) return
  try {
    const now = ac.currentTime
    for (const note of notes) {
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      const start = now + note.at
      osc.type = note.type ?? 'sine'
      osc.frequency.setValueAtTime(note.freq, start)
      if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, start + note.dur)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(start)
      osc.stop(start + note.dur + 0.02)
    }
  } catch {
    // 音频不可用时静默，不影响任何操作。
  }
}

export function playSound(cue: SoundCue) {
  if (!enabled) return
  if (cue === 'press') {
    // 22ms 的短促轻响，按下即响。
    playNotes([{ freq: 920, to: 520, at: 0, dur: 0.022, gain: 0.035, type: 'triangle' }])
  } else if (cue === 'settle') {
    // 两个音在 120ms 内收尾：保存落定。
    playNotes([
      { freq: 587.33, at: 0, dur: 0.06, gain: 0.045 },
      { freq: 880, at: 0.055, dur: 0.065, gain: 0.045 },
    ])
  } else {
    // 三个上行音 420ms 内结束：E5 → A5 → E6，全部补齐。
    playNotes([
      { freq: 659.25, at: 0, dur: 0.12, gain: 0.06 },
      { freq: 880, at: 0.11, dur: 0.12, gain: 0.06 },
      { freq: 1318.51, at: 0.22, dur: 0.2, gain: 0.055 },
    ])
  }
}

/** 触屏设备（实现 navigator.vibrate 的浏览器）上的里程碑轻震；桌面浏览器不存在这个方法时静默跳过。 */
export function vibrateMilestone(ms = 24) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(ms)
  } catch {
    // 忽略权限或策略拒绝
  }
}

let bound = false

/** 全局按下轻响：只对可交互控件触发，跳过禁用项；在用户手势里首次创建 AudioContext。 */
export function bindSoundPress() {
  if (bound || typeof document === 'undefined') return
  bound = true
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!enabled || event.button !== 0) return
      const target = event.target
      if (!(target instanceof Element)) return
      const hit = target.closest('button, [role="button"], a[href], summary, [role="tab"], [role="menuitem"], [role="option"], [role="switch"]')
      if (!hit) return
      if (hit.matches(':disabled, [data-disabled], [aria-disabled="true"]')) return
      playSound('press')
    },
    true,
  )
}