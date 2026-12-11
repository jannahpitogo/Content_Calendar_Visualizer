import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { CalendarDays, LogOut, Palette, UserSquare } from 'lucide-react'
import { signOut } from '../hooks/useSession'

export type View = 'calendar' | 'profile' | 'brand'

interface Props {
  view: View
  onViewChange: (v: View) => void
  user: User
  children: ReactNode
}

export default function Layout({ view, onViewChange, user, children }: Props) {
  const tab = (v: View, label: string, Icon: typeof CalendarDays) => (
    <button
      onClick={() => onViewChange(v)}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
        view === v ? 'bg-white shadow-sm text-neutral-900' : 'text-neutral-500 hover:text-neutral-800'
      }`}
    >
      <Icon size={16} /> <span className="hidden sm:inline">{label}</span>
    </button>
  )
  const photo = user.user_metadata?.avatar_url ?? user.user_metadata?.picture
  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-neutral-200">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14">
          <h1 className="font-semibold text-lg bg-gradient-to-r from-amber-500 via-pink-600 to-purple-600 bg-clip-text text-transparent">
            Content Calendar
          </h1>
          <div className="flex items-center gap-3">
            <nav className="flex gap-1 bg-neutral-100 p-1 rounded-lg">
              {tab('calendar', 'Calendar', CalendarDays)}
              {tab('profile', 'Profile', UserSquare)}
              {tab('brand', 'Brand', Palette)}
            </nav>
            <div className="flex items-center gap-2 pl-3 border-l border-neutral-200">
              {photo ? (
                <img src={photo} alt="" referrerPolicy="no-referrer" className="w-8 h-8 rounded-full" />
              ) : null}
              <span className="hidden md:inline text-sm text-neutral-600 max-w-[180px] truncate">{user.email}</span>
              <button
                onClick={() => signOut()}
                title="Sign out"
                className="p-2 rounded-md text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>
      <main className="flex-1 p-4 sm:p-6">{children}</main>
    </div>
  )
}
