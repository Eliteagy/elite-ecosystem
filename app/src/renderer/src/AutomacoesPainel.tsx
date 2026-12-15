// Painel da direita: edita o cartão escolhido e mostra a conversa como a pessoa a vê no Instagram.
import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { LIMITES, preencher, type IdCartao, type PassoFluxo, type RegraIg } from '../../shared/ig-automacoes'

type Muda = (f: (r: RegraIg) => RegraIg) => void

function Campo({ label, dica, children }: { label: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="ap-campo">
      <span>{label}</span>
      {children}
      {dica && <small>{dica}</small>}
    </label>
  )
}

function Palavras({ regra, muda }: { regra: RegraIg; muda: Muda }) {
  const [txt, setTxt] = useState('')
  const juntar = (): void => {
    const novas = txt.split(',').map((x) => x.trim().slice(0, LIMITES.palavra)).filter(Boolean)
    if (novas.length) muda((r) => ({ ...r, palavras: [...new Set([...r.palavras, ...novas])].slice(0, LIMITES.palavras) }))
    setTxt('')
  }
  return (
    <Campo label="Palavras-chave" dica="Enter para juntar. Maiúsculas e acentos não contam.">
      <div className="ap-chips">
        {regra.palavras.map((p) => (
          <button key={p} type="button" className="aq-chip" title="Tirar" onClick={() => muda((r) => ({ ...r, palavras: r.palavras.filter((x) => x !== p) }))}>{p} ×</button>
        ))}
      </div>
      <input className="ap-inp" value={txt} placeholder="ex.: arroz" maxLength={LIMITES.palavra * 3} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), juntar())} onBlur={juntar} />
    </Campo>
  )
}

function Passo({ i, p, n, muda, onSel }: { i: number; p: PassoFluxo; n: number; muda: Muda; onSel: (id: IdCartao | null) => void }) {
  const set = (novo: PassoFluxo): void => muda((r) => ({ ...r, passos: r.passos.map((x, k) => (k === i ? novo : x)) }))
  const mover = (d: number): void => {
    muda((r) => {
      const l = [...r.passos]
      const [x] = l.splice(i, 1)
      l.splice(i + d, 0, x!)
      return { ...r, passos: l }
    })
    onSel(`passo-${i + d}`)
  }
  const botao = p.tipo === 'texto' ? '' : p.botao
  return (
    <>
      <div className="seg ap-seg">
        {(['texto', 'botao', 'link'] as const).map((t) => (
          <button key={t} type="button" className={p.tipo === t ? 'on' : ''} onClick={() => set(t === 'texto' ? { tipo: 'texto', texto: p.texto } : t === 'botao' ? { tipo: 'botao', texto: p.texto, botao: botao || 'Continuar' } : { tipo: 'link', texto: p.texto, botao: botao || 'Abrir', url: p.tipo === 'link' ? p.url : 'https://' })}>
            {t === 'texto' ? 'Mensagem' : t === 'botao' ? 'Com botão' : 'Com link'}
          </button>
        ))}
      </div>
      <Campo label="Texto" dica="{nome} = @ da pessoa"><textarea className="ap-inp" rows={3} maxLength={LIMITES.texto} value={p.texto} onChange={(e) => set({ ...p, texto: e.target.value })} /></Campo>
      {p.tipo !== 'texto' && <Campo label="Texto do botão" dica={`até ${LIMITES.botao} caracteres${p.tipo === 'botao' ? '. O fluxo espera o clique para continuar.' : ''}`}><input className="ap-inp" maxLength={LIMITES.botao} value={p.botao} onChange={(e) => set({ ...p, botao: e.target.value })} /></Campo>}
      {p.tipo === 'link' && <Campo label="Link" dica="Tem de começar por https://"><input className="ap-inp" maxLength={LIMITES.url} value={p.url} onChange={(e) => set({ ...p, url: e.target.value })} /></Campo>}
      <div className="ap-acoes">
        <button type="button" className="btn" disabled={i === 0} onClick={() => mover(-1)}><ArrowUp size={13} /> Subir</button>
        <button type="button" className="btn" disabled={i === n - 1} onClick={() => mover(1)}><ArrowDown size={13} /> Descer</button>
        <button type="button" className="btn" disabled={n === 1} title={n === 1 ? 'A regra precisa de pelo menos um passo.' : undefined} onClick={() => { muda((r) => ({ ...r, passos: r.passos.filter((_, k) => k !== i) })); onSel('abertura') }}><Trash2 size={13} /> Tirar</button>
      </div>
    </>
  )
}

