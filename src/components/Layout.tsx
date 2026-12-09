import type { ReactNode } from 'react'
import { CalendarDays, UserSquare } from 'lucide-react'

export type View = 'calendar' | 'profile'

export default function Layout({ view, onViewChange, children }: { view: View; onViewChange: (v: View) => void; children: ReactNode }) {
  const tab = (v: View, label: string, Icon: typeof CalendarDays) => (
    <button
      onClick={() => onViewChange(v)}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
        view === v ? 'bg-white shadow-sm text-neutral-900' : 'text-neutral-500 hover:text-neutral-800'
      }`}
    >
      <Icon size={16} /> {label}
    </button>
  )
  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-neutral-200">
        <div className="flex items-center justify-between px-4 sm:px-6 h-14">
          <h1 className="font-semibold text-lg bg-gradient-to-r from-amber-500 via-pink-600 to-purple-600 bg-clip-text text-transparent">
            Content Calendar
          </h1>
          <nav className="flex gap-1 bg-neutral-100 p-1 rounded-lg">
            {tab('calendar', 'Calendar', CalendarDays)}
            {tab('profile', 'Profile', UserSquare)}
          </nav>
        </div>
      </header>
      <main className="flex-1 p-4 sm:p-6">{children}</main>
    </div>
  )
}
