'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Wallet } from 'lucide-react'
import { newPasswordSchema, loginSchema, recoverSchema, signupSchema } from '../schemas'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { friendly } from '../utils/format'

type Mode = 'login' | 'signup' | 'recover'
const copy = {
  login: { title: 'Entrar', btn: 'Entrar', schema: loginSchema },
  signup: { title: 'Criar conta', btn: 'Criar conta', schema: signupSchema },
  recover: { title: 'Recuperar senha', btn: 'Enviar link', schema: recoverSchema },
}
function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm !p-6">
        <div className="mb-6 flex items-center gap-2 font-display text-xl font-bold"><Wallet className="text-brand" />Fluxo</div>
        <h1 className="mb-4 text-lg font-semibold">{title}</h1>{children}
      </div>
    </div>
  )
}
export function AuthPage({ mode, linkError }: { mode: Mode; linkError?: boolean }) {
  const router = useRouter()
  const nav = (p: string) => { router.replace(p); router.refresh() }
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(linkError ? { ok: false, text: 'Link inválido ou expirado. Peça um novo.' } : null)
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const c = copy[mode]
  const { register, handleSubmit, formState: { errors } } = useForm<Record<string, string>>({ resolver: zodResolver(c.schema) as never })
  const onSubmit = handleSubmit(async (v) => {
    setBusy(true); setMsg(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password })
        if (error) throw error
        nav('/')
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.name }, emailRedirectTo: `${window.location.origin}/auth/callback` } })
        if (error) throw error
        if (!data.session) setMsg({ ok: true, text: 'Conta criada! Confirme seu e-mail para entrar.' }); else nav('/')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(v.email, { redirectTo: `${window.location.origin}/auth/callback?next=/redefinir-senha` })
        if (error) throw error
        setMsg({ ok: true, text: 'Se o e-mail existir, enviamos um link para redefinir a senha.' })
      }
    } catch (e) { setMsg({ ok: false, text: friendly(e) }) } finally { setBusy(false) }
  })
  const field = (name: string, label: string, type = 'text', auto?: string, passwordField = false) => {
    const isPasswordVisible = name === 'confirmPassword' ? showConfirmPassword : showPassword
    const inputType = passwordField ? (isPasswordVisible ? 'text' : 'password') : type
    const toggleVisibility = name === 'confirmPassword'
      ? () => setShowConfirmPassword((visible) => !visible)
      : () => setShowPassword((visible) => !visible)

    return (
      <div>
        <label className="label" htmlFor={name}>{label}</label>
        <div className="relative">
          <input
            id={name}
            type={inputType}
            autoComplete={auto}
            className={`input ${passwordField ? 'pr-11' : ''}`}
            {...register(name)}
          />
          {passwordField && (
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              onClick={toggleVisibility}
              aria-label={isPasswordVisible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
              aria-pressed={isPasswordVisible}
            >
              {isPasswordVisible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          )}
        </div>
        {errors[name] && <p className="err">{String(errors[name]?.message)}</p>}
      </div>
    )
  }
  return (
    <Shell title={c.title}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {mode === 'signup' && field('name', 'Nome', 'text', 'name')}
        {field('email', 'E-mail', 'email', 'email')}
        {mode === 'signup' && field('confirmEmail', 'Confirme o e-mail', 'email', 'off')}
        {mode !== 'recover' && field('password', 'Senha', 'password', mode === 'login' ? 'current-password' : 'new-password', true)}
        {mode === 'signup' && field('confirmPassword', 'Confirme a senha', 'password', 'new-password', true)}
        {msg && <p className={`text-sm ${msg.ok ? 'text-inc' : 'text-exp'}`} role="alert">{msg.text}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Aguarde…' : c.btn}</button>
      </form>
      <div className="mt-4 flex flex-col gap-1 text-sm text-muted">
        {mode === 'login' && <><Link className="text-brand" href="/recuperar">Esqueci minha senha</Link><span>Novo por aqui? <Link className="text-brand" href="/cadastro">Criar conta</Link></span></>}
        {mode !== 'login' && <Link className="text-brand" href="/entrar">Voltar para o login</Link>}
      </div>
    </Shell>
  )
}
export function ResetPassword() {
  const router = useRouter()
  const nav = (p: string) => { router.replace(p); router.refresh() }
  const { user, loading } = useAuth()
  const [msg, setMsg] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<{ password: string; confirmPassword: string }>({ resolver: zodResolver(newPasswordSchema) })
  const onSubmit = handleSubmit(async ({ password }) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setMsg(friendly(error)); else nav('/')
  })
  return (
    <Shell title="Nova senha">
      {!loading && !user ? <p className="text-sm text-exp">Link inválido ou expirado. <Link className="text-brand" href="/recuperar">Solicitar outro</Link></p> : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label className="label" htmlFor="p">Nova senha</label>
            <div className="relative">
              <input id="p" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="input pr-11" {...register('password')} />
              <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Ocultar nova senha' : 'Mostrar nova senha'} aria-pressed={showPassword}>
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.password && <p className="err">{errors.password.message}</p>}
          </div>
          <div>
            <label className="label" htmlFor="p2">Confirme a nova senha</label>
            <div className="relative">
              <input id="p2" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" className="input pr-11" {...register('confirmPassword')} />
              <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Ocultar confirmação da nova senha' : 'Mostrar confirmação da nova senha'} aria-pressed={showConfirmPassword}>
                {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.confirmPassword && <p className="err">{errors.confirmPassword.message}</p>}
          </div>
          {msg && <p className="text-sm text-exp" role="alert">{msg}</p>}
          <button className="btn-primary w-full">Salvar nova senha</button>
        </form>)}
    </Shell>
  )
}