function Editor({ id, regra, muda, onSel, onApagar }: { id: IdCartao; regra: RegraIg; muda: Muda; onSel: (id: IdCartao | null) => void; onApagar: () => void }) {
  if (id === 'gatilho')
    return (
      <>
        <Campo label="Nome da regra"><input className="ap-inp" maxLength={LIMITES.nome} value={regra.nome} onChange={(e) => muda((r) => ({ ...r, nome: e.target.value }))} /></Campo>
        <Palavras regra={regra} muda={muda} />
        <div className="seg ap-seg">
          <button type="button" className={regra.modo === 'palavra' ? 'on' : ''} onClick={() => muda((r) => ({ ...r, modo: 'palavra' }))}>Palavra inteira</button>
          <button type="button" className={regra.modo === 'contem' ? 'on' : ''} onClick={() => muda((r) => ({ ...r, modo: 'contem' }))}>Contém</button>
        </div>
        <Campo label="Posts" dica="Escolher posts concretos fica disponível depois de ligar a conta."><div className="ap-inp ap-fixo">Todos os posts <span className="ap-breve">Em breve: escolher posts</span></div></Campo>
        <div className="ap-sep" />
        <button type="button" className="btn ap-perigo" onClick={onApagar}><Trash2 size={13} /> Apagar regra</button>
      </>
    )
  if (id === 'publica')
    return (
      <>
        <Campo label="Variantes (uma por linha)" dica={`Até ${LIMITES.variantes}. Cada comentário recebe uma, para não parecer spam.`}>
          <textarea className="ap-inp" rows={5} value={regra.respostaPublica.join('\n')} onChange={(e) => muda((r) => ({ ...r, respostaPublica: e.target.value.split('\n').slice(0, LIMITES.variantes).map((x) => x.slice(0, LIMITES.texto)) }))} onBlur={() => muda((r) => ({ ...r, respostaPublica: r.respostaPublica.map((x) => x.trim()).filter(Boolean) }))} />
        </Campo>
        <button type="button" className="btn" onClick={() => { muda((r) => ({ ...r, respostaPublica: [] })); onSel('gatilho') }}><Trash2 size={13} /> Não responder em público</button>
      </>
    )
  if (id === 'abertura')
    return (
      <>
        <Campo label="Texto" dica="{nome} = @ da pessoa · até 640 caracteres"><textarea className="ap-inp" rows={4} maxLength={640} value={regra.abertura.texto} onChange={(e) => muda((r) => ({ ...r, abertura: { ...r.abertura, texto: e.target.value } }))} /></Campo>
        <Campo label="Texto do botão" dica={`até ${LIMITES.botao} caracteres`}><input className="ap-inp" maxLength={LIMITES.botao} value={regra.abertura.botao} onChange={(e) => muda((r) => ({ ...r, abertura: { ...r.abertura, botao: e.target.value } }))} /></Campo>
        <div className="ap-sep" />
        <Campo label="Limite anti-spam (DMs por hora)" dica="E nunca mais de 1 DM por pessoa em cada post."><input className="ap-inp" type="number" min={1} max={LIMITES.limiteHoraMax} value={regra.limiteHora} onChange={(e) => muda((r) => ({ ...r, limiteHora: Math.min(LIMITES.limiteHoraMax, Math.max(1, Number(e.target.value) || 1)) }))} /></Campo>
      </>
    )
  if (id === 'seguir')
    return (
      <>
        <Campo label="Mensagem para quem ainda não segue" dica="Leva o mesmo botão da 1.ª DM, para voltar a verificar."><textarea className="ap-inp" rows={3} maxLength={LIMITES.texto} value={regra.textoSeguir} onChange={(e) => muda((r) => ({ ...r, textoSeguir: e.target.value }))} /></Campo>
        <button type="button" className="btn" onClick={() => { muda((r) => ({ ...r, seguirObrigatorio: false })); onSel('abertura') }}><Trash2 size={13} /> Tirar condição</button>
      </>
    )
  if (id === 'email')
    return (
      <>
        <Campo label="Pergunta" dica="Se o email vier mal escrito, a DM pede outra vez."><textarea className="ap-inp" rows={3} maxLength={LIMITES.texto} value={regra.textoEmail} onChange={(e) => muda((r) => ({ ...r, textoEmail: e.target.value }))} /></Campo>
        <button type="button" className="btn" onClick={() => { muda((r) => ({ ...r, pedirEmail: false })); onSel('abertura') }}><Trash2 size={13} /> Não pedir email</button>
      </>
    )
  if (id === 'fim') return <p className="mut">Fim do fluxo. Quando a conta estiver ligada, o lead entra no CRM com a origem "Instagram · {regra.nome}".</p>
  const i = Number(id.slice(6))
  const p = regra.passos[i]
  return p ? <Passo i={i} p={p} n={regra.passos.length} muda={muda} onSel={onSel} /> : null
}

