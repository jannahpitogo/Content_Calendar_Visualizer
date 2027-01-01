import type { InputHTMLAttributes, ReactNode } from 'react'
import { APP_NAME, Logo } from './Logo'

/** The sign-in screens: a tile collage beside the form (above it, and smaller, on phones) */
export function AuthCard({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-full flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-sm lg:max-w-4xl grid lg:grid-cols-[1.2fr_1fr] gap-3">
        <div className="grid grid-cols-4 lg:grid-rows-[1fr_7rem] gap-3">
          <div className="col-span-4 lg:col-span-3 bg-card rounded-xl p-6 sm:p-8 flex flex-col justify-center gap-3">
            <p className="text-sun font-medium sm:text-lg">{APP_NAME}</p>
            <h1 className="text-4xl lg:text-6xl leading-none">
              Plan.
              <br />
              Preview.
              <br />
              Post.
            </h1>
          </div>
          <div className="hidden lg:block bg-mint rounded-xl" />
          <div className="h-14 lg:h-auto bg-lilac rounded-xl flex items-center justify-center">
            <Logo size={44} />
          </div>
          <div className="col-span-2 bg-peach rounded-xl" />
          <div className="bg-sun rounded-xl" />
        </div>
        <div className="bg-card rounded-xl p-6 sm:p-8 text-center space-y-6 flex flex-col justify-center">
          <p className="text-sm text-neutral-500">{subtitle}</p>
          {children}
        </div>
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
  'w-full rounded-lg py-2.5 text-sm font-medium text-ink bg-sun hover:bg-sun/85 disabled:opacity-50'
