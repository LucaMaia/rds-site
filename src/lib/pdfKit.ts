// Peças comuns dos relatórios em PDF (avaliação e inteligência de mercado).
export const INK = '#24251f', SOFT = '#6c6d66', GOLD = '#a88e60', LINE = '#e4e1d8', PAPER = '#faf8f2'
export const LEFT = 16, WIDTH = 178, BOTTOM = 276
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** A fonte padrão do PDF só tem caracteres latinos: troca travessões e aspas e descarta o resto (emoji, por exemplo). */
export const clean = (text: string) => text.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[  -  ]/g, ' ').replace(/[^\n\x20-\x7e¡-ÿ]/g, '')
export const money = (value: number) => clean(brl.format(value))
export const perMeter = (value: number) => `${money(value)}/m²`

/** Imagem pelo canvas. Sem imagem (erro, bloqueio ou demora), o relatório sai sem ela. */
export function loadImage(url: string, format: 'jpeg' | 'png', ratio?: number): Promise<{ data: string; ratio: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    const timer = window.setTimeout(() => resolve(null), 8000)
    image.crossOrigin = 'anonymous'
    image.onerror = () => { window.clearTimeout(timer); resolve(null) }
    image.onload = () => {
      window.clearTimeout(timer)
      try {
        // Com proporção definida, corta o excesso pelo centro (como object-fit: cover).
        const natural = image.naturalWidth / image.naturalHeight, target = ratio ?? natural
        const width = natural > target ? image.naturalHeight * target : image.naturalWidth, height = width / target
        const scale = Math.min(1, 900 / width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale)
        const context = canvas.getContext('2d')!
        if (format === 'jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height) }
        context.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height)
        resolve({ data: canvas.toDataURL(`image/${format}`, 0.85), ratio: target })
      } catch { resolve(null) }
    }
    image.src = url
  })
}
