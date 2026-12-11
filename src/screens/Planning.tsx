'use client'

import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '../components/ui'
import { useData } from '../hooks/useData'
import Projection from '../components/planning/Projection'
import Fixed from '../components/planning/Fixed'
import Cards from '../components/planning/Cards'

const tabs = [{ id: 'projecao', label: 'Projeção' }, { id: 'fixos', label: 'Fixos' }, { id: 'cartoes', label: 'Cartões' }] as const

export default function Planning() {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('projecao')
  const { planStatus, ensureOccurrences } = useData()
  const ran = useRef(false)
  // Mantém sempre 12 meses de contas fixas à frente (não duplica: há índice único por regra e data).
  useEffect(() => { if (planStatus === 'ok' && !ran.current) { ran.current = true; ensureOccurrences().catch(() => {}) } }, [planStatus, ensureOccurrences])
  return (
    <>
      <PageHeader title="Planejamento" />
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-line/50 p-1 sm:w-96" role="tablist">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-lg py-2 text-sm font-medium ${tab === t.id ? 'bg-surface shadow-sm' : 'text-muted'}`}>{t.label}</button>)}
      </div>
      {tab === 'projecao' && <Projection />}
      {tab === 'fixos' && <Fixed />}
      {tab === 'cartoes' && <Cards />}
    </>
  )
}
