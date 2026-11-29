import { useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { Header } from '../components/ui/Header'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { Input } from '../components/ui/Input'
import { LinksList } from '../components/LinksList'
import { EditarDespesaModal } from '../components/EditarDespesaModal'
import { EditarReembolsoModal } from '../components/EditarReembolsoModal'
import { AuditLogPanel } from '../components/AuditLogPanel'
import { useAsync } from '../hooks/useAsync'
import {
  buscarRateio,
  listarDespesas,
  listarReembolsos,
  listarTaxasIpca,
  deletarDespesa,
  deletarReembolso,
  listarPresencaLinks,
  listarPresencaAuditLog,
  listarLinks,
  listarAuditLogDoRateio,
} from '../db/queries'
import type { DespesaItem, ReembolsoItem, LinkItem, AuditLogItem } from '../db/queries'
import { rastroCorrecao } from '../core/correcao'
import type { RastroCorrecao } from '../core/correcao'
import { CorrecaoIpcaModal } from '../components/CorrecaoIpcaModal'
import type { EstadoQuitacaoDespesa } from '../components/CorrecaoIpcaModal'
import { atribuirQuitacoes } from '../core/quitacao'
import { D } from '../core/decimal'
import { calcularSaldo, saldoEmReais } from '../core/saldo'
import type { ResultadoSaldo } from '../core/saldo'
import { paraReais } from '../core/unidades'
import { construirTabelaIndices } from '../core/indice'
import type { TaxaIPCA } from '../core/indice'
import { useUser } from '../db/auth'
import type { RateioDetalhe } from '../db/queries'
import { useDismiss } from '../hooks/useDismiss'

function fmtData(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

function fmtReais(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function fmtMesAno(iso: string): string {
  const [y, m] = iso.slice(0, 7).split('-')
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ]
  return `${meses[parseInt(m, 10) - 1]} ${y}`
}

type Tab = 'saldos' | 'extrato'

// ── SaldosContent ──────────────────────────────────────────────────────────

interface SaldosContentProps {
  resultado: ResultadoSaldo
  membros: RateioDetalhe['membros']
  hoje: string
  corrigirIpca: boolean
  taxasCore: TaxaIPCA[]
  rateioId: string
  currentUserId: string | undefined
  rateioTemLinks: boolean
}

function SaldosContent({ resultado, membros, hoje, corrigirIpca, taxasCore, rateioId, currentUserId, rateioTemLinks }: SaldosContentProps) {
  const navigate = useNavigate()
  const [linksRateioAbertos, setLinksRateioAbertos] = useState(false)

  const nomeDe = (userId: string) => {
    const m = membros.find(mb => mb.user_id === userId)
    return m?.users?.nome ?? m?.users?.email?.split('@')[0] ?? userId.slice(0, 6)
  }

  const currentMembro = membros.find(m => m.user_id === currentUserId)
  const currentSaldoReais = currentMembro && currentUserId
    ? Number(saldoEmReais(resultado, currentUserId, hoje, corrigirIpca, taxasCore).toFixed(2))
    : null

  return (
    <div className="space-y-3">
      {/* Hero Balance Card — current user */}
      {currentMembro && currentSaldoReais !== null && (
        <Card variant="elevated" className="border-l-4 border-l-primary">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-label-md text-on-surface-variant uppercase tracking-wider mb-1">Seu saldo</p>
              <p className={[
                'text-currency-md font-bold',
                currentSaldoReais < -0.01 ? 'text-primary' : currentSaldoReais > 0.01 ? 'text-error' : 'text-on-surface-variant',
              ].join(' ')}>
                {fmtReais(Math.abs(currentSaldoReais))}
              </p>
              <Badge
                variant={currentSaldoReais < -0.01 ? 'a-receber' : currentSaldoReais > 0.01 ? 'deve' : 'default'}
                className="mt-1"
              >
                {currentSaldoReais < -0.01 ? 'Líquido favorável' : currentSaldoReais > 0.01 ? 'Você deve' : 'Quitado'}
              </Badge>
            </div>
            <div className="text-right text-body-sm text-on-surface-variant space-y-0.5">
              <p>Sua cota: <span className="font-medium text-on-surface">{(Number(currentMembro.cota) * 100).toFixed(0)}%</span></p>
            </div>
          </div>
          {currentSaldoReais > 0.01 && (
            <button
              onClick={() => navigate(`/rateios/${rateioId}/novo-reembolso`)}
              className="mt-3 w-full py-3 rounded text-label-lg text-on-primary-container bg-primary-container hover:opacity-90 active:scale-[0.98] transition"
            >
              Registrar reembolso
            </button>
          )}
        </Card>
      )}

      {/* All member cards */}
      {membros.map(m => {
        const saldo = saldoEmReais(resultado, m.user_id, hoje, corrigirIpca, taxasCore)
        const saldoN = Number(saldo.toFixed(2))
        const isAReceber = saldoN < -0.01
        const isDeve = saldoN > 0.01
        const deveParaOutros = resultado.deveDePara.filter(
          dp => dp.de === m.user_id && !dp.unidades.isZero(),
        )

        return (
          <Card key={m.user_id} variant="elevated">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-label-lg font-semibold">
                  {nomeDe(m.user_id).slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <p className="text-body-md text-on-surface font-medium">
                    {nomeDe(m.user_id)}
                    {m.user_id === currentUserId && <span className="text-on-surface-variant font-normal"> (você)</span>}
                  </p>
                  <p className="text-body-sm text-on-surface-variant">
                    {(Number(m.cota) * 100).toFixed(0)}% das despesas
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className={[
                  'text-body-lg font-bold',
                  isAReceber ? 'text-primary' : isDeve ? 'text-error' : 'text-on-surface-variant',
                ].join(' ')}>
                  {fmtReais(Math.abs(saldoN))}
                </p>
                <Badge variant={isAReceber ? 'a-receber' : isDeve ? 'deve' : 'default'}>
                  {isAReceber ? 'a receber' : isDeve ? 'deve' : 'quitado'}
                </Badge>
              </div>
            </div>

            {deveParaOutros.length > 0 && (
              <div className="mt-3 pt-3 border-t border-outline space-y-1.5">
                {deveParaOutros.map(dp => {
                  const valorReais = paraReais(dp.unidades, hoje, corrigirIpca, taxasCore)
                  return (
                    <div key={dp.para} className="flex justify-between text-body-sm text-on-surface-variant">
                      <span>→ {nomeDe(dp.para)}</span>
                      <span className="text-error font-medium">
                        {fmtReais(Number(valorReais.toFixed(2)))}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )
      })}

      <Card variant="elevated">
        <button
          onClick={() => setLinksRateioAbertos(prev => !prev)}
          className="flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-primary active:opacity-60 transition"
        >
          <span className={`material-symbols-outlined text-[14px] ${rateioTemLinks ? 'text-primary' : ''}`} aria-hidden="true">link</span>
          Links do rateio
          <span className={`material-symbols-outlined text-[12px] transition-transform duration-200 ${linksRateioAbertos ? 'rotate-180' : ''}`} aria-hidden="true">
            expand_more
          </span>
        </button>
        {linksRateioAbertos && (
          <div className="mt-2">
            <LinksList entidadeTipo="rateio" entidadeId={rateioId} rateioId={rateioId} />
          </div>
        )}
      </Card>

      {membros.length > 0 && (
        <Link
          to={`/rateios/${rateioId}/memoria`}
          className="flex items-center justify-center gap-2 py-3 text-label-lg text-primary hover:underline active:scale-[0.98] transition"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">calculate</span>
          Ver memória de cálculo
        </Link>
      )}
    </div>
  )
}

// ── ExtratoContent ─────────────────────────────────────────────────────────

interface ExtratoContentProps {
  despesas: DespesaItem[]
  reembolsos: ReembolsoItem[]
  hoje: string
  corrigirIpca: boolean
  taxasCore: TaxaIPCA[]
  membros: RateioDetalhe['membros']
  onDeleteDespesa: (id: string) => Promise<void>
  onDeleteReembolso: (id: string) => Promise<void>
  onEditDespesa: (despesa: DespesaItem) => void
  onEditReembolso: (reembolso: ReembolsoItem) => void
  entidadesComLinks: Set<string>
  entidadesComAuditLog: Set<string>
}

function ExtratoContent({
  despesas, reembolsos, hoje, corrigirIpca, taxasCore, membros,
  onDeleteDespesa, onDeleteReembolso, onEditDespesa, onEditReembolso,
  entidadesComLinks, entidadesComAuditLog,
}: ExtratoContentProps) {
  const [confirmandoExcluir, setConfirmandoExcluir] = useState<string | null>(null)
  const [excluindo, setExcluindo] = useState(false)
  const [linksAbertos, setLinksAbertos] = useState<Set<string>>(new Set())
  const [rastroModal, setRastroModal] = useState<{
    rastro: RastroCorrecao
    titulo: string
    estado?: EstadoQuitacaoDespesa
  } | null>(null)
  const [busca, setBusca] = useState('')

  // Tabela de índices montada uma única vez e reusada por despesa — ver core/correcao.ts.
  const tabelaIpca = corrigirIpca ? construirTabelaIndices(taxasCore) : undefined

  // Atribuição FIFO de quitação por despesa (qual foi saldada e quando). É uma
  // camada de apresentação: nunca muda os totais do motor (ver core/quitacao.ts).
  const quitacoes = useMemo(() => {
    if (!corrigirIpca || taxasCore.length === 0 || despesas.length === 0) return null
    try {
      return atribuirQuitacoes({
        participantes: membros.map((m) => ({ userId: m.user_id, cota: D(m.cota) })),
        despesas: despesas.map((d) => ({
          id: d.id,
          pagadorUserId: d.pagador_user_id,
          valor: D(d.valor),
          data: d.data,
          situacao: d.situacao,
        })),
        reembolsos: reembolsos.map((r) => ({
          pagadorUserId: r.pagador_user_id,
          recebedorUserId: r.recebedor_user_id,
          valor: D(r.valor),
          data: r.data,
        })),
        corrigir: true,
        taxas: taxasCore,
        hoje,
      })
    } catch {
      return null
    }
  }, [corrigirIpca, taxasCore, despesas, reembolsos, membros, hoje])

  type FiltroTipo   = 'todos' | 'despesas' | 'reembolsos'
  type FiltroStatus = 'pagas' | 'previstas' | 'todas'
  const [filtroTipo,   setFiltroTipo]   = useState<FiltroTipo>('todos')
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('pagas')

  function toggleLinks(cardId: string) {
    setLinksAbertos(prev => {
      const next = new Set(prev)
      if (next.has(cardId)) next.delete(cardId)
      else next.add(cardId)
      return next
    })
  }

  const nomeDe = (userId: string) => {
    const m = membros.find(mb => mb.user_id === userId)
    return m?.users?.nome ?? m?.users?.email?.split('@')[0] ?? userId.slice(0, 6)
  }

  type EntradaExtrato =
    | { tipo: 'despesa'; data: string; item: DespesaItem }
    | { tipo: 'reembolso'; data: string; item: ReembolsoItem }

  const despesasFiltradas = filtroTipo === 'reembolsos' ? [] : despesas.filter(d => {
    const isPaga = d.situacao === 'paga'
    if (filtroStatus === 'pagas' && !isPaga) return false
    if (filtroStatus === 'previstas' && isPaga) return false
    return true
  })

  const reembolsosFiltrados = filtroTipo === 'despesas' ? [] : reembolsos.filter(r => {
    const isPago = r.data <= hoje
    if (filtroStatus === 'pagas' && !isPago) return false
    if (filtroStatus === 'previstas' && isPago) return false
    return true
  })

  const buscaNormalizada = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

  const entries: EntradaExtrato[] = [
    ...despesasFiltradas.map(d => ({ tipo: 'despesa' as const, data: d.data, item: d })),
    ...reembolsosFiltrados.map(r => ({ tipo: 'reembolso' as const, data: r.data, item: r })),
  ].filter(e => {
    const titulo = e.item.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    return titulo.includes(buscaNormalizada)
  }).sort((a, b) => b.data.localeCompare(a.data))

  const temDadosOriginais = despesas.length > 0 || reembolsos.length > 0

  const filtroBar = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <div className="flex gap-1.5">
          {(['todos', 'despesas', 'reembolsos'] as FiltroTipo[]).map(t => (
            <button
              key={t}
              onClick={() => setFiltroTipo(t)}
              className={['px-3 py-2 rounded-full border text-label-md transition duration-150 active:scale-[0.95]', filtroTipo === t ? 'bg-primary-container text-on-primary-container border-transparent' : 'bg-transparent text-on-surface-variant border-outline hover:bg-surface'].join(' ')}
            >
              {t === 'todos' ? 'Todos' : t === 'despesas' ? 'Despesas' : 'Reembolsos'}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {(['pagas', 'previstas', 'todas'] as FiltroStatus[]).map(s => (
            <button
              key={s}
              onClick={() => setFiltroStatus(s)}
              className={['px-3 py-2 rounded-full border text-label-md transition duration-150 active:scale-[0.95]', filtroStatus === s ? 'bg-primary-container text-on-primary-container border-transparent' : 'bg-transparent text-on-surface-variant border-outline hover:bg-surface'].join(' ')}
            >
              {s === 'pagas' ? 'Pagas' : s === 'previstas' ? 'Previstas' : 'Todas'}
            </button>
          ))}
        </div>
      </div>
      <Input
        placeholder="Buscar por título…"
        aria-label="Buscar por título"
        value={busca}
        onChange={e => setBusca(e.target.value)}
      />
    </div>
  )

  // Group by YYYY-MM
  const byMonth: { key: string; label: string; items: EntradaExtrato[] }[] = []
  for (const entry of entries) {
    const key = entry.data.slice(0, 7)
    const last = byMonth[byMonth.length - 1]
    if (last?.key === key) {
      last.items.push(entry)
    } else {
      byMonth.push({ key, label: fmtMesAno(entry.data), items: [entry] })
    }
  }

  async function confirmarExcluir(id: string, tipo: 'despesa' | 'reembolso') {
    setExcluindo(true)
    try {
      if (tipo === 'despesa') await onDeleteDespesa(id)
      else await onDeleteReembolso(id)
    } finally {
      setExcluindo(false)
      setConfirmandoExcluir(null)
    }
  }

  if (entries.length === 0) {
    return (
      <div className="space-y-2">
        {filtroBar}
        <p className="text-body-md text-on-surface-variant text-center py-8">
          {temDadosOriginais
            ? 'Nenhum resultado para os filtros selecionados.'
            : 'Nenhuma movimentação ainda.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {filtroBar}
      {byMonth.map(grupo => (
        <div key={grupo.key}>
          <div className="sticky top-56 z-20 bg-background/90 backdrop-blur-sm py-1.5 mb-2 border-b border-outline">
            <p className="text-label-lg text-on-surface-variant font-semibold">{grupo.label}</p>
          </div>
          <div className="space-y-2">
            {grupo.items.map(entry => {
              if (entry.tipo === 'despesa') {
                const d = entry.item
                const isPaga = d.situacao === 'paga'
                const isPrevista = !isPaga
                const quitacao = quitacoes?.get(d.id) ?? null
                // Estado externo da despesa: null quando não há credor (pagador detém
                // 100% da própria despesa) — aí o rastro segue normal até hoje.
                const estadoDespesa: 'saldada' | 'em-aberto' | null =
                  !quitacao || quitacao.isenta
                    ? null
                    : quitacao.saldada
                      ? 'saldada'
                      : 'em-aberto'
                const saldadaEm =
                  estadoDespesa === 'saldada' && quitacao && quitacao.saldadaEm
                    ? quitacao.saldadaEm
                    : null
                // Saldada: o rastro congela na data da quitação (os ajustes encerram).
                const rastro = (corrigirIpca && isPaga)
                  ? rastroCorrecao(
                      { data: d.data, valor: D(d.valor), situacao: d.situacao },
                      saldadaEm ?? hoje,
                      true,
                      taxasCore,
                      tabelaIpca,
                    )
                  : null
                const isConfirmando = confirmandoExcluir === `d-${d.id}`
                return (
                  <Card key={`d-${d.id}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <span className="material-symbols-outlined text-[20px] text-on-surface-variant mt-0.5 shrink-0" aria-hidden="true">
                          receipt_long
                        </span>
                        <div className="min-w-0">
                          <p className="text-body-md text-on-surface font-medium">{d.titulo}</p>
                          <p className="text-body-sm text-on-surface-variant">
                            {fmtData(d.data)} · pago por {nomeDe(d.pagador_user_id)}
                          </p>
                          {d.descricao && (
                            <p className="text-body-sm text-on-surface-variant italic">{d.descricao}</p>
                          )}
                          {rastro !== null && (
                            <button
                              onClick={() => {
                                const estado: EstadoQuitacaoDespesa | undefined =
                                  estadoDespesa === 'saldada' && saldadaEm
                                    ? { tipo: 'saldada', saldadaEm }
                                    : estadoDespesa === 'em-aberto' && quitacao
                                      ? {
                                          tipo: 'em-aberto',
                                          residuoReaisHoje: Number(paraReais(quitacao.residuoUnidades, hoje, true, taxasCore).toFixed(2)),
                                          valorCorrigidoReaisHoje: Number(paraReais(quitacao.unidades, hoje, true, taxasCore).toFixed(2)),
                                        }
                                      : undefined
                                setRastroModal({ rastro, titulo: d.titulo, estado })
                              }}
                              className="mt-0.5 inline-flex items-center gap-1 text-label-sm text-primary hover:underline active:opacity-60 transition-opacity"
                            >
                              IPCA {(rastro.totalAjustePct.toNumber() >= 0 ? '+' : '')}{rastro.totalAjustePct.toFixed(2)}%
                              <span className="material-symbols-outlined text-[12px]" aria-hidden="true">open_in_new</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        <p className="text-body-md font-semibold text-on-surface">
                          {fmtReais(Number(d.valor))}
                        </p>
                        {isPaga && <Badge variant="default" className="!bg-success/10 !text-success">Paga</Badge>}
                        {isPrevista && <Badge variant="prevista">prevista</Badge>}
                        {estadoDespesa === 'saldada' && (
                          <Badge className="!bg-primary !text-on-primary !border-transparent">Quitada</Badge>
                        )}
                        {estadoDespesa === 'em-aberto' && (
                          <Badge className="!bg-warning/10 !text-warning">Em aberto</Badge>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onEditDespesa(d)}
                            className="p-2 text-on-surface-variant hover:text-primary transition duration-150 active:scale-[0.90] rounded"
                            aria-label="Editar despesa"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          <button
                            onClick={() => setConfirmandoExcluir(isConfirmando ? null : `d-${d.id}`)}
                            className="p-2 text-on-surface-variant hover:text-error transition duration-150 active:scale-[0.90] rounded"
                            aria-label="Excluir despesa"
                          >
                            <span className="material-symbols-outlined text-[18px]">delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    {isConfirmando && (
                      <div className="mt-3 pt-3 border-t border-outline flex items-center justify-between gap-2">
                        <p className="text-body-sm text-error font-medium">Excluir esta despesa?</p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmandoExcluir(null)}
                            className="px-3 py-1 rounded text-label-md text-on-surface border border-outline hover:bg-surface transition duration-150 active:scale-[0.97]"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => confirmarExcluir(d.id, 'despesa')}
                            disabled={excluindo}
                            className="px-3 py-1 rounded text-label-md text-on-primary bg-error hover:opacity-90 disabled:opacity-50 transition duration-150 active:scale-[0.97]"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="mt-2 pt-2 border-t border-outline">
                      <button
                        onClick={() => toggleLinks(`d-${d.id}`)}
                        className="flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-primary active:opacity-60 transition"
                      >
                        <span className={`material-symbols-outlined text-[14px] ${entidadesComLinks.has(d.id) ? 'text-primary' : ''}`} aria-hidden="true">link</span>
                        Links
                        <span className={`material-symbols-outlined text-[12px] transition-transform duration-200 ${linksAbertos.has(`d-${d.id}`) ? 'rotate-180' : ''}`} aria-hidden="true">
                          expand_more
                        </span>
                      </button>
                      {linksAbertos.has(`d-${d.id}`) && (
                        <div className="mt-2">
                          <LinksList entidadeTipo="despesa" entidadeId={d.id} rateioId={d.rateio_id} />
                        </div>
                      )}
                    </div>
                    <AuditLogPanel entidade="despesa" entidadeId={d.id} hasEntries={entidadesComAuditLog.has(d.id)} />
                  </Card>
                )
              } else {
                const r = entry.item
                const isConfirmando = confirmandoExcluir === `r-${r.id}`
                return (
                  <Card key={`r-${r.id}`} className="bg-primary-container/10">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <span className="material-symbols-outlined text-[20px] text-primary mt-0.5 shrink-0" aria-hidden="true">
                          payments
                        </span>
                        <div className="min-w-0">
                          <p className="text-body-md text-on-surface font-medium">{r.titulo}</p>
                          <p className="text-body-sm text-on-surface-variant">
                            {fmtData(r.data)} · {nomeDe(r.pagador_user_id)} → {nomeDe(r.recebedor_user_id)}
                          </p>
                          {r.descricao && (
                            <p className="text-body-sm text-on-surface-variant italic">{r.descricao}</p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <p className="text-body-md font-semibold text-primary">
                          {fmtReais(Number(r.valor))}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onEditReembolso(r)}
                            className="p-2 text-on-surface-variant hover:text-primary transition duration-150 active:scale-[0.90] rounded"
                            aria-label="Editar reembolso"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          <button
                            onClick={() => setConfirmandoExcluir(isConfirmando ? null : `r-${r.id}`)}
                            className="p-2 text-on-surface-variant hover:text-error transition duration-150 active:scale-[0.90] rounded"
                            aria-label="Excluir reembolso"
                          >
                            <span className="material-symbols-outlined text-[18px]">delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    {isConfirmando && (
                      <div className="mt-3 pt-3 border-t border-outline flex items-center justify-between gap-2">
                        <p className="text-body-sm text-error font-medium">Excluir este reembolso?</p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmandoExcluir(null)}
                            className="px-3 py-1 rounded text-label-md text-on-surface border border-outline hover:bg-surface transition duration-150 active:scale-[0.97]"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => confirmarExcluir(r.id, 'reembolso')}
                            disabled={excluindo}
                            className="px-3 py-1 rounded text-label-md text-on-primary bg-error hover:opacity-90 disabled:opacity-50 transition duration-150 active:scale-[0.97]"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="mt-2 pt-2 border-t border-outline">
                      <button
                        onClick={() => toggleLinks(`r-${r.id}`)}
                        className="flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-primary active:opacity-60 transition"
                      >
                        <span className={`material-symbols-outlined text-[14px] ${entidadesComLinks.has(r.id) ? 'text-primary' : ''}`} aria-hidden="true">link</span>
                        Links
                        <span className={`material-symbols-outlined text-[12px] transition-transform duration-200 ${linksAbertos.has(`r-${r.id}`) ? 'rotate-180' : ''}`} aria-hidden="true">
                          expand_more
                        </span>
                      </button>
                      {linksAbertos.has(`r-${r.id}`) && (
                        <div className="mt-2">
                          <LinksList entidadeTipo="reembolso" entidadeId={r.id} rateioId={r.rateio_id} />
                        </div>
                      )}
                    </div>
                    <AuditLogPanel entidade="reembolso" entidadeId={r.id} hasEntries={entidadesComAuditLog.has(r.id)} />
                  </Card>
                )
              }
            })}
          </div>
        </div>
      ))}
      {rastroModal && (
        <CorrecaoIpcaModal
          rastro={rastroModal.rastro}
          titulo={rastroModal.titulo}
          estado={rastroModal.estado}
          onClose={() => setRastroModal(null)}
        />
      )}
    </div>
  )
}

// ── Component ──────────────────────────────────────────────────────────────

export function Component() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, isPending: authPending } = useUser()
  const [tab, setTab] = useState<Tab>('saldos')
  const [fabOpen, setFabOpen] = useState(false)
  const { closing: fabClosing, requestClose: closeFab } = useDismiss(() => setFabOpen(false))
  const [editandoDespesa, setEditandoDespesa] = useState<DespesaItem | null>(null)
  const [editandoReembolso, setEditandoReembolso] = useState<ReembolsoItem | null>(null)
  const [exportarErro, setExportarErro] = useState<string | null>(null)

  const { data: rateio, loading: lRateio, error: eRateio, reload: reloadRateio } = useAsync(() => authPending ? Promise.resolve(null) : buscarRateio(id!), [id, authPending])
  const { data: despesas, loading: lDesp, error: eDesp, reload: reloadDesp } = useAsync(() => authPending ? Promise.resolve(null) : listarDespesas(id!), [id, authPending])
  const { data: reembolsos, loading: lReem, error: eReem, reload: reloadReem } = useAsync(() => authPending ? Promise.resolve(null) : listarReembolsos(id!), [id, authPending])
  const { data: taxas, loading: lTaxas, error: eTaxas, reload: reloadTaxas } = useAsync(() => authPending ? Promise.resolve(null) : listarTaxasIpca(), [authPending])
  const { data: presencaLinks, reload: reloadPresencaLinks } = useAsync(() => authPending ? Promise.resolve(null) : listarPresencaLinks(id!), [id, authPending])
  const { data: presencaAuditLog, reload: reloadPresencaAuditLog } = useAsync(() => authPending ? Promise.resolve(null) : listarPresencaAuditLog(id!), [id, authPending])
  const { data: links, reload: reloadLinks } = useAsync(() => authPending ? Promise.resolve(null) : listarLinks('rateio', id!), [id, authPending])
  const { data: auditLog, reload: reloadAuditLog } = useAsync(() => authPending ? Promise.resolve(null) : listarAuditLogDoRateio(id!), [id, authPending])

  const loading = lRateio || lDesp || lReem || lTaxas
  const fetchError = eRateio ?? eDesp ?? eReem ?? eTaxas

  const entidadesComLinks    = new Set(presencaLinks    ?? [])
  const entidadesComAuditLog = new Set(presencaAuditLog ?? [])

  function reloadAll() {
    reloadRateio()
    reloadDesp()
    reloadReem()
    reloadTaxas()
    reloadPresencaLinks()
    reloadPresencaAuditLog()
    reloadLinks()
    reloadAuditLog()
  }

  const membros = rateio?.membros ?? []
  const hoje = new Date().toISOString().slice(0, 10)

  const taxasCore: TaxaIPCA[] = (taxas ?? []).map(t => ({
    mes: t.mes.slice(0, 10),
    taxa: Number(t.taxa),
  }))

  const rateioCore = rateio
    ? {
        participantes: membros.map(m => ({ userId: m.user_id, cota: D(m.cota) })),
        despesas: (despesas ?? []).map(d => ({
          data: d.data,
          valor: D(d.valor),
          pagadorUserId: d.pagador_user_id,
          situacao: d.situacao,
        })),
        reembolsos: (reembolsos ?? []).map(r => ({
          data: r.data,
          valor: D(r.valor),
          pagadorUserId: r.pagador_user_id,
          recebedorUserId: r.recebedor_user_id,
        })),
      }
    : null

  const resultado = rateioCore && !loading
    ? calcularSaldo(rateioCore, rateio!.corrigir_ipca, hoje, taxasCore)
    : null

  async function handleDeleteDespesa(despesaId: string) {
    await deletarDespesa(despesaId)
    reloadDesp()
  }

  async function handleDeleteReembolso(reembolsoId: string) {
    await deletarReembolso(reembolsoId)
    reloadReem()
  }

  function handleSaveDespesa() {
    setEditandoDespesa(null)
    reloadDesp()
    reloadRateio()
  }

  function handleSaveReembolso() {
    setEditandoReembolso(null)
    reloadReem()
    reloadRateio()
  }

  async function handleExportar() {
    if (!rateio || !resultado) return
    try {
      const [{ montarWorkbook, gerarNomeArquivo }, { baixarXlsx }] = await Promise.all([
        import('../lib/gerador-xlsx'),
        import('../lib/baixar-xlsx'),
      ])
      const wb = montarWorkbook({
        rateio,
        despesas: despesas ?? [],
        reembolsos: reembolsos ?? [],
        taxas: taxas ?? [],
        links: (links as LinkItem[]) ?? [],
        auditLog: (auditLog as AuditLogItem[]) ?? [],
        resultado: resultado as ResultadoSaldo,
        hoje,
        usuarioEmail: (user as { email?: string } | null)?.email ?? null,
      })
      await baixarXlsx(wb, gerarNomeArquivo(rateio.nome, hoje))
      setExportarErro(null)
    } catch (e) {
      setExportarErro((e as Error).message ?? 'Falha ao gerar o arquivo Excel.')
    }
  }

  return (
    <AppShell>
      <Header
        title={rateio?.nome ?? 'Rateio'}
        back
        actions={
          <>
            <button
              onClick={() => navigate(`/rateios/${id}/nova-despesa`)}
              className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded bg-primary text-on-primary text-label-lg font-medium hover:bg-primary-hover transition duration-150 active:scale-[0.97]"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              Nova despesa
            </button>
            <button
              onClick={() => navigate(`/rateios/${id}/novo-reembolso`)}
              className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded border border-outline text-on-surface text-label-lg font-medium hover:bg-surface transition duration-150 active:scale-[0.97]"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
              Reembolso
            </button>
            <button
              onClick={handleExportar}
              className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded border border-outline text-on-surface text-label-lg font-medium hover:bg-surface transition duration-150 active:scale-[0.97]"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              Exportar
            </button>
            <Link
              to={`/configuracoes?rateio=${id}`}
              className="p-2 rounded-full text-on-surface-variant hover:bg-surface transition duration-150 active:scale-[0.90]"
              aria-label="Configurações do rateio"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">settings</span>
            </Link>
          </>
        }
      />

      {exportarErro && (
        <div className="px-4 lg:px-8 pt-3">
          <p className="text-label-sm text-error">{exportarErro}</p>
        </div>
      )}

      {loading && (
        <div className="flex justify-center py-16">
          <span className="material-symbols-outlined text-primary text-[40px] animate-spin" aria-hidden="true">
            progress_activity
          </span>
        </div>
      )}

      {!loading && fetchError && (
        <div className="flex flex-col items-center gap-4 py-16 px-4 text-center">
          <span className="material-symbols-outlined text-[48px] text-error" aria-hidden="true">cloud_off</span>
          <p className="text-body-md text-on-surface font-medium">Erro ao carregar dados</p>
          <p className="text-body-sm text-on-surface-variant">{fetchError}</p>
          <button
            onClick={reloadAll}
            className="flex items-center gap-2 h-10 px-4 rounded bg-primary text-on-primary text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">refresh</span>
            Tentar novamente
          </button>
        </div>
      )}

      {/* Mobile/tablet: tab layout */}
      {!loading && !fetchError && (
        <div className="lg:hidden">
          <div className="relative flex border-b border-outline sticky top-14 apple-material z-10">
            {(['saldos', 'extrato'] as Tab[]).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={[
                  'flex-1 py-3 text-label-lg font-medium transition-colors duration-200',
                  tab === t ? 'text-primary' : 'text-on-surface-variant',
                ].join(' ')}
              >
                {t === 'saldos' ? 'Saldos' : 'Extrato'}
              </button>
            ))}
            <div
              className="absolute bottom-0 h-0.5 w-1/2 bg-primary transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ transform: `translateX(${tab === 'saldos' ? '0%' : '100%'})` }}
            />
          </div>

          {tab === 'saldos' && resultado && (
            <div className="px-4 py-4 pb-32 space-y-3">
              <SaldosContent
                resultado={resultado}
                membros={membros}
                hoje={hoje}
                corrigirIpca={rateio!.corrigir_ipca}
                taxasCore={taxasCore}
                rateioId={id!}
                currentUserId={user?.id}
                rateioTemLinks={entidadesComLinks.has(id!)}
              />
            </div>
          )}
          {tab === 'saldos' && !resultado && (
            <div className="flex flex-col items-center gap-3 py-16 px-4 text-center">
              <span className="material-symbols-outlined text-[48px] text-on-surface-variant" aria-hidden="true">
                balance
              </span>
              <p className="text-body-md text-on-surface-variant">
                {membros.length === 0 ? 'Nenhum participante neste rateio.' : 'Adicione despesas para ver os saldos.'}
              </p>
            </div>
          )}
          {tab === 'extrato' && (
            <div className="px-4 py-4 pb-32">
              <ExtratoContent
                despesas={despesas ?? []}
                reembolsos={reembolsos ?? []}
                hoje={hoje}
                corrigirIpca={rateio?.corrigir_ipca ?? false}
                taxasCore={taxasCore}
                membros={membros}
                onDeleteDespesa={handleDeleteDespesa}
                onDeleteReembolso={handleDeleteReembolso}
                onEditDespesa={setEditandoDespesa}
                onEditReembolso={setEditandoReembolso}
                entidadesComLinks={entidadesComLinks}
                entidadesComAuditLog={entidadesComAuditLog}
              />
            </div>
          )}
        </div>
      )}

      {/* Desktop: 2-column layout */}
      {!loading && !fetchError && (
        <div className="hidden lg:grid lg:grid-cols-[384px_1fr] lg:gap-6 lg:px-8 lg:py-6 lg:pb-8 lg:items-start">
          {/* Left column: saldos */}
          <div className="space-y-3">
            {resultado ? (
              <SaldosContent
                resultado={resultado}
                membros={membros}
                hoje={hoje}
                corrigirIpca={rateio!.corrigir_ipca}
                taxasCore={taxasCore}
                rateioId={id!}
                currentUserId={user?.id}
                rateioTemLinks={entidadesComLinks.has(id!)}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <span className="material-symbols-outlined text-[48px] text-on-surface-variant" aria-hidden="true">
                  balance
                </span>
                <p className="text-body-md text-on-surface-variant">
                  {membros.length === 0 ? 'Nenhum participante.' : 'Adicione despesas para ver os saldos.'}
                </p>
              </div>
            )}
          </div>
          {/* Right column: extrato */}
          <div>
            <h2 className="text-headline-sm text-on-surface font-semibold mb-4">Extrato</h2>
            <ExtratoContent
              despesas={despesas ?? []}
              reembolsos={reembolsos ?? []}
              hoje={hoje}
              corrigirIpca={rateio?.corrigir_ipca ?? false}
              taxasCore={taxasCore}
              membros={membros}
              onDeleteDespesa={handleDeleteDespesa}
              onDeleteReembolso={handleDeleteReembolso}
              onEditDespesa={setEditandoDespesa}
              onEditReembolso={setEditandoReembolso}
              entidadesComLinks={entidadesComLinks}
              entidadesComAuditLog={entidadesComAuditLog}
            />
          </div>
        </div>
      )}

      {/* Edit modals */}
      {editandoDespesa && (
        <EditarDespesaModal
          despesa={editandoDespesa}
          membros={membros}
          onSave={handleSaveDespesa}
          onClose={() => setEditandoDespesa(null)}
        />
      )}
      {editandoReembolso && (
        <EditarReembolsoModal
          reembolso={editandoReembolso}
          membros={membros}
          onSave={handleSaveReembolso}
          onClose={() => setEditandoReembolso(null)}
        />
      )}

      {/* Speed dial — mobile only */}
      <div className="md:hidden">
        {fabOpen && (
          <div className="fixed inset-0 z-10" onClick={closeFab} aria-hidden="true" />
        )}
        <div
          className="fixed bottom-20 right-4 z-20 flex flex-col-reverse items-end gap-3"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <button
            onClick={() => (fabOpen ? closeFab() : setFabOpen(true))}
            aria-label={fabOpen ? 'Fechar opções' : 'Adicionar'}
            className="flex items-center justify-center w-14 h-14 rounded-fab bg-primary text-on-primary shadow-tier3 hover:bg-primary-hover active:bg-primary-hover active:scale-[0.92] transition duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className={`material-symbols-outlined text-2xl transition-transform duration-200 ${fabOpen ? 'rotate-45' : ''}`}>
              add
            </span>
          </button>

          {fabOpen && (
            <>
              <div
                className={`flex items-center gap-2 ${fabClosing ? 'animate-fab-disappear' : 'animate-fab-appear'}`}
                style={fabClosing ? undefined : { animationDelay: '60ms' }}
              >
                <span className="bg-surface text-on-surface text-label-lg px-3 py-1.5 rounded shadow-tier1 whitespace-nowrap">
                  Nova despesa
                </span>
                <button
                  onClick={() => { navigate(`/rateios/${id}/nova-despesa`); setFabOpen(false) }}
                  aria-label="Nova despesa"
                  className="flex items-center justify-center w-12 h-12 rounded-full bg-primary-container text-on-primary-container shadow-tier2 hover:opacity-90 active:scale-[0.90] transition"
                >
                  <span className="material-symbols-outlined text-[20px]">receipt_long</span>
                </button>
              </div>
              <div
                className={`flex items-center gap-2 ${fabClosing ? 'animate-fab-disappear' : 'animate-fab-appear'}`}
                style={fabClosing ? undefined : { animationDelay: '120ms' }}
              >
                <span className="bg-surface text-on-surface text-label-lg px-3 py-1.5 rounded shadow-tier1 whitespace-nowrap">
                  Reembolso
                </span>
                <button
                  onClick={() => { navigate(`/rateios/${id}/novo-reembolso`); setFabOpen(false) }}
                  aria-label="Registrar reembolso"
                  className="flex items-center justify-center w-12 h-12 rounded-full bg-primary-container text-on-primary-container shadow-tier2 hover:opacity-90 active:scale-[0.90] transition"
                >
                  <span className="material-symbols-outlined text-[20px]">payments</span>
                </button>
              </div>
              <div
                className={`flex items-center gap-2 ${fabClosing ? 'animate-fab-disappear' : 'animate-fab-appear'}`}
                style={fabClosing ? undefined : { animationDelay: '180ms' }}
              >
                <span className="bg-surface text-on-surface text-label-lg px-3 py-1.5 rounded shadow-tier1 whitespace-nowrap">
                  Exportar
                </span>
                <button
                  onClick={() => { handleExportar(); setFabOpen(false) }}
                  aria-label="Exportar"
                  className="flex items-center justify-center w-12 h-12 rounded-full bg-primary-container text-on-primary-container shadow-tier2 hover:opacity-90 active:scale-[0.90] transition"
                >
                  <span className="material-symbols-outlined text-[20px]">download</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  )
}
