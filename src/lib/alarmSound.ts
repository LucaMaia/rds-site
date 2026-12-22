/**
 * Alarme sonoro das notificações do painel enquanto o painel está aberto na tela.
 * Com o app fechado, o som é o padrão do aparelho (o navegador não permite som próprio na notificação).
 * O iPhone só libera áudio depois de um toque na página, por isso o som é "destravado" no primeiro toque.
 */
let audio: AudioContext | null = null
let playing: OscillatorNode[] = []
const MUTE_KEY = 'rds-alarme-mudo'

/** Alarme do app desligado neste aparelho (o som do sistema continua nos ajustes do celular). */
export const isAlarmMuted = () => localStorage.getItem(MUTE_KEY) === '1'
export function setAlarmMuted(muted: boolean): void {
  if (muted) {
    localStorage.setItem(MUTE_KEY, '1')
    stopAlarm()
  } else localStorage.removeItem(MUTE_KEY)
}

/** Para o alarme que estiver tocando. */
export function stopAlarm(): void {
  for (const osc of playing) {
    try {
      osc.stop()
    } catch {
      // já parou
    }
  }
  playing = []
  if ('vibrate' in navigator) navigator.vibrate(0)
}

function context(): AudioContext | null {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  audio ??= new Ctx()
  return audio
}

/** Toca 10 séries de bipes, como um despertador (cerca de 10 segundos). Qualquer toque na tela silencia. */
export function playAlarm(): void {
  const ctx = context()
  if (!ctx || isAlarmMuted()) return
  stopAlarm()
  void ctx.resume()
  const start = ctx.currentTime + 0.05
  for (let series = 0; series < 10; series++) {
    for (let beep = 0; beep < 4; beep++) {
      const at = start + series * 1 + beep * 0.15
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.25, at + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1)
      osc.connect(gain).connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.11)
      playing.push(osc)
    }
  }
  if ('vibrate' in navigator) navigator.vibrate([300, 150, 300, 150, 600])
}

/** Liga o alarme às mensagens do service worker. Devolve a função que desliga. */
export function listenForAlarms(): () => void {
  const unlock = () => {
    stopAlarm()
    const ctx = context()
    if (ctx?.state === 'suspended') void ctx.resume()
  }
  // Bloqueou a tela ou saiu do app: o alarme para.
  const onHidden = () => {
    if (document.visibilityState === 'hidden') stopAlarm()
  }
  const onMessage = (event: MessageEvent) => {
    if (event.data?.type === 'rds-alarme') playAlarm()
    if (event.data?.type === 'rds-silenciar') stopAlarm()
  }
  document.addEventListener('pointerdown', unlock, { passive: true })
  document.addEventListener('visibilitychange', onHidden)
  navigator.serviceWorker?.addEventListener('message', onMessage)
  return () => {
    document.removeEventListener('pointerdown', unlock)
    document.removeEventListener('visibilitychange', onHidden)
    stopAlarm()
    navigator.serviceWorker?.removeEventListener('message', onMessage)
  }
}
