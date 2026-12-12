/**
 * Origem real da visita: links com ?origem=youtube (colocado na descrição dos vídeos enviados pelo sistema).
 * Guardada só durante a visita (sessionStorage) e enviada junto com o contato ou o clique no WhatsApp.
 */
const key = 'rds:visit-origin'

export function captureVisitOrigin(search: string): void {
  const value = new URLSearchParams(search).get('origem')?.trim().toLowerCase() ?? ''
  if (!/^[a-z0-9_-]{1,40}$/.test(value)) return
  try { sessionStorage.setItem(key, value) } catch { /* sem armazenamento: segue sem origem */ }
}

export function currentVisitOrigin(): string | null {
  try { return sessionStorage.getItem(key) } catch { return null }
}
