'use client'

import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CreditCard, Pencil, Trash2 } from 'lucide-react'
import { useData, useYear } from '../../hooks/useData'
import { useUI } from '../../hooks/useUI'
import { ErrorBox, Skeleton } from '../ui'
import InvoiceRow from './InvoiceRow'
import { cardSchema, type CardForm } from '../../schemas'
import { groupInvoices } from '../../utils/plan'
import { brl, friendly } from '../../utils/format'
import type { Card } from '../../types'

export default function Cards() {
  const { cards, saveCard, removeCard, planStatus, reloadPlan } = useData()
  const { toast } = useUI()
  const y = new Date().getFullYear()
  const a = useYear(y), b = useYear(y + 1)
  const [editing, setEditing] = useState<Card | null>(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CardForm>({ resolver: zodResolver(cardSchema), defaultValues: { name: '', closing_day: 5, due_day: 12, color: '#475569' } })
  const open = useMemo(() => [...a.planned, ...b.planned].filter((t) => t.card_id), [a.planned, b.planned])
  const invoices = useMemo(() => groupInvoices(open, cards), [open, cards])
  const submit = handleSubmit(async (v) => {
    try { await saveCard(v, editing?.id); toast(editing ? 'Cartão atualizado.' : 'Cartão cadastrado.'); setEditing(null); reset({ name: '', closing_day: 5, due_day: 12, color: v.color }) } catch (e) { toast(friendly(e), 'erro') }
  })
  const del = async (c: Card) => { if (!window.confirm(`Excluir o cartão "${c.name}"?`)) return; try { await removeCard(c.id); toast('Cartão excluído.') } catch (e) { toast(friendly(e), 'erro') } }
  if (planStatus === 'error') return <ErrorBox onRetry={reloadPlan} />
  if (planStatus === 'loading' || a.status === 'loading') return <Skeleton className="h-48" />
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="card grid items-end gap-3 sm:grid-cols-[1fr_6rem_6rem_auto_auto]" noValidate>
        <div><label className="label" htmlFor="cn">{editing ? 'Editar cartão' : 'Novo cartão'}</label><input id="cn" className="input" placeholder="Ex.: Nubank" {...register('name')} />{errors.name && <p className="err">{errors.name.message}</p>}</div>
        <div><label className="label" htmlFor="cc">Fecha dia (1 a 31)</label><input id="cc" type="number" inputMode="numeric" min={1} max={31} step={1} className="input" {...register('closing_day', { valueAsNumber: true })} />{errors.closing_day && <p className="err">{errors.closing_day.message}</p>}</div>
        <div><label className="label" htmlFor="cd">Vence dia (1 a 31)</label><input id="cd" type="number" inputMode="numeric" min={1} max={31} step={1} className="input" {...register('due_day', { valueAsNumber: true })} />{errors.due_day && <p className="err">{errors.due_day.message}</p>}</div>
        <input type="color" aria-label="Cor" className="h-11 w-14 cursor-pointer rounded-xl border border-line bg-surface p-1" {...register('color')} />
        <div className="flex gap-2"><button className="btn-primary" disabled={isSubmitting}>{editing ? 'Salvar' : 'Adicionar'}</button>{editing && <button type="button" className="btn-ghost" onClick={() => { setEditing(null); reset({ name: '', closing_day: 5, due_day: 12, color: '#475569' }) }}>Cancelar</button>}</div>
      </form>
      {!cards.length ? <p className="card text-center text-sm text-muted">Cadastre seu cartão com os dias de fechamento e vencimento da fatura. Depois, registre compras no tipo <b>Crédito</b>.</p> : (
        <section className="card"><h2 className="mb-2 font-display text-lg font-bold">Seus cartões</h2>
          <ul className="divide-y divide-line">{cards.map((c) => {
            const tot = invoices.filter((i) => i.cardId === c.id).reduce((s, i) => s + i.total, 0)
            return (<li key={c.id} className="flex items-center gap-3 py-3"><span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: `${c.color}22`, color: c.color }}><CreditCard size={18} /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{c.name}</p><p className="text-xs text-muted">Fecha dia {c.closing_day} · vence dia {c.due_day}</p></div>
              <span className="num text-sm text-muted">{tot ? `${brl(tot)} em aberto` : 'sem fatura em aberto'}</span>
              <button aria-label={`Editar ${c.name}`} className="rounded-lg p-2 hover:bg-line/50" onClick={() => { setEditing(c); reset({ name: c.name, closing_day: c.closing_day, due_day: c.due_day, color: c.color }) }}><Pencil size={15} /></button>
              <button aria-label={`Excluir ${c.name}`} className="rounded-lg p-2 text-exp hover:bg-line/50" onClick={() => del(c)}><Trash2 size={15} /></button></li>)
          })}</ul></section>)}
      {invoices.length > 0 && <section className="card"><h2 className="font-display text-lg font-bold">Faturas em aberto</h2><ul className="divide-y divide-line">{invoices.map((i) => <InvoiceRow key={i.key} inv={i} />)}</ul></section>}
    </div>
  )
}
