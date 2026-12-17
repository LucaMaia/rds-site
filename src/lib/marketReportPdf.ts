// Relatório de inteligência imobiliária em PDF. Usa os mesmos números da tela, com os filtros escolhidos.
// Seção sem dados suficientes não entra: a última página diz quais ficaram de fora.
import { jsPDF } from 'jspdf'
import { BOTTOM, GOLD, INK, LEFT, LINE, PAPER, SOFT, WIDTH, clean, loadImage, money, perMeter } from './pdfKit'
import { MIN_RATE_VIEWS, MIN_SEARCHES, REPORT_NOTICE, contactsOf, dayText, demandNames, purposeLabel } from './marketHistory'
import type { HistoryFilters, HistoryReport, NamedTotal } from './marketHistory'
import type { AreaBasis, PriceKind } from './marketIntelligence'

const whole = (value: number) => value.toLocaleString('pt-BR')
const decimal = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const items = (value: number, one: string, many: string) => `${whole(value)} ${value === 1 ? one : many}`

export async function buildMarketReport(report: HistoryReport, filters: HistoryFilters, kind: PriceKind, basis: AreaBasis): Promise<jsPDF> {
  const logo = await loadImage('/rds-logo-wordmark.png', 'png')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  let y = 22
  const font = (size: number, color = INK, style: 'normal' | 'bold' = 'normal') => { pdf.setFont('helvetica', style); pdf.setFontSize(size); pdf.setTextColor(color) }
  const write = (text: string, x: number, top: number, align: 'left' | 'right' | 'center' = 'left') => pdf.text(clean(text), x, top, { align })
  const fit = (text: string, width: number) => { let short = clean(text); if (pdf.getTextWidth(short) <= width) return short; while (short && pdf.getTextWidth(`${short}...`) > width) short = short.slice(0, -1); return `${short.trimEnd()}...` }
  const room = (height: number) => { if (y + height > BOTTOM) { pdf.addPage(); y = 22 } }
  const heading = (text: string, next: number) => { if (y > 22) y += 5; room(next + 12); font(14, INK, 'bold'); write(text, LEFT, y); pdf.setDrawColor(GOLD); pdf.setLineWidth(0.6); pdf.line(LEFT, y + 2.6, LEFT + 14, y + 2.6); y += 10 }
  const paragraph = (text: string, size = 9.5, color = SOFT) => { font(size, color); for (const line of pdf.splitTextToSize(clean(text), WIDTH) as string[]) { room(5); font(size, color); pdf.text(line, LEFT, y); y += size * 0.5 } y += 2 }
  const caption = (text: string) => { room(30); font(10, INK, 'bold'); write(text, LEFT, y); y += 6 }
  const stats = (list: Array<[string, string]>) => {
    for (let start = 0; start < list.length; start += 3) {
      room(22)
      list.slice(start, start + 3).forEach(([label, value], index) => { const x = LEFT + index * (WIDTH / 3 + 1); pdf.setFillColor(PAPER); pdf.setDrawColor(LINE); pdf.setLineWidth(0.2); pdf.roundedRect(x, y - 3, WIDTH / 3 - 2, 18, 2, 2, 'FD'); font(8, SOFT); write(label, x + 4, y + 3); font(13, INK, 'bold'); write(fit(value, WIDTH / 3 - 10), x + 4, y + 10.5) })
      y += 21
    }
  }
  const bars = (title: string, list: NamedTotal[], total: number) => {
    const shown = list.slice(0, 8), max = Math.max(...shown.map((item) => item.total))
    room(9 + shown.length * 7); caption(title)
    for (const item of shown) {
      font(8.5, '#45463f'); write(fit(item.nome, 46), LEFT, y)
      pdf.setFillColor('#edebe4'); pdf.roundedRect(LEFT + 50, y - 2.6, 96, 3, 1, 1, 'F'); pdf.setFillColor(GOLD); pdf.roundedRect(LEFT + 50, y - 2.6, Math.max(2, 96 * item.total / max), 3, 1, 1, 'F')
      font(8.5, INK, 'bold'); write(`${whole(item.total)} (${Math.round(item.total / total * 100)}%)`, LEFT + WIDTH, y, 'right'); y += 6.6
    }
    y += 4
  }
  const table = (columns: Array<[string, number, 'left' | 'right']>, rows: string[][]) => {
    const head = () => { pdf.setFillColor(PAPER); pdf.rect(LEFT, y - 4.5, WIDTH, 7, 'F'); font(7.5, SOFT, 'bold'); columns.forEach(([label, x, align]) => write(label, LEFT + x + (x ? 0 : 1), y, align)); y += 7.5 }
    room(24); head()
    for (const row of rows) {
      if (y + 6 > BOTTOM) { pdf.addPage(); y = 22; head() }
      row.forEach((cell, index) => { const [, x, align] = columns[index]; font(8.5, index ? '#45463f' : INK, index ? 'normal' : 'bold'); const next = columns[index + 1]; write(align === 'left' && next?.[2] === 'left' ? fit(cell, next[1] - x - 2) : cell, LEFT + x + (x ? 0 : 1), y, align) })
      pdf.setDrawColor(LINE); pdf.setLineWidth(0.2); pdf.line(LEFT, y + 2.4, LEFT + WIDTH, y + 2.4); y += 7
    }
    y += 4
  }
  const line = (title: string, points: Array<{ dia: string; value: number | null }>, format: (value: number) => string, zero = false) => {
    const known = points.filter((point): point is { dia: string; value: number } => point.value != null)
    if (known.length < 2) return false
    room(58); caption(title)
    const values = known.map((point) => point.value), rawLow = zero ? 0 : Math.min(...values), rawHigh = Math.max(...values), pad = (rawHigh - rawLow || rawHigh || 1) * 0.12
    const low = zero ? 0 : Math.max(0, rawLow - pad), high = rawHigh + pad, x0 = LEFT + 26, w = WIDTH - 28, h = 34, time = (day: string) => Date.parse(`${day}T12:00:00Z`), first = time(known[0].dia), last = time(known[known.length - 1].dia)
    const px = (day: string) => x0 + (time(day) - first) / (last - first) * w, py = (value: number) => y + h - (value - low) / (high - low) * h
    for (const part of [0, 0.5, 1]) { const value = low + (high - low) * part; pdf.setDrawColor(LINE); pdf.setLineWidth(0.15); pdf.line(x0, py(value), x0 + w, py(value)); font(7, SOFT); write(format(value), x0 - 2, py(value) + 1, 'right') }
    pdf.setDrawColor(GOLD); pdf.setLineWidth(0.7)
    points.forEach((point, index) => { const before = points[index - 1]; if (before?.value != null && point.value != null) pdf.line(px(before.dia), py(before.value), px(point.dia), py(point.value)) })
    const end = known[known.length - 1]; pdf.setFillColor(GOLD); pdf.circle(px(end.dia), py(end.value), 1.1, 'F')
    font(7, SOFT); write(dayText(known[0].dia), x0, y + h + 5); write(dayText(end.dia), x0 + w, y + h + 5, 'right'); y += h + 13
    return true
  }

  const { precos, pesquisas, visualizacoes: views, coleta } = report
  const general = views.desempenho.find((item) => item.por === 'geral'), contacts = general ? contactsOf(general) : 0
  const prices = precos.series.filter((item) => item.regiao == null), current = prices[prices.length - 1]
  const region = pesquisas.regioes[0], located = pesquisas.regioes.reduce((sum, item) => sum + item.total, 0)
  const offer = precos.oferta[precos.oferta.length - 1]
  const missing: string[] = []
  const scope: Array<[string, string]> = [['Período', `${dayText(report.de)} a ${dayText(report.ate)}`], ['Região', filters.region || 'Todas'], ['Bairro', filters.neighborhood || 'Todos'], ['Tipo de imóvel', filters.type || 'Todos'], ['Finalidade', filters.purpose ? purposeLabel(filters.purpose) : 'Venda e aluguel'], ['Preços analisados', `${purposeLabel(kind)}, ${basis === 'TERRENO' ? 'terrenos' : 'imóveis construídos'}`]]

  // Capa
  pdf.setFillColor(INK); pdf.rect(0, 0, 210, 297, 'F')
  if (logo) pdf.addImage(logo.data, 'PNG', LEFT + 6, 40, 30 * logo.ratio, 30); else { font(26, '#e6d4ae', 'bold'); write('RDS Imóveis', LEFT + 6, 58) }
  pdf.setDrawColor('#c2a46d'); pdf.setLineWidth(0.8); pdf.line(LEFT + 6, 112, LEFT + 30, 112)
  font(30, '#ffffff', 'bold'); write('Relatório de', LEFT + 6, 130); write('Inteligência Imobiliária', LEFT + 6, 143)
  scope.forEach(([label, value], index) => { const top = 172 + index * 13; font(9, '#b9b6aa'); write(label, LEFT + 6, top); font(12, '#f4ecd9', 'bold'); write(fit(value, WIDTH - 12), LEFT + 6, top + 6) })
  font(9, '#b9b6aa'); write(`Gerado em ${new Date(report.gerado_em).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })}`, LEFT + 6, 270)
  pdf.addPage()

  heading('Resumo executivo', 40)
  const summary = [
    current?.medio != null && `O preço médio anunciado de ${kind === 'VENDA' ? 'venda' : 'aluguel'} é de ${money(current.medio)}, com ${items(current.n, 'imóvel', 'imóveis')} em ${dayText(current.dia)}. Metade custa até ${money(current.mediano!)}.`,
    precos.acompanhados > 0 && (precos.alterados ? `De ${items(precos.acompanhados, 'imóvel acompanhado', 'imóveis acompanhados')}, ${precos.aumentaram} ${precos.aumentaram === 1 ? 'aumentou' : 'aumentaram'} e ${precos.reduziram} ${precos.reduziram === 1 ? 'reduziu' : 'reduziram'} o preço no período.` : `Nenhum dos ${items(precos.acompanhados, 'imóvel acompanhado', 'imóveis acompanhados')} mudou de preço no período.`),
    pesquisas.total > 0 && `O site registrou ${items(pesquisas.total, 'pesquisa', 'pesquisas')}.${region ? ` A região mais pesquisada foi ${region.nome}, com ${whole(region.total)}.` : ''}`,
    views.total > 0 && `Os anúncios tiveram ${items(views.total, 'visualização', 'visualizações')}, em ${items(views.imoveis, 'imóvel', 'imóveis')}.`,
    contacts > 0 && `Foram registrados ${items(contacts, 'contato', 'contatos')}: ${general!.whatsapp} no WhatsApp e ${general!.solicitacoes} pelo formulário.`,
  ].filter((text): text is string => Boolean(text))
  if (summary.length) summary.forEach((text) => paragraph(text, 10, INK)); else paragraph('Ainda não há dados suficientes neste recorte para um resumo.')

  const indicators: Array<[string, string]> = []
  if (current?.medio != null) indicators.push(['Preço médio', money(current.medio)], ['Preço mediano', money(current.mediano!)])
  if (current?.m2 != null) indicators.push(['Preço médio por m²', perMeter(current.m2)])
  if (offer) indicators.push(['Imóveis em oferta', whole(offer.n)])
  if (pesquisas.total) indicators.push(['Pesquisas no site', whole(pesquisas.total)])
  if (views.total) indicators.push(['Visualizações', whole(views.total)])
  if (coleta.contatos && coleta.contatos <= report.ate) indicators.push(['Contatos', whole(contacts)])
  if (indicators.length) { heading('Indicadores gerais', 24); stats(indicators) }

  const evolves = (key: 'medio' | 'mediano' | 'm2') => prices.filter((item) => item[key] != null).length >= 2
  if (evolves('medio') || evolves('m2') || precos.mudancas.length) {
    heading('Evolução dos preços anunciados', 60)
    paragraph('Situação dos anúncios publicados em cada data. A média também muda quando imóveis entram ou saem da oferta.')
    line('Preço médio', prices.map((item) => ({ dia: item.dia, value: item.medio })), money)
    line('Preço mediano', prices.map((item) => ({ dia: item.dia, value: item.mediano })), money)
    line('Preço médio por m²', prices.map((item) => ({ dia: item.dia, value: item.m2 })), money)
    const compared = [...new Set(precos.series.flatMap((item) => item.regiao ? [item.regiao] : []))]
    const rows = compared.flatMap((name) => { const list = precos.series.filter((item) => item.regiao === name && item.medio != null); if (list.length < 2) return []; const a = list[0], b = list[list.length - 1]; return [[name, money(a.medio!), money(b.medio!), `${decimal((b.medio! / a.medio! - 1) * 100)}%`]] })
    if (rows.length) { caption('Comparação entre regiões (preço médio)'); table([['Região', 0, 'left'], ['Início', 100, 'right'], ['Fim', 140, 'right'], ['Variação', WIDTH - 1, 'right']], rows) }
    if (precos.mudancas.length) { caption('Alterações de preço mais recentes'); table([['Código', 0, 'left'], ['Bairro', 24, 'left'], ['Data', 78, 'left'], ['De', 124, 'right'], ['Para', 152, 'right'], ['Variação', WIDTH - 1, 'right']], precos.mudancas.map((item) => [item.codigo, item.bairro, new Date(item.em).toLocaleDateString('pt-BR'), money(item.antes), money(item.preco), `${decimal((item.preco / item.antes - 1) * 100)}%`])) }
  } else missing.push('evolução dos preços')

  if (located > 0) {
    heading('Regiões e bairros mais pesquisados', 60)
    paragraph('Quantidade de pesquisas no site. Não indica quantidade de imóveis nem de visualizações.')
    bars('Regiões', pesquisas.regioes, pesquisas.total); if (pesquisas.bairros.length) bars('Bairros', pesquisas.bairros, pesquisas.total)
    if (pesquisas.tipos.length) bars('Tipos de imóvel', pesquisas.tipos, pesquisas.total)
    if (pesquisas.finalidades.length) bars('Finalidade', pesquisas.finalidades.map((item) => ({ ...item, nome: purposeLabel(item.nome) })), pesquisas.total)
    line('Pesquisas ao longo do tempo', pesquisas.serie.map((item) => ({ dia: item.dia, value: item.n })), (value) => decimal(value), true)
  } else missing.push('regiões e bairros mais pesquisados')

  const viewed = views.ranking.filter((item) => item.visualizacoes > 0).slice(0, 15)
  if (viewed.length) {
    heading('Imóveis mais visualizados', 40)
    table([['#', 0, 'left'], ['Código', 9, 'left'], ['Tipo', 32, 'left'], ['Bairro', 66, 'left'], ['Valor anunciado', 138, 'right'], ['Visualizações', 160, 'right'], ['Contatos', WIDTH - 1, 'right']], viewed.map((item, index) => [`${index + 1}º`, item.codigo, item.tipo, item.bairro, item.preco_venda != null ? money(item.preco_venda) : item.preco_aluguel != null ? `${money(item.preco_aluguel)}/mês` : '-', whole(item.visualizacoes), whole(contactsOf(item))]))
  } else missing.push('imóveis mais visualizados')

  const performance = views.desempenho.filter((item) => item.por === 'regiao' && item.visualizacoes + contactsOf(item) > 0)
  if (performance.length) {
    heading('Desempenho dos anúncios', 40)
    table([['Região', 0, 'left'], ['Visualizações', 84, 'right'], ['WhatsApp', 108, 'right'], ['Solicitações', 136, 'right'], ['Taxa de contato', WIDTH - 1, 'right']], performance.slice(0, 20).map((item) => [item.nome, whole(item.visualizacoes), whole(item.whatsapp), whole(item.solicitacoes), item.taxa == null ? 'Insuficiente' : `${decimal(item.taxa)}%`]))
    paragraph(`Taxa de contato é a relação entre contatos e visualizações registrados nos mesmos dias, não a quantidade de pessoas. Exige ${MIN_RATE_VIEWS} visualizações ou mais.`, 8.5)
  } else missing.push('desempenho dos anúncios')

  if (located >= MIN_SEARCHES) {
    heading('Comparativo entre oferta e interesse', 40)
    table([['Região', 0, 'left'], ['Pesquisas', 70, 'right'], ['Disponíveis', 91, 'right'], ['Pesq./imóvel', 114, 'right'], ['Preço médio', 143, 'right'], ['Classificação', WIDTH - 1, 'right']], report.oferta.map((item) => [item.regiao, whole(item.pesquisas), whole(item.oferta), item.relacao == null ? '-' : decimal(item.relacao), item.preco_medio == null ? '-' : money(item.preco_medio), item.classe ? demandNames[item.classe] : '-']))
    paragraph('Classificação interna: compara a fatia de pesquisas com a fatia de imóveis de cada região dentro da RDS. Não mede a demanda de todo o mercado.', 8.5)
  } else missing.push('comparativo entre oferta e interesse')

  heading('Considerações e limitações dos dados', 60)
  if (missing.length) paragraph(`Ficaram de fora por falta de dados suficientes: ${missing.join(', ').replace(/, ([^,]*)$/, ' e $1')}.`)
  paragraph(`Início da coleta: preços em ${coleta.precos ? dayText(coleta.precos) : '-'}, pesquisas em ${coleta.pesquisas ? dayText(coleta.pesquisas) : '-'}, visualizações em ${coleta.visualizacoes ? dayText(coleta.visualizacoes) : '-'} e contatos em ${coleta.contatos ? dayText(coleta.contatos) : '-'}. Nada anterior a essas datas foi estimado.`)
  paragraph('Médias exigem 3 imóveis ou mais. Cada visita conta uma visualização por imóvel. A equipe logada e robôs não são contados.')
  font(9.5); const notice = pdf.splitTextToSize(clean(REPORT_NOTICE), WIDTH - 12) as string[], height = notice.length * 4.8 + 8
  room(height); pdf.setFillColor(PAPER); pdf.setDrawColor(GOLD); pdf.setLineWidth(0.3); pdf.roundedRect(LEFT, y - 1, WIDTH, height, 2.5, 2.5, 'FD'); font(9.5, INK); notice.forEach((text, index) => pdf.text(text, LEFT + 6, y + 6 + index * 4.8))

  const pages = pdf.getNumberOfPages()
  for (let page = 2; page <= pages; page++) { pdf.setPage(page); pdf.setDrawColor(LINE); pdf.setLineWidth(0.2); pdf.line(LEFT, 284, LEFT + WIDTH, 284); font(8, SOFT); write('RDS Imóveis | Inteligência Imobiliária', LEFT, 289); write(`Página ${page} de ${pages}`, LEFT + WIDTH, 289, 'right') }
  pdf.setProperties({ title: 'Relatório de Inteligência Imobiliária', author: 'RDS Imóveis' })
  return pdf
}

export async function downloadMarketReport(report: HistoryReport, filters: HistoryFilters, kind: PriceKind, basis: AreaBasis): Promise<void> {
  const pdf = await buildMarketReport(report, filters, kind, basis)
  pdf.save(`inteligencia-imobiliaria-${report.de}-a-${report.ate}.pdf`)
}
