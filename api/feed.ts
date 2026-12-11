/**
 * Repassa o XML de um portal gerado pela Edge Function do Supabase.
 * O Supabase envia "content-security-policy: default-src 'none'; sandbox" nas respostas,
 * e isso faz o navegador mostrar o XML como texto corrido em vez da árvore de tags.
 * Aqui o conteúdo é o mesmo, só sem esse cabeçalho.
 * Acesso público por /integracoes/<portal>.xml (rewrite no vercel.json).
 */
const FEEDS: Record<string, string> = {
  dfimoveis: 'https://hfkfmtibaezhocidxmdw.supabase.co/functions/v1/dfimoveis-feed',
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const portal = url.searchParams.get('portal') ?? ''
  const source = FEEDS[portal]
  if (!source) return new Response('Portal inválido.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })

  const response = await fetch(source)
  const body = await response.text()
  return new Response(body, {
    status: response.status,
    headers: {
      'content-type': response.ok ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}
