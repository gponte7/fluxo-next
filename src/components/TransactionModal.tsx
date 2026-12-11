'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X } from 'lucide-react'
import { txSchema, type TxForm } from '../schemas'
import { useData } from '../hooks/useData'
import { useUI } from '../hooks/useUI'
import { brl, fmtDate, friendly, todayISO } from '../utils/format'
import { invoiceDue, splitInstallments } from '../utils/plan'

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export function CurrencyInput({ value, onChange, label = 'Valor' }: { value: number; onChange: (n: number) => void; label?: string }) {
  return <input inputMode="numeric" className="input num text-lg" value={fmt.format(value || 0)} aria-label={label}
    onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '') || 0) / 100)} />
}

const blank: TxForm = { kind: 'saida', amount: 0, date: todayISO(), category_id: '', description: '', note: '', planned: false, card_id: '', installments: 1 }

export default function TransactionModal() {
  const { editing, close, toast } = useUI()
  const { cats, cards, saveTx } = useData()
  const [busy, setBusy] = useState(false)
  const open = editing !== undefined
  const isEdit = !!editing
  const editingCredit = !!editing?.card_id
  const { register, handleSubmit, control, watch, setValue, reset, formState: { errors } } = useForm<TxForm>({ resolver: zodResolver(txSchema), defaultValues: blank })
  const kind = watch('kind'), date = watch('date'), amount = watch('amount'), cardId = watch('card_id'), n = watch('installments') ?? 1
  const list = useMemo(() => cats.filter((c) => c.type === (kind === 'entrada' ? 'entrada' : 'saida')), [cats, kind])
  const card = cards.find((c) => c.id === cardId)
  const preview = useMemo(() => {
    if (kind !== 'credito' || isEdit || !card || !amount || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
    const parts = splitInstallments(amount, Math.max(1, Math.min(60, n || 1)))
    return `${parts.length > 1 ? `${parts.length}x de ${brl(parts[parts.length - 1])} · ` : ''}1ª fatura vence em ${fmtDate(invoiceDue(date, card.closing_day, card.due_day))}`
  }, [kind, isEdit, card, amount, date, n])

  useEffect(() => {
    if (!open) return
    reset(editing ? {
      kind: editing.card_id ? 'credito' : editing.type, amount: editing.amount, date: editing.date, category_id: editing.category_id,
      description: editing.description ?? '', note: editing.note ?? '', planned: editing.status === 'previsto', card_id: editing.card_id ?? '', installments: editing.installments_total ?? 1,
    } : { ...blank, date: todayISO() })
  }, [open, editing, reset])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    if (open) window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])
  if (!open) return null

  const pick = (k: TxForm['kind']) => { setValue('kind', k); setValue('category_id', ''); if (k === 'credito') setValue('planned', true) }
  const submit = handleSubmit(async (v) => {
    setBusy(true)
    try { await saveTx(v, editing?.id); toast(isEdit ? 'Movimentação atualizada.' : v.kind === 'credito' ? 'Compra no crédito registrada.' : v.planned ? 'Lançamento previsto salvo.' : 'Movimentação salva.'); close() }
    catch (e) { toast(friendly(e), 'erro') } finally { setBusy(false) }
  })
  const kinds: { k: TxForm['kind']; label: string; on: string }[] = [
    { k: 'entrada', label: 'Entrada', on: 'bg-inc text-surface' }, { k: 'saida', label: 'Saída', on: 'bg-exp text-surface' }, { k: 'credito', label: 'Crédito', on: 'bg-brand text-surface' },
  ]
  const shown = isEdit ? kinds.filter((x) => (editingCredit ? x.k === 'credito' : x.k !== 'credito')) : kinds
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Movimentação" className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{isEdit ? 'Editar movimentação' : 'Nova movimentação'}</h2>
          <button type="button" onClick={close} aria-label="Fechar" className="rounded-lg p-1 hover:bg-line/50"><X /></button>
        </div>
        <div className={`mb-4 grid gap-2 rounded-xl bg-line/50 p-1 ${shown.length === 3 ? 'grid-cols-3' : shown.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {shown.map(({ k, label, on }) => <button key={k} type="button" onClick={() => !editingCredit && pick(k)} className={`rounded-lg py-2 text-sm font-semibold ${kind === k ? on : 'text-muted'}`}>{label}</button>)}
        </div>
        <div className="space-y-4">
          <div><label className="label">{kind === 'credito' && !isEdit && (n ?? 1) > 1 ? 'Valor total da compra' : 'Valor'}</label><Controller control={control} name="amount" render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} />{errors.amount && <p className="err">{errors.amount.message}</p>}</div>
          {kind === 'credito' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="card">Cartão</label>
                <select id="card" className="input" disabled={editingCredit} {...register('card_id')}><option value="">Selecione…</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                {errors.card_id && <p className="err">{errors.card_id.message}</p>}
                {!cards.length && <p className="mt-1 text-xs text-muted">Nenhum cartão ainda. <Link href="/planejamento" onClick={close} className="text-brand underline">Cadastre em Planejamento</Link>.</p>}</div>
              {!isEdit && <div><label className="label" htmlFor="parc">Parcelas</label><input id="parc" type="number" min={1} max={60} className="input" {...register('installments', { valueAsNumber: true })} />{errors.installments && <p className="err">{errors.installments.message}</p>}</div>}
            </div>
          )}
          {preview && <p className="rounded-xl bg-brand/10 px-3 py-2 text-sm text-brand">{preview}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="data">{kind === 'credito' ? (isEdit ? 'Vencimento da fatura' : 'Data da compra') : 'Data'}</label><input id="data" type="date" className="input" {...register('date')} />{errors.date && <p className="err">{errors.date.message}</p>}</div>
            <div><label className="label" htmlFor="cat">Categoria</label>
              <select id="cat" className="input" {...register('category_id')}><option value="">Selecione…</option>{list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              {errors.category_id && <p className="err">{errors.category_id.message}</p>}</div>
          </div>
          <div><label className="label" htmlFor="desc">Título (opcional)</label><input id="desc" className="input" placeholder="Ex.: Almoço" {...register('description')} />{errors.description && <p className="err">{errors.description.message}</p>}</div>
          <div><label className="label" htmlFor="obs">Observação (opcional)</label><textarea id="obs" rows={2} className="input" {...register('note')} />{errors.note && <p className="err">{errors.note.message}</p>}</div>
          {kind !== 'credito' && (
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" {...register('planned')} /><span>Ainda não aconteceu (previsto)<span className="block text-xs text-muted">Entra no Planejamento e só vira saldo quando você marcar como pago.</span></span></label>
          )}
          {kind === 'credito' && !isEdit && <p className="text-xs text-muted">A compra não reduz seu saldo agora: ela entra na fatura e o valor sai da conta quando você marcar a fatura como paga.</p>}
        </div>
        <div className="mt-6 flex gap-2"><button type="button" className="btn-ghost flex-1" onClick={close}>Cancelar</button><button className="btn-primary flex-1" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </div>
  )
}
