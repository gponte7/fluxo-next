'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import type { AccountSettings, Card, Category, Rule, Tx } from '../types'
import type { CardForm, CategoryForm, RuleForm, TxForm } from '../schemas'
import { addMonthsISO, invoiceDue, occurrences, splitInstallments, todayISO } from '../utils/plan'

type Status = 'loading' | 'ok' | 'error'
interface YearState { status: Status; txs: Tx[] }
export interface ImportRow { type: 'entrada' | 'saida'; amount: number; category_id: string; date: string; description: string; external_id: string }
interface DataCtx {
  cats: Category[]; catsStatus: Status; years: Record<number, YearState>
  rules: Rule[]; cards: Card[]; settings: AccountSettings | null; planStatus: Status
  ensureYear: (y: number, force?: boolean) => void
  saveTx: (v: TxForm, id?: string) => Promise<void>
  removeTx: (id: string) => Promise<void>
  removeMany: (ids: string[]) => Promise<number>
  removeAll: (scope: 'all' | 'import') => Promise<number>
  markPaid: (ids: string[]) => Promise<void>
  payInvoice: (cardId: string, due: string) => Promise<number>
  saveCat: (v: CategoryForm, id?: string) => Promise<void>; removeCat: (id: string) => Promise<void>
  saveRule: (v: RuleForm, id?: string) => Promise<void>; removeRule: (id: string) => Promise<void>; ensureOccurrences: () => Promise<void>
  saveCard: (v: CardForm, id?: string) => Promise<void>; removeCard: (id: string) => Promise<void>
  saveSettings: (balance: number, date: string) => Promise<void>
  importTxs: (rows: ImportRow[]) => Promise<number>
  reloadCats: () => void; reloadPlan: () => void
}
const Ctx = createContext<DataCtx>(null!)
const norm = (r: Tx): Tx => ({ ...r, amount: Number(r.amount) })
const order = (a: Tx, b: Tx) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [cats, setCats] = useState<Category[]>([])
  const [catsStatus, setCatsStatus] = useState<Status>('loading')
  const [years, setYears] = useState<Record<number, YearState>>({})
  const [rules, setRules] = useState<Rule[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [settings, setSettings] = useState<AccountSettings | null>(null)
  const [planStatus, setPlanStatus] = useState<Status>('loading')
  const requested = useRef(new Set<number>()) // anos já pedidos ao servidor
  const seq = useRef<Record<number, number>>({}) // descarta respostas antigas (evita "ressuscitar" itens excluídos)

  const reloadCats = useCallback(async () => {
    if (!user) return
    setCatsStatus('loading')
    const { data, error } = await supabase.from('categories').select('*').order('name')
    if (error) return setCatsStatus('error')
    setCats((data ?? []) as Category[]); setCatsStatus('ok')
  }, [user])

  const reloadPlan = useCallback(async () => {
    if (!user) return
    setPlanStatus('loading')
    const [r, c, s] = await Promise.all([
      supabase.from('recurring_rules').select('*').order('created_at'),
      supabase.from('credit_cards').select('*').order('name'),
      supabase.from('account_settings').select('*').maybeSingle(),
    ])
    if (r.error || c.error || s.error) return setPlanStatus('error')
    setRules(((r.data ?? []) as Rule[]).map((x) => ({ ...x, amount: Number(x.amount) })))
    setCards((c.data ?? []) as Card[])
    setSettings(s.data ? { ...(s.data as AccountSettings), opening_balance: Number((s.data as AccountSettings).opening_balance) } : null)
    setPlanStatus('ok')
  }, [user])

  const load = useCallback(async (y: number, silent = false) => {
    if (!user) return
    const id = (seq.current[y] = (seq.current[y] ?? 0) + 1)
    if (!silent) setYears((s) => ({ ...s, [y]: { status: 'loading', txs: s[y]?.txs ?? [] } }))
    // O Supabase limita cada resposta a 1000 linhas (.limit() não aumenta isso): busca em páginas até acabar.
    const all: Tx[] = []
    let error: { message: string } | null = null
    for (let from = 0; ; from += 1000) {
      const res = await supabase.from('transactions').select('*')
        .gte('date', `${y}-01-01`).lte('date', `${y}-12-31`)
        .order('date', { ascending: false }).order('created_at', { ascending: false }).order('id')
        .range(from, from + 999)
      if (res.error) { error = res.error; break }
      all.push(...(res.data as Tx[]))
      if (res.data.length < 1000) break
    }
    if (seq.current[y] !== id) return // chegou uma resposta mais nova
    if (error) { if (!silent) setYears((s) => ({ ...s, [y]: { status: 'error', txs: [] } })); return }
    setYears((s) => ({ ...s, [y]: { status: 'ok', txs: all.map(norm) } }))
  }, [user])

  useEffect(() => { setYears({}); setCats([]); setRules([]); setCards([]); setSettings(null); requested.current.clear(); reloadCats(); reloadPlan() }, [user?.id, reloadCats, reloadPlan])

  const ensureYear = useCallback((y: number, force = false) => {
    if (!force && requested.current.has(y)) return
    requested.current.add(y); load(y, false)
  }, [load])
  // Reconfere com o servidor todos os anos já carregados, sem piscar a tela.
  const resync = useCallback(() => { requested.current.forEach((y) => load(y, true)) }, [load])

  const dropLocal = (pred: (t: Tx) => boolean) =>
    setYears((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, txs: v.txs.filter((t) => !pred(t)) }])))
  const patchLocal = (ids: Set<string>, patch: Partial<Tx>) =>
    setYears((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, txs: v.txs.map((t) => (ids.has(t.id) ? { ...t, ...patch } : t)) }])))
  const place = (tx: Tx) => setYears((s) => {
    const n: Record<number, YearState> = {}
    for (const k of Object.keys(s)) n[+k] = { ...s[+k], txs: s[+k].txs.filter((t) => t.id !== tx.id) }
    const y = +tx.date.slice(0, 4)
    if (n[y]?.status === 'ok') n[y] = { ...n[y], txs: [tx, ...n[y].txs].sort(order) }
    return n
  })

  const saveTx = async (v: TxForm, id?: string) => {
    if (!user) throw new Error('Sessão expirada.')
    const type = v.kind === 'entrada' ? 'entrada' : 'saida'
    const base = { user_id: user.id, type, category_id: v.category_id, description: v.description || null, note: v.note || null }
    if (v.kind === 'credito' && !id) { // compra no crédito: uma linha por parcela, cada uma na fatura do seu mês
      const card = cards.find((c) => c.id === v.card_id)
      if (!card) throw new Error('Cartão não encontrado.')
      const n = v.installments ?? 1, group = crypto.randomUUID()
      const rows = splitInstallments(v.amount, n).map((amount, i) => ({
        ...base, amount, date: invoiceDue(v.date, card.closing_day, card.due_day, i), purchase_date: v.date, card_id: card.id, status: 'previsto',
        installment_no: n > 1 ? i + 1 : null, installments_total: n > 1 ? n : null, group_id: group,
      }))
      const { data, error } = await supabase.from('transactions').insert(rows).select()
      if (error) throw error
      ;(data as Tx[]).forEach((t) => place(norm(t)))
      return
    }
    const row = { ...base, amount: v.amount, date: v.date, ...(v.kind === 'credito' ? {} : { status: v.planned ? 'previsto' : 'pago' }) }
    const q = id ? supabase.from('transactions').update(row).eq('id', id) : supabase.from('transactions').insert(row)
    const { data, error } = await q.select().single()
    if (error) throw error
    place(norm(data as Tx))
  }

  // Exclui e CONFIRMA que o banco removeu mesmo (sem isso, uma permissão faltando falharia em silêncio).
  const removeMany = async (ids: string[]) => {
    let n = 0
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50)
      const { data, error } = await supabase.from('transactions').delete().in('id', chunk).select('id')
      if (error) throw error
      n += data?.length ?? 0
      dropLocal((t) => (data ?? []).some((d) => d.id === t.id))
    }
    if (n === 0 && ids.length > 0) throw new Error('Nada foi excluído. Verifique as políticas de exclusão (RLS) no Supabase.')
    resync()
    return n
  }
  const removeTx = async (id: string) => { await removeMany([id]) }
  const removeAll = async (scope: 'all' | 'import') => {
    if (!user) throw new Error('Sessão expirada.')
    let q = supabase.from('transactions').delete({ count: 'exact' }).eq('user_id', user.id)
    if (scope === 'import') q = q.eq('source', 'import')
    const { error, count } = await q
    if (error) throw error
    dropLocal((t) => scope === 'all' || t.source === 'import')
    resync()
    return count ?? 0
  }

  const markPaid = async (ids: string[]) => {
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50)
      const { data, error } = await supabase.from('transactions').update({ status: 'pago' }).in('id', chunk).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('Nada foi atualizado. Tente de novo.')
      patchLocal(new Set(data.map((d) => d.id as string)), { status: 'pago' })
    }
    resync()
  }
  const payInvoice = async (cardId: string, due: string) => {
    const { data, error } = await supabase.from('transactions').update({ status: 'pago' }).eq('card_id', cardId).eq('date', due).eq('status', 'previsto').select('id')
    if (error) throw error
    if (!data?.length) throw new Error('Nenhuma compra em aberto nesta fatura.')
    patchLocal(new Set(data.map((d) => d.id as string)), { status: 'pago' })
    resync()
    return data.length
  }

  // ---- contas fixas: gera os próximos 12 meses como "previsto" ----
  const generate = useCallback(async (list: Rule[]) => {
    if (!user || !list.length) return 0
    const from = todayISO(), to = addMonthsISO(from, 12)
    const rows = list.flatMap((r) => occurrences(r, from, to).map((date) => ({
      user_id: user.id, type: r.type, amount: r.amount, category_id: r.category_id, description: r.description, date, status: 'previsto', rule_id: r.id,
    })))
    let n = 0
    for (let i = 0; i < rows.length; i += 300) {
      const { data, error } = await supabase.from('transactions').upsert(rows.slice(i, i + 300), { onConflict: 'rule_id,date', ignoreDuplicates: true }).select('id')
      if (error) throw error
      n += data?.length ?? 0
    }
    if (n > 0) resync()
    return n
  }, [user, resync])
  const ensureOccurrences = useCallback(async () => { await generate(rules) }, [generate, rules])

  const saveRule = async (v: RuleForm, id?: string) => {
    if (!user) throw new Error('Sessão expirada.')
    const row = { user_id: user.id, type: v.type, amount: v.amount, category_id: v.category_id, description: v.description, day_of_month: v.day_of_month, start_date: v.start_date, end_date: v.end_date || null }
    const q = id ? supabase.from('recurring_rules').update(row).eq('id', id) : supabase.from('recurring_rules').insert(row)
    const { data, error } = await q.select().single()
    if (error) throw error
    const rule = { ...(data as Rule), amount: Number((data as Rule).amount) }
    if (id) { // "este e os próximos": refaz só os previstos de hoje em diante; o que já foi pago fica como está
      const { error: e2 } = await supabase.from('transactions').delete().eq('rule_id', id).eq('status', 'previsto').gte('date', todayISO())
      if (e2) throw e2
    }
    setRules((r) => [...r.filter((x) => x.id !== rule.id), rule])
    await generate([rule]); resync()
  }
  const removeRule = async (id: string) => {
    const { error: e1 } = await supabase.from('transactions').delete().eq('rule_id', id).eq('status', 'previsto')
    if (e1) throw e1
    const { error } = await supabase.from('recurring_rules').delete().eq('id', id)
    if (error) throw error
    setRules((r) => r.filter((x) => x.id !== id)); resync()
  }

  const saveCard = async (v: CardForm, id?: string) => {
    if (!user) throw new Error('Sessão expirada.')
    const q = id ? supabase.from('credit_cards').update(v).eq('id', id) : supabase.from('credit_cards').insert({ ...v, user_id: user.id })
    const { data, error } = await q.select().single()
    if (error) throw error
    setCards((c) => [...c.filter((x) => x.id !== id), data as Card].sort((a, b) => a.name.localeCompare(b.name)))
  }
  const removeCard = async (id: string) => {
    const { error } = await supabase.from('credit_cards').delete().eq('id', id)
    if (error) throw error
    setCards((c) => c.filter((x) => x.id !== id))
  }
  const saveSettings = async (balance: number, date: string) => {
    if (!user) throw new Error('Sessão expirada.')
    const { data, error } = await supabase.from('account_settings').upsert({ user_id: user.id, opening_balance: balance, opening_date: date, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }).select().single()
    if (error) throw error
    setSettings({ ...(data as AccountSettings), opening_balance: Number((data as AccountSettings).opening_balance) })
  }

  const saveCat = async (v: CategoryForm, id?: string) => {
    if (!user) throw new Error('Sessão expirada.')
    const q = id ? supabase.from('categories').update({ name: v.name, color: v.color }).eq('id', id) : supabase.from('categories').insert({ ...v, user_id: user.id })
    const { data, error } = await q.select().single()
    if (error) throw error
    setCats((c) => [...c.filter((x) => x.id !== id), data as Category].sort((a, b) => a.name.localeCompare(b.name)))
  }
  const removeCat = async (id: string) => {
    const { error } = await supabase.from('categories').delete().eq('id', id)
    if (error) throw error
    setCats((c) => c.filter((x) => x.id !== id))
  }
  const importTxs = async (rows: ImportRow[]) => {
    if (!user) throw new Error('Sessão expirada.')
    let n = 0
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300).map((r) => ({ ...r, description: r.description.slice(0, 80), user_id: user.id, source: 'import' }))
      const { data, error } = await supabase.from('transactions').upsert(chunk, { onConflict: 'user_id,external_id', ignoreDuplicates: true }).select('id')
      if (error) throw error
      n += data?.length ?? 0
    }
    new Set(rows.map((r) => +r.date.slice(0, 4))).forEach((y) => { if (requested.current.has(y)) load(y, true) })
    return n
  }
  return <Ctx.Provider value={{ cats, catsStatus, years, rules, cards, settings, planStatus, ensureYear, saveTx, removeTx, removeMany, removeAll, markPaid, payInvoice, saveCat, removeCat, saveRule, removeRule, ensureOccurrences, saveCard, removeCard, saveSettings, importTxs, reloadCats, reloadPlan }}>{children}</Ctx.Provider>
}
export const useData = () => useContext(Ctx)

const EMPTY: Tx[] = []
/** Telas existentes continuam vendo só o que foi pago (`txs`); o que é previsto vem separado em `planned`. */
export function useYear(y: number) {
  const { years, ensureYear } = useData()
  const st = years[y]
  useEffect(() => { ensureYear(y) }, [y, ensureYear])
  const txs = useMemo(() => (st ? st.txs.filter((t) => t.status === 'pago') : EMPTY), [st])
  const planned = useMemo(() => (st ? st.txs.filter((t) => t.status === 'previsto') : EMPTY), [st])
  return { txs, planned, status: (st?.status ?? 'loading') as Status, retry: () => ensureYear(y, true) }
}
