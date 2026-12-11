import type { AccountSettings, Card, Rule, Tx } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate()
const iso = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(Math.min(d, lastDay(y, m0)))}`
export const signed = (t: { type: string; amount: number }) => (t.type === 'entrada' ? t.amount : -t.amount)
export const todayISO = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()) }

/** Vencimento da fatura em que uma compra cai. `offset` avança as parcelas (0 = 1ª parcela). */
export function invoiceDue(purchase: string, closing: number, due: number, offset = 0): string {
  const [y, m, d] = purchase.split('-').map(Number)
  const closeIdx = y * 12 + (m - 1) + (d > closing ? 1 : 0) + offset // compra depois do fechamento vai para a fatura seguinte
  const dueIdx = closeIdx + (due > closing ? 0 : 1) // vence no mesmo mês do fechamento, ou no seguinte
  return iso(Math.floor(dueIdx / 12), dueIdx % 12, due)
}
/** Divide o total em parcelas; o resto de centavos vai para a primeira. */
export function splitInstallments(total: number, n: number): number[] {
  const cents = Math.round(total * 100), base = Math.floor(cents / n), rest = cents - base * n
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + rest : base) / 100)
}
/** Datas em que uma conta fixa acontece entre `from` e `to` (inclusive), respeitando início e fim. */
export function occurrences(rule: Pick<Rule, 'day_of_month' | 'start_date' | 'end_date'>, from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.split('-').map(Number); m -= 1
  const [ty, tm] = to.split('-').map(Number)
  while (y * 12 + m <= ty * 12 + (tm - 1)) {
    const d = iso(y, m, rule.day_of_month)
    if (d >= from && d <= to && d >= rule.start_date && (!rule.end_date || d <= rule.end_date)) out.push(d)
    m += 1; if (m > 11) { m = 0; y += 1 }
  }
  return out
}
export const addMonthsISO = (dateISO: string, months: number) => {
  const [y, m, d] = dateISO.split('-').map(Number); const idx = y * 12 + (m - 1) + months
  return iso(Math.floor(idx / 12), idx % 12, d)
}

/** Saldo projetado ao fim de `upto`: saldo informado + o que já foi pago + o que está previsto até a data. */
export function balanceAt(all: Tx[], s: AccountSettings | null, upto: string): number {
  let b = s?.opening_balance ?? 0
  for (const t of all) {
    if (t.status === 'pago') { if (!s || t.date > s.opening_date) b += signed(t) }
    else if (t.date <= upto) b += signed(t)
  }
  return b
}
export function monthProjection(all: Tx[], s: AccountSettings | null, year: number, m0: number) {
  const first = iso(year, m0, 1), last = iso(year, m0, 31)
  const before = new Date(year, m0, 0); const prev = iso(before.getFullYear(), before.getMonth(), before.getDate())
  const start = balanceAt(all, s, prev)
  const items = all.filter((t) => t.status === 'previsto' && t.date >= first && t.date <= last).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
  const entradas = items.filter((t) => t.type === 'entrada').reduce((a, t) => a + t.amount, 0)
  const saidas = items.filter((t) => t.type === 'saida').reduce((a, t) => a + t.amount, 0)
  const cartao = items.filter((t) => t.card_id).reduce((a, t) => a + t.amount, 0)
  let run = start, min = start, negFrom: string | null = start < 0 ? first : null
  for (const t of items) { run += signed(t); if (run < min) min = run; if (run < 0 && !negFrom) negFrom = t.date }
  return { start, end: start + entradas - saidas, entradas, saidas, cartao, items, min, negFrom }
}

export interface Invoice { key: string; card: Card | undefined; cardId: string; due: string; total: number; items: Tx[] }
export function groupInvoices(items: Tx[], cards: Card[]): Invoice[] {
  const m = new Map<string, Invoice>()
  for (const t of items) {
    if (!t.card_id) continue
    const key = `${t.card_id}|${t.date}`
    const inv = m.get(key) ?? { key, card: cards.find((c) => c.id === t.card_id), cardId: t.card_id, due: t.date, total: 0, items: [] }
    inv.total += t.amount; inv.items.push(t); m.set(key, inv)
  }
  return [...m.values()].sort((a, b) => a.due.localeCompare(b.due))
}
