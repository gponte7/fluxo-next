'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Check, Pencil } from 'lucide-react'
import { useData } from '../../hooks/useData'
import { useUI } from '../../hooks/useUI'
import { CurrencyInput } from '../TransactionModal'
import { ErrorBox, MonthSelect, Skeleton, Stat, YearSelect } from '../ui'
import InvoiceRow from './InvoiceRow'
import { groupInvoices, monthProjection, todayISO } from '../../utils/plan'
import { brl, fmtDate, friendly, MESES } from '../../utils/format'
import type { Tx } from '../../types'

export default function Projection() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1) // o foco do app: o mês que vem
  const [year, setYear] = useState(next.getFullYear())
  const [month, setMonth] = useState(next.getMonth())
  const { years, ensureYear, settings, cards, cats, markPaid, saveSettings, planStatus, reloadPlan } = useData()
  const { newTx, toast } = useUI()
  const [editBal, setEditBal] = useState(false)
  const [bal, setBal] = useState(0)

  const needed = useMemo(() => {
    const from = Math.min(settings ? +settings.opening_date.slice(0, 4) : now.getFullYear(), now.getFullYear()), to = Math.max(now.getFullYear(), year)
    return Array.from({ length: to - from + 1 }, (_, i) => from + i)
  }, [settings, year]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { needed.forEach((y) => ensureYear(y)) }, [needed, ensureYear])
  const ready = needed.every((y) => years[y]?.status === 'ok')
  const failed = needed.some((y) => years[y]?.status === 'error') || planStatus === 'error'
  const all = useMemo(() => needed.flatMap((y) => years[y]?.txs ?? []), [years, needed])
  const proj = useMemo(() => monthProjection(all, settings, year, month), [all, settings, year, month])
  const invoices = useMemo(() => groupInvoices(proj.items, cards), [proj.items, cards])
  const singles = proj.items.filter((t) => !t.card_id)
  const catName = (t: Tx) => cats.find((c) => c.id === t.category_id)?.name ?? ''
  const step = (d: number) => { const x = new Date(year, month + d, 1); setYear(x.getFullYear()); setMonth(x.getMonth()) }
  const today = todayISO()

  const saveBal = async () => {
    try { await saveSettings(bal, settings?.opening_date ?? today); toast('Saldo atualizado.'); setEditBal(false) } catch (e) { toast(friendly(e), 'erro') }
  }
  const confirmAll = async () => {
    if (!window.confirm(`Marcar ${singles.length} lançamentos de ${MESES[month]} como pagos/recebidos?`)) return
    try { await markPaid(singles.map((t) => t.id)); toast('Lançamentos confirmados.') } catch (e) { toast(friendly(e), 'erro') }
  }
  const pay = async (t: Tx) => { try { await markPaid([t.id]); toast(t.type === 'entrada' ? 'Marcado como recebido.' : 'Marcado como pago.') } catch (e) { toast(friendly(e), 'erro') } }

  if (failed) return <ErrorBox onRetry={reloadPlan} />
  if (!ready || planStatus === 'loading') return <Skeleton className="h-64" />

  return (
    <div className="space-y-4">
      {(!settings || editBal) && (
        <section className="card">
          <h2 className="font-display text-lg font-bold">{settings ? 'Alterar saldo' : 'Quanto você tem na conta hoje?'}</h2>
          <p className="mb-3 text-sm text-muted">Esse é o ponto de partida da projeção. Informe uma vez; o app soma e subtrai o que você lançar depois de hoje.</p>
          <div className="flex flex-wrap items-center gap-2"><div className="w-48"><CurrencyInput value={bal} onChange={setBal} label="Saldo atual" /></div><button className="btn-primary" onClick={saveBal}>Salvar saldo</button>{editBal && <button className="btn-ghost" onClick={() => setEditBal(false)}>Cancelar</button>}</div>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost !px-2" aria-label="Mês anterior" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
        <YearSelect value={year} onChange={setYear} allowFuture /><MonthSelect value={month} onChange={setMonth} />
        <button className="btn-ghost !px-2" aria-label="Próximo mês" onClick={() => step(1)}><ChevronRight size={18} /></button>
        {settings && !editBal && <button className="ml-auto text-xs text-muted underline" onClick={() => { setBal(settings.opening_balance); setEditBal(true) }}>Saldo informado: {brl(settings.opening_balance)} em {fmtDate(settings.opening_date)}</button>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Saldo no início do mês" value={brl(proj.start)} tone={proj.start < 0 ? 'exp' : undefined} hint="Projetado" />
        <Stat label="Entradas previstas" value={brl(proj.entradas)} tone="inc" />
        <Stat label="Saídas previstas" value={brl(proj.saidas)} tone="exp" hint={proj.cartao ? `${brl(proj.cartao)} em fatura(s) de cartão` : undefined} />
        <Stat label="Saldo no fim do mês" value={brl(proj.end)} tone={proj.end < 0 ? 'exp' : undefined} hint={`${MESES[month]} de ${year}`} />
      </div>
      {proj.negFrom && <p className="card flex items-start gap-2 border-exp text-sm text-exp" role="alert"><AlertTriangle size={18} className="mt-0.5 shrink-0" />O saldo projetado fica negativo a partir de {fmtDate(proj.negFrom)} (menor valor: {brl(proj.min)}).</p>}

      {!proj.items.length ? (
        <p className="card text-center text-sm text-muted">Nada previsto para {MESES[month]}. Cadastre contas fixas na aba <b>Fixos</b> ou registre compras no <b>Crédito</b>.</p>
      ) : (
        <section className="card">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg font-bold">O que vai acontecer em {MESES[month]}</h2>
            {singles.length > 1 && <button className="btn-ghost !py-1.5 text-xs" onClick={confirmAll}><Check size={14} />Confirmar todos ({singles.length})</button>}</div>
          <ul className="divide-y divide-line">
            {proj.items.map((t, i) => {
              if (t.card_id) { const inv = invoices.find((v) => v.key === `${t.card_id}|${t.date}`); const firstOfInv = proj.items.findIndex((x) => x.card_id === t.card_id && x.date === t.date) === i; return inv && firstOfInv ? <InvoiceRow key={inv.key} inv={inv} /> : null }
              const late = t.date < today
              return (
                <li key={t.id} className="flex items-center gap-3 py-3">
                  <span className="w-12 shrink-0 text-xs text-muted">{fmtDate(t.date).slice(0, 5)}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{t.description || catName(t)}</p>
                    <p className="text-xs text-muted">{catName(t)} · {t.rule_id ? 'Fixo' : 'Avulso'}{late && <span className="ml-1 rounded-full bg-exp/15 px-2 py-0.5 text-exp">atrasado</span>}</p></div>
                  <span className={`num text-sm font-semibold ${t.type === 'entrada' ? 'text-inc' : 'text-exp'}`}>{t.type === 'entrada' ? '+' : '-'} {brl(t.amount)}</span>
                  <button aria-label="Editar" className="rounded-lg p-2 hover:bg-line/50" onClick={() => newTx(t)}><Pencil size={15} /></button>
                  <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => pay(t)}>{t.type === 'entrada' ? 'Recebi' : 'Paguei'}</button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
