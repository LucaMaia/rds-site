// Relatório em PDF da avaliação, para entregar ao cliente. Montado a partir do resultado já calculado (nada é recalculado).
// Carregado só ao clicar em "Baixar PDF".
import { jsPDF } from 'jspdf'
import { DISCLAIMER, GOOD_SAMPLE, levelNames, qualityNames, scopeText } from './propertyValuation'
import type { SavedValuation, ValuationInput, ValuationResult } from './propertyValuation'

const INK = '#24251f', SOFT = '#6c6d66', GOLD = '#a88e60', LINE = '#e4e1d8', PAPER = '#faf8f2'
const LEFT = 16, WIDTH = 178, BOTTOM = 276
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** A fonte padrão do PDF só tem caracteres latinos: troca travessões e aspas e descarta o resto (emoji, por exemplo). */
const clean = (text: string) => text.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[  -  ]/g, ' ').replace(/[^\n\x20-\x7e¡-ÿ]/g, '')
const money = (value: number) => clean(brl.format(value))
const perMeter = (value: number) => `${money(value)}/m²`
const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

/** Imagem pelo canvas. Sem imagem (erro, bloqueio ou demora), o relatório sai sem ela. */
function loadImage(url: string, format: 'jpeg' | 'png', ratio?: number): Promise<{ data: string; ratio: number } | null> {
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

export async function buildValuationPdf(input: ValuationInput, result: ValuationResult, saved: Pick<SavedValuation, 'numero'> | null): Promise<jsPDF> {
  const [logo, photo] = await Promise.all([loadImage('/rds-logo-wordmark.png', 'png'), input.foto ? loadImage(input.foto, 'jpeg', 4 / 3) : null])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const date = new Date(result.avaliado_em)
  const monthly = result.finalidade === 'ALUGUEL' ? '/mês' : ''
  const areaLabel = result.base_area === 'TERRENO' ? 'Área do terreno' : 'Área privativa'
  let y = 0

  const font = (size: number, color = INK, style: 'normal' | 'bold' = 'normal') => { pdf.setFont('helvetica', style); pdf.setFontSize(size); pdf.setTextColor(color) }
  const write = (text: string, x: number, top: number, align: 'left' | 'right' | 'center' = 'left') => pdf.text(clean(text), x, top, { align })
  const fit = (text: string, width: number) => { let short = clean(text); if (pdf.getTextWidth(short) <= width) return short; while (short && pdf.getTextWidth(`${short}...`) > width) short = short.slice(0, -1); return `${short.trimEnd()}...` }
  const rule = (top: number) => { pdf.setDrawColor(LINE); pdf.setLineWidth(0.2); pdf.line(LEFT, top, LEFT + WIDTH, top) }
  const room = (height: number) => { if (y + height > BOTTOM) { pdf.addPage(); y = 20 } }
  const heading = (text: string, next: number) => { room(next + 12); font(12, INK, 'bold'); write(text, LEFT, y); pdf.setDrawColor(GOLD); pdf.setLineWidth(0.6); pdf.line(LEFT, y + 2.2, LEFT + 12, y + 2.2); y += 9 }
  const paragraph = (text: string, size = 9, color = SOFT) => {
    font(size, color)
    const height = size * 0.5
    for (const line of pdf.splitTextToSize(clean(text), WIDTH) as string[]) { room(height); font(size, color); pdf.text(line, LEFT, y); y += height }
    y += 1.8
  }

  // Capa: faixa escura com a marca, como no site.
  pdf.setFillColor(INK); pdf.rect(0, 0, 210, 36, 'F')
  if (logo) pdf.addImage(logo.data, 'PNG', LEFT, 8, 20 * logo.ratio, 20)
  else { font(18, '#e6d4ae', 'bold'); write('RDS Imóveis', LEFT, 21) }
  font(15, '#ffffff', 'bold'); write('Avaliação Mercadológica', LEFT + WIDTH, 17, 'right')
  font(9, '#d9d6cb'); write([saved && `Nº ${saved.numero}`, date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join('  |  '), LEFT + WIDTH, 24, 'right')
  y = 48

  // Identificação e características
  const textLeft = photo ? LEFT + 66 : LEFT, textWidth = photo ? WIDTH - 66 : WIDTH
  const startY = y
  if (photo) pdf.addImage(photo.data, 'JPEG', LEFT, y - 4, 60, 45)
  font(15, INK, 'bold'); write(fit(`${result.categoria} em ${result.bairro ?? result.regiao}`, textWidth), textLeft, y + 1)
  font(9, SOFT)
  const place = [input.endereco, result.bairro !== result.regiao && result.regiao, result.imovel_codigo && `Código ${result.imovel_codigo}`].filter(Boolean).join('  |  ')
  y += 7
  for (const line of (pdf.splitTextToSize(clean(place), textWidth) as string[]).slice(0, 2)) { pdf.text(line, textLeft, y); y += 4.4 }
  y += 2
  const unit = (value: number | undefined, suffix = '') => value == null ? null : `${number(value)}${suffix}`
  const facts = ([
    ['Finalidade', result.finalidade === 'VENDA' ? 'Venda' : 'Aluguel'],
    ['Área privativa', unit(input.area_privativa, ' m²')], ['Área construída', unit(input.area_construida, ' m²')], ['Área do terreno', unit(input.area_terreno, ' m²')],
    ['Quartos', unit(input.quartos)], ['Suítes', unit(input.suites)], ['Banheiros', unit(input.banheiros)], ['Vagas', unit(input.vagas)],
    ['Acabamento', input.acabamento], ['Conservação', input.conservacao], ['Idade', input.idade == null ? null : input.idade === 1 ? '1 ano' : `${input.idade} anos`],
    ['Valor de referência', input.valor_referencia ? money(input.valor_referencia) + monthly : null],
  ] as Array<[string, string | null | undefined]>).filter((item): item is [string, string] => Boolean(item[1]))
  const columns = photo ? 3 : 4, step = textWidth / columns
  facts.forEach(([label, value], index) => {
    const x = textLeft + index % columns * step, top = y + Math.floor(index / columns) * 10
    font(7.5, SOFT); write(label, x, top); font(9.5, INK, 'bold'); write(fit(value, step - 2), x, top + 4.3)
  })
  y = Math.max(y + Math.ceil(facts.length / columns) * 10, photo ? startY + 45 : 0) + 4

  // Valores
  const cards: Array<[string, number, string]> = [
    ['Valor conservador', result.valor_conservador!, `${perMeter(result.m2_q1!)}`],
    ['Valor de mercado', result.valor_mercado!, `${perMeter(result.m2_mediano!)}`],
    ['Valor superior', result.valor_superior!, `${perMeter(result.m2_q3!)}`],
  ]
  heading('Estimativa de valor', 34)
  cards.forEach(([label, value, detail], index) => {
    const main = index === 1, width = 57.3, x = LEFT + index * (width + 3)
    pdf.setFillColor(main ? INK : PAPER); pdf.setDrawColor(main ? INK : LINE); pdf.setLineWidth(0.2); pdf.roundedRect(x, y - 2, width, 27, 2.5, 2.5, 'FD')
    font(8.5, main ? '#e6d4ae' : SOFT); write(label, x + 5, y + 5)
    font(main ? 16 : 14, main ? '#ffffff' : INK, 'bold'); write(money(value) + monthly, x + 5, y + 13.5)
    font(8, main ? '#d9d6cb' : SOFT); write(detail, x + 5, y + 20)
  })
  y += 32
  paragraph(`Os três valores vêm do preço por m² dos imóveis comparáveis, aplicado à área de ${number(result.area)} m² (${areaLabel.toLowerCase()}): o conservador usa o limite do quarto mais barato da amostra; o de mercado, o preço do meio; o superior, o limite do quarto mais caro.`)
  if (input.valor_referencia) {
    const gap = input.valor_referencia - result.valor_mercado!
    paragraph(gap === 0 ? 'O valor de referência é igual ao valor de mercado estimado.' : `O valor de referência (${money(input.valor_referencia)}${monthly}) está ${money(Math.abs(gap))} (${(Math.abs(gap) / result.valor_mercado! * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%) ${gap > 0 ? 'acima' : 'abaixo'} do valor de mercado estimado.`)
  }
  y += 3

  heading('Indicadores da amostra', 26)
  const indicators: Array<[string, string]> = [
    ['Preço médio por m²', perMeter(result.m2_medio!)], ['Mediana do m²', perMeter(result.m2_mediano!)], ['Imóveis comparáveis', String(result.quantidade)], ['Qualidade dos dados', qualityNames[result.qualidade.classe]],
    ['Preço médio', money(result.preco_medio!)], ['Preço mediano', money(result.preco_mediano!)], ['Menor preço', money(result.preco_min!)], ['Maior preço', money(result.preco_max!)],
  ]
  indicators.forEach(([label, value], index) => {
    const x = LEFT + index % 4 * (WIDTH / 4), top = y + Math.floor(index / 4) * 11
    font(7.5, SOFT); write(label, x, top); font(10, INK, 'bold'); write(value, x, top + 4.8)
  })
  y += 26

  // Tabela comparativa: o cabeçalho se repete quando a tabela muda de página.
  heading('Imóveis comparáveis', 30)
  const table: Array<[string, number, 'left' | 'right']> = [['Código', 0, 'left'], ['Bairro', 20, 'left'], ['Proximidade', 66, 'left'], [areaLabel === 'Área privativa' ? 'Área priv.' : 'Terreno', 106, 'right'], ['Quartos', 121, 'right'], ['Vagas', 134, 'right'], ['Valor', 157, 'right'], ['Por m²', WIDTH - 1, 'right']]
  const tableHead = () => { pdf.setFillColor(PAPER); pdf.rect(LEFT, y - 4.5, WIDTH, 7, 'F'); font(7.5, SOFT, 'bold'); table.forEach(([label, x, align]) => write(label, LEFT + x + (x ? 0 : 1), y, align)); y += 7.5 }
  tableHead()
  for (const item of result.comparaveis) {
    if (y + 7 > BOTTOM) { pdf.addPage(); y = 22; tableHead() }
    font(8.5)
    const cells = [item.codigo, fit(item.bairro, 44), levelNames[item.nivel], `${number(item.area)} m²`, item.quartos ? String(item.quartos) : '-', item.vagas ? String(item.vagas) : '-', money(item.preco), money(item.preco_m2)]
    cells.forEach((cell, index) => { const [, x, align] = table[index]; if (index === 0) font(8.5, INK, 'bold'); else font(8.5, '#45463f'); write(cell, LEFT + x + (x ? 0 : 1), y, align) })
    rule(y + 2.4); y += 7
  }
  y += 6

  heading('Metodologia', 22)
  paragraph('Foram considerados anúncios publicados pela RDS Imóveis com a mesma finalidade, o mesmo tipo e área entre metade e o dobro da área do imóvel avaliado.')
  paragraph(`A busca começa no mesmo bairro e só se amplia para a região administrativa e as regiões vizinhas quando há menos de ${GOOD_SAMPLE} comparáveis. Nesta avaliação: ${scopeText(result)}.`)
  if (result.desconsiderados.length) paragraph(`${result.desconsiderados.length === 1 ? '1 anúncio foi desconsiderado' : `${result.desconsiderados.length} anúncios foram desconsiderados`} por área muito diferente, dados incompletos, cadastro repetido ou preço fora do padrão da amostra.`)
  y += 4

  heading('Observações e limitações', 24)
  if (result.quantidade < GOOD_SAMPLE) paragraph(`A amostra tem apenas ${result.quantidade} comparáveis. A confiabilidade desta estimativa é limitada.`, 9, INK)
  if (result.nivel > 1) paragraph(`A amostra reúne ${result.nivel === 3 ? 'regiões' : 'bairros'} diferentes, onde os preços podem variar.`)
  paragraph(`Qualidade dos dados: ${qualityNames[result.qualidade.classe].toLowerCase()}. É uma classificação interna, que considera a quantidade, a proximidade e a semelhança dos comparáveis e a variação dos preços. Não representa precisão estatística nem garantia de valor.`)
  if (input.acabamento || input.conservacao || input.idade != null) paragraph('Acabamento, conservação e idade foram informados para descrever o imóvel e não alteram os valores calculados.')
  y += 2
  font(9)
  const notice = pdf.splitTextToSize(clean(DISCLAIMER), WIDTH - 12) as string[]
  const height = notice.length * 4.6 + 8
  room(height)
  pdf.setFillColor(PAPER); pdf.setDrawColor(GOLD); pdf.setLineWidth(0.3); pdf.roundedRect(LEFT, y - 2, WIDTH, height, 2.5, 2.5, 'FD')
  font(9, INK); notice.forEach((line, index) => pdf.text(line, LEFT + 6, y + 5 + index * 4.6))

  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); rule(284); font(8, SOFT)
    write('RDS Imóveis', LEFT, 289); write(`Critérios de avaliação ${result.criterios_versao}`, 105, 289, 'center'); write(`Página ${page} de ${pages}`, LEFT + WIDTH, 289, 'right')
  }
  pdf.setProperties({ title: clean(`Avaliação Mercadológica - ${result.categoria} em ${result.bairro ?? result.regiao}`), author: 'RDS Imóveis' })
  return pdf
}

export async function downloadValuationPdf(input: ValuationInput, result: ValuationResult, saved: SavedValuation | null): Promise<void> {
  const pdf = await buildValuationPdf(input, result, saved)
  const name = [saved ? `avaliacao-${saved.numero}` : 'avaliacao', result.imovel_codigo ?? result.categoria, result.avaliado_em.slice(0, 10)].join('-')
  pdf.save(`${name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-')}.pdf`)
}
