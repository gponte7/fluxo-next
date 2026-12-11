'use client'

import { useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useData } from '../../hooks/useData'
import { useUI } from '../../hooks/useUI'
import { CurrencyInput } from '../TransactionModal'
import { ErrorBox, Skeleton } from '../ui'
import { ruleSchema, type RuleForm } from '../../schemas'
import { todayISO } from '../../utils/plan'
import { brl, fmtDate, friendly } from '../../utils/format'
import type { Rule } from '../../types'

const blank = (type: 'entrada' | 'saida'): RuleForm => ({ type, description: '', amount: 0, category_id: '', day_of_month: 5, start_date: todayISO(), end_date: '' })

function RuleFormCard({ initial, id, onDone }: { initial: RuleForm; id?: string; onDone: () => void }) {
  const { cats, saveRule } = useData()
  const { toast } = useUI()
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<RuleForm>({ resolver: zodResolver(ruleSchema), defaultValues: initial })
  const list = cats.filter((c) => c.type === initial.type)
  const submit = handleSubmit(async (v) => { try { await saveRule(v, id); toast(id ? 'Conta fixa atualizada.' : 'Conta fixa criada. Os próximos 12 meses já estão previstos.'); onDone() } catch (e) { toast(friendly(e), 'erro') } })
  return (
    <form onSubmit={submit} className="card mb-4 space-y-3" noValidate>
      <h3 className="font-display text-lg font-bold">{id ? 'Editar' : 'Nova'} {initial.type === 'entrada' ? 'entrada fixa' : 'saída fixa'}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="rd">Nome</label><input id="rd" className="input" placeholder={initial.type === 'entrada' ? 'Ex.: Salário' : 'Ex.: Aluguel'} {...register('description')} />{errors.description && <p className="err">{errors.description.message}</p>}</div>
        <div><label className="label">Valor</label><Controller control={control} name="amount" render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} />{errors.amount && <p className="err">{errors.amount.message}</p>}</div>
        <div><label className="label" htmlFor="rc">Categoria</label><select id="rc" className="input" {...register('category_id')}><option value="">Selecione…</option>{list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{errors.category_id && <p className="err">{errors.category_id.message}</p>}</div>
        <div><label className="label" htmlFor="rday">Dia do mês</label><input id="rday" type="number" min={1} max={31} className="input" {...register('day_of_month', { valueAsNumber: true })} />{errors.day_of_month && <p className="err">{errors.day_of_month.message}</p>}</div>
        <div><label className="label" htmlFor="rs">Começa em</label><input id="rs" type="date" className="input" {...register('start_date')} />{errors.start_date && <p className="err">{errors.start_date.message}</p>}</div>
        <div><label className="label" htmlFor="re">Termina em (opcional)</label><input id="re" type="date" className="input" {...register('end_date')} /></div>
      </div>
      <p className="text-xs text-muted">Em meses mais curtos, o dia 31 vira o último dia do mês. {id && 'Ao salvar, os previstos de hoje em diante são refeitos; o que já foi pago não muda.'}</p>
      <div className="flex gap-2"><button className="btn-primary" disabled={isSubmitting}>Salvar</button><button type="button" className="btn-ghost" onClick={onDone}>Cancelar</button></div>
    </form>
  )
}

export default function Fixed() {
  const { rules, cats, removeRule, planStatus, reloadPlan } = useData()
  const { toast } = useUI()
  const [form, setForm] = useState<{ initial: RuleForm; id?: string } | null>(null)
  const catName = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats])
  const edit = (r: Rule) => setForm({ id: r.id, initial: { type: r.type, description: r.description, amount: r.amount, category_id: r.category_id, day_of_month: r.day_of_month, start_date: r.start_date, end_date: r.end_date ?? '' } })
  const del = async (r: Rule) => {
    if (!window.confirm(`Excluir "${r.description}"? Os lançamentos previstos dela serão removidos; o que já foi pago continua no histórico.`)) return
    try { await removeRule(r.id); toast('Conta fixa excluída.') } catch (e) { toast(friendly(e), 'erro') }
  }
  if (planStatus === 'error') return <ErrorBox onRetry={reloadPlan} />
  if (planStatus === 'loading') return <Skeleton className="h-48" />
  const col = (type: 'entrada' | 'saida', title: string) => {
    const items = rules.filter((r) => r.type === type)
    return (
      <section className="card">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-display text-lg font-bold">{title}</h2><button className="btn-ghost !py-1.5 text-xs" onClick={() => setForm({ initial: blank(type) })}><Plus size={14} />Adicionar</button></div>
        {!items.length ? <p className="py-4 text-sm text-muted">{type === 'entrada' ? 'Cadastre seu salário e outras entradas que se repetem.' : 'Cadastre aluguel, internet, assinaturas e outras contas que se repetem.'}</p> : (
          <ul className="divide-y divide-line">{items.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{r.description}</p><p className="text-xs text-muted">Todo dia {r.day_of_month} · {catName.get(r.category_id)}{r.end_date ? ` · até ${fmtDate(r.end_date)}` : ''}</p></div>
              <span className={`num text-sm font-semibold ${type === 'entrada' ? 'text-inc' : 'text-exp'}`}>{brl(r.amount)}</span>
              <button aria-label={`Editar ${r.description}`} className="rounded-lg p-2 hover:bg-line/50" onClick={() => edit(r)}><Pencil size={15} /></button>
              <button aria-label={`Excluir ${r.description}`} className="rounded-lg p-2 text-exp hover:bg-line/50" onClick={() => del(r)}><Trash2 size={15} /></button></li>))}</ul>)}
      </section>
    )
  }
  return (
    <>
      {form && <RuleFormCard key={form.id ?? form.initial.type} {...form} onDone={() => setForm(null)} />}
      <div className="grid gap-4 md:grid-cols-2">{col('entrada', 'Entradas fixas')}{col('saida', 'Saídas fixas')}</div>
    </>
  )
}