/** A conversa como a pessoa a vê, até ao primeiro sítio onde o fluxo espera por ela. */
function Previsao({ regra }: { regra: RegraIg }) {
  const n = (t: string): string => preencher(t, 'ana')
  const pos: React.ReactNode[] = []
  if (regra.seguirObrigatorio) pos.push(<div key="s" className="ap-dica-c">— se ainda não seguir: "{n(regra.textoSeguir)}" —</div>)
  if (regra.pedirEmail) pos.push(<div key="e" className="ap-ele">{n(regra.textoEmail)}</div>, <div key="er" className="ap-eu">ana@gmail.com</div>)
  for (let i = 0; i < regra.passos.length; i++) {
    const p = regra.passos[i]!
    pos.push(<div key={`p${i}`} className="ap-ele">{n(p.texto)}{p.tipo !== 'texto' && <div className="aq-bbtn">{p.botao}</div>}</div>)
    if (p.tipo === 'botao') pos.push(<div key={`c${i}`} className="ap-eu">{p.botao}</div>)
  }
  return (
    <div className="ap-prev">
      <div className="ap-pcab"><span className="ap-av" />A tua conta</div>
      <div className="ap-dica-c">Respondeu ao teu comentário: "{regra.palavras[0] ?? '…'}"</div>
      <div className="ap-ele">{n(regra.abertura.texto)}<div className="aq-bbtn">{regra.abertura.botao}</div></div>
      <div className="ap-eu">{regra.abertura.botao}</div>
      {pos}
    </div>
  )
}

const TITULO: Record<string, string> = { gatilho: 'Comentário no post', publica: 'Resposta pública', abertura: '1.ª DM com botão', seguir: 'Segue a conta?', email: 'Pedir email', fim: 'Fim' }

export function AutomacoesPainel({ sel, regra, muda, onSel, onApagar }: { sel: IdCartao; regra: RegraIg; muda: Muda; onSel: (id: IdCartao | null) => void; onApagar: () => void }) {
  return (
    <aside className="ap">
      <h3>{TITULO[sel] ?? `Passo ${Number(sel.slice(6)) + 1}`}</h3>
      <Editor key={sel} id={sel} regra={regra} muda={muda} onSel={onSel} onApagar={onApagar} />
      <div className="ap-sep" />
      <div className="ap-lbl">Pré-visualização</div>
      <Previsao regra={regra} />
    </aside>
  )
}
