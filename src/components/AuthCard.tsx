import type { InputHTMLAttributes, ReactNode } from 'react'
import { APP_NAME, Logo } from './Logo'

export function AuthCard({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="bg-white border border-neutral-200 rounded-2xl p-8 w-full max-w-sm text-center space-y-6 shadow-sm">
        <div className="space-y-3">
          <div className="flex justify-center">
            <Logo size={56} />
          </div>
          <h1 className="text-2xl font-semibold bg-gradient-to-r from-amber-500 via-pink-600 to-purple-600 bg-clip-text text-transparent">
            {APP_NAME}
          </h1>
          <p className="text-sm text-neutral-500">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-left text-sm font-medium text-neutral-700">
      {label}
      <input required className="mt-1 w-full border border-neutral-300 rounded-lg px-3 py-2 font-normal" {...input} />
    </label>
  )
}

export const primaryButton =
  'w-full rounded-lg py-2.5 text-sm font-medium text-white bg-neutral-900 hover:bg-neutral-700 disabled:opacity-50'
