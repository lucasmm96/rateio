import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FormShell } from '../components/layout/FormShell'
import { Header } from '../components/ui/Header'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Card } from '../components/ui/Card'
import { useAsync } from '../hooks/useAsync'
import { buscarRateio, criarDespesa, adicionarLink } from '../db/queries'
import { useUser } from '../db/auth'

interface PendingLink { url: string; rotulo: string }

function validarUrl(url: string): string | null {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return 'URL inválida. Use http:// ou https://'
  }
  return null
}

export function Component() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, isPending: authPending } = useUser()

  const { data: rateio } = useAsync(() => authPending ? Promise.resolve(null) : buscarRateio(id!), [id, authPending])
  const membros = rateio?.membros ?? []

  const hoje = new Date().toISOString().slice(0, 10)
  const [titulo, setTitulo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hoje)
  const [pagadorUserId, setPagadorUserId] = useState(user?.id ?? '')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [pendingLinks, setPendingLinks] = useState<PendingLink[]>([])
  const [linkUrl, setLinkUrl] = useState('')
  const [linkRotulo, setLinkRotulo] = useState('')
  const [linkUrlErro, setLinkUrlErro] = useState<string | null>(null)
  const [showLinkForm, setShowLinkForm] = useState(false)

  function addPendingLink() {
    const trimmed = linkUrl.trim()
    const err = validarUrl(trimmed)
    if (err) { setLinkUrlErro(err); return }
    setPendingLinks(prev => [...prev, { url: trimmed, rotulo: linkRotulo.trim() }])
    setLinkUrl('')
    setLinkRotulo('')
    setLinkUrlErro(null)
    setShowLinkForm(false)
  }

  async function salvar() {
    const valorN = parseFloat(valor.replace(',', '.'))
    if (!titulo.trim()) { setErro('Informe o título.'); return }
    if (!valor || isNaN(valorN) || valorN <= 0) { setErro('Informe um valor válido.'); return }
    if (!data) { setErro('Informe a data.'); return }
    if (!pagadorUserId) { setErro('Informe quem pagou.'); return }

    setSalvando(true)
    setErro('')
    try {
      const despesaId = await criarDespesa({
        rateioId: id!,
        data,
        titulo: titulo.trim(),
        pagadorUserId,
        valor: valorN,
        situacao: data <= hoje ? 'paga' : 'prevista',
        descricao: descricao.trim() || undefined,
      })
      for (const link of pendingLinks) {
        await adicionarLink({
          entidadeTipo: 'despesa',
          entidadeId: despesaId,
          rateioId: id!,
          url: link.url,
          rotulo: link.rotulo || undefined,
        })
      }
      navigate(-1)
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }

  return (
    <FormShell>
      <div className="bg-background">
        <Header title="Nova Despesa" back />

        <main className="px-margin py-4 pb-32 md:pb-6 space-y-4">
          <Input
            label="Título"
            placeholder="ex: Aluguel outubro"
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            autoFocus
          />

          <Input
            label="Descrição"
            placeholder="ex: parcela 3 de 12"
            value={descricao}
            onChange={e => setDescricao(e.target.value)}
          />

          <Input
            label="Valor"
            type="number"
            inputMode="decimal"
            placeholder="0,00"
            prefix="R$"
            min="0.01"
            step="0.01"
            value={valor}
            onChange={e => setValor(e.target.value)}
          />

          <Input
            label="Data"
            type="date"
            value={data}
            onChange={e => setData(e.target.value)}
          />

          {/* Quem pagou */}
          <div className="flex flex-col gap-1.5">
            <p className="text-label-lg text-on-surface">Quem pagou?</p>
            <div className="space-y-2">
              {membros.map(m => (
                <button
                  key={m.user_id}
                  type="button"
                  onClick={() => setPagadorUserId(m.user_id)}
                  className={[
                    'w-full flex items-center gap-3 p-3 rounded-lg border transition duration-150 active:scale-[0.98]',
                    pagadorUserId === m.user_id
                      ? 'border-primary bg-primary-container/20'
                      : 'border-outline hover:bg-surface',
                  ].join(' ')}
                >
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-label-sm font-semibold">
                    {(m.users?.nome ?? m.users?.email ?? m.user_id).slice(0, 2).toUpperCase()}
                  </div>
                  <span className="text-body-md text-on-surface">
                    {m.users?.nome ?? m.users?.email?.split('@')[0] ?? m.user_id.slice(0, 8)}
                    {m.user_id === user?.id && ' (você)'}
                  </span>
                  {pagadorUserId === m.user_id && (
                    <span className="material-symbols-outlined text-primary ml-auto text-[20px]" aria-hidden="true">
                      check_circle
                    </span>
                  )}
                </button>
              ))}
              {membros.length === 0 && (
                <Card>
                  <p className="text-body-sm text-on-surface-variant text-center py-2">
                    Carregando participantes…
                  </p>
                </Card>
              )}
            </div>
          </div>

          {/* Links opcionais */}
          <div className="flex flex-col gap-2">
            <p className="text-label-lg text-on-surface">Links (opcional)</p>

            {pendingLinks.map((link, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-body-sm text-primary truncate">{link.rotulo || link.url}</p>
                  {link.rotulo && <p className="text-label-sm text-on-surface-variant truncate">{link.url}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingLinks(prev => prev.filter((_, j) => j !== i))}
                  className="text-on-surface-variant hover:text-error transition duration-150 active:scale-[0.90] shrink-0"
                  aria-label="Remover link"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
                </button>
              </div>
            ))}

            {showLinkForm ? (
              <div className="space-y-2 p-3 rounded-lg border border-outline bg-surface">
                <div>
                  <input
                    type="text"
                    value={linkUrl}
                    onChange={e => { setLinkUrl(e.target.value); setLinkUrlErro(null) }}
                    placeholder="https://..."
                    className="w-full text-body-sm px-2 py-1.5 rounded border border-outline bg-background text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
                  />
                  {linkUrlErro && <p className="text-label-sm text-error mt-0.5">{linkUrlErro}</p>}
                </div>
                <input
                  type="text"
                  value={linkRotulo}
                  onChange={e => setLinkRotulo(e.target.value)}
                  placeholder="Rótulo (opcional)"
                  className="w-full text-body-sm px-2 py-1.5 rounded border border-outline bg-background text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={addPendingLink}
                    className="px-3 py-1 rounded text-label-md text-on-primary bg-primary hover:opacity-90 transition duration-150 active:scale-[0.97]"
                  >
                    Adicionar
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowLinkForm(false); setLinkUrl(''); setLinkRotulo(''); setLinkUrlErro(null) }}
                    className="px-3 py-1 rounded text-label-md text-on-surface border border-outline hover:bg-surface transition duration-150 active:scale-[0.97]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowLinkForm(true)}
                className="flex items-center gap-1 text-label-md text-primary hover:underline active:opacity-60 transition-opacity self-start"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                Adicionar link
              </button>
            )}
          </div>

          {erro && <p className="text-body-sm text-error">{erro}</p>}
        </main>

        {/* Footer — fixed on mobile, static inside modal on md+ */}
        <div className="fixed md:static bottom-0 inset-x-0 md:inset-auto px-margin md:px-4 pb-6 md:pb-4 pt-3 bg-background/90 md:bg-background backdrop-blur-sm md:backdrop-blur-none border-t border-outline" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <Button
            onClick={salvar}
            loading={salvando}
            disabled={salvando || !titulo.trim() || !valor || !pagadorUserId}
            className="w-full"
          >
            Salvar despesa
          </Button>
        </div>
      </div>
    </FormShell>
  )
}
