export type TxType = 'entrada' | 'saida'
export type TxStatus = 'pago' | 'previsto'
export interface Category { id: string; user_id: string; name: string; type: TxType; color: string; created_at: string }
export interface Tx {
  id: string; user_id: string; type: TxType; amount: number; category_id: string
  description: string | null; note: string | null; date: string; external_id: string | null; source: string
  status: TxStatus; card_id: string | null; rule_id: string | null
  installment_no: number | null; installments_total: number | null; purchase_date: string | null; group_id: string | null
  created_at: string; updated_at: string
}
export interface Rule { id: string; user_id: string; type: TxType; amount: number; category_id: string; description: string; day_of_month: number; start_date: string; end_date: string | null; created_at: string }
export interface Card { id: string; user_id: string; name: string; closing_day: number; due_day: number; color: string; created_at: string }
export interface AccountSettings { user_id: string; opening_balance: number; opening_date: string }
