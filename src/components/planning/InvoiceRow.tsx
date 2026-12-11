'use client'

import { useState } from 'react'
import { ChevronDown, CreditCard } from 'lucide-react'
import { useData } from '../../hooks/useData'
import { useUI } from '../../hooks/useUI'
import { brl, fmtDate, friendly } from '../../utils/format'
import type { Invoice } from '../../utils/plan'
import { todayISO } from '../../utils/plan'

export default function InvoiceRow({ inv }: { inv: Invoice }) {
  const { payInvoice, cats } = useData()
  const { toast, newTx } = useUI()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const late = inv.due < todayISO()
  const pay = async () => {
    if (!window.confirm(`Marcar a fatura ${inv.card?.name ?? ''} de ${brl(inv.total)} (vence ${fmtDate(inv.due)}) como paga? O valor passa a sair do seu saldo.`)) return
    setBusy(true)
    try { const n = await payInvoice(inv.cardId, inv.due); toast(`Fatura paga (${n} compras).`) } catch (e) { toast(friendly(e), 'erro') } finally { setBusy(false) }
  }
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `${inv.card?.color ?? '#475569'}22`, color: inv.card?.color }}><CreditCard size={18} /></span>
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <p className="truncate text-sm font-semibold">Fatura {inv.card?.name ?? 'cartão'} {late && <span className="ml-1 rounded-full bg-exp/15 px-2 py-0.5 text-xs text-exp">vencida</span>}</p>
          <p className="text-xs text-muted">Vence {fmtDate(inv.due)} · {inv.items.length} {inv.items.length === 1 ? 'compra' : 'compras'} <ChevronDown size={12} className={`inline transition ${open ? 'rotate-180' : ''}`} /></p>
        </button>
        <span className="num text-sm font-semibold text-exp">- {brl(inv.total)}</span>
        <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={busy} onClick={pay}>Pagar</button>
      </div>
      {open && (
        <ul className="ml-12 mt-2 space-y-1 text-sm">
          {inv.items.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2">
              <button className="min-w-0 truncate text-left hover:underline" onClick={() => newTx(t)}>{t.description || cats.find((c) => c.id === t.category_id)?.name}{t.installment_no ? ` (${t.installment_no}/${t.installments_total})` : ''}<span className="text-muted"> · {t.purchase_date ? fmtDate(t.purchase_date) : ''}</span></button>
              <span className="num shrink-0 text-muted">{brl(t.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
