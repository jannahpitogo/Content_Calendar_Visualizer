import { lazy, Suspense, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { format } from 'date-fns'
import { Plus } from 'lucide-react'
import type { CalendarPosition } from './components/CalendarView'
import ErrorBoundary from './components/ErrorBoundary'
import Layout, { type View } from './components/Layout'
import LoginScreen from './components/LoginScreen'
import PostFormModal from './components/PostFormModal'
import PreviewPanel from './components/PreviewPanel'
import NewPasswordScreen from './components/NewPasswordScreen'
import ProfileView from './components/ProfileView'
import { usePosts } from './hooks/usePosts'
import { useSession } from './hooks/useSession'
import { AGENT_ONLY, canUseAgent } from './lib/agent'
import { useProfile } from './lib/profile'
import { isConfigured } from './lib/supabase'
import type { Post } from './lib/types'

// The calendar library is large, so it's downloaded only after sign-in
const CalendarView = lazy(() => import('./components/CalendarView'))
const BrandKitView = lazy(() => import('./components/BrandKitView'))
const AgentView = lazy(() => import('./components/AgentView'))

type FormState = { date: string; post: Post | null } | null

export default function App() {
  const { session, loading, recovering, finishRecovery } = useSession()

  if (!isConfigured) {
    return (
      <div className="m-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Supabase isn't configured. Copy <code>.env.example</code> to <code>.env</code>, add your project URL and anon key,
        then restart the dev server.
      </div>
    )
  }
  if (loading) return <p className="p-6 text-sm text-neutral-500">Loading…</p>
  if (!session) return <LoginScreen />
  if (recovering) return <NewPasswordScreen onDone={finishRecovery} />

  // The key resets all per-user state when the account changes
  return <Workspace key={session.user.id} user={session.user} />
}

function Workspace({ user }: { user: User }) {
  const [view, setView] = useState<View>('calendar')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(null)
  const [calendarPosition, setCalendarPosition] = useState<CalendarPosition | null>(null)
  const { posts: allPosts, loading, error, apply } = usePosts(user.id)
  const [profile, setProfile] = useProfile(user)
  // Agent ideas live in the Agent tab until they become real posts
  const posts = useMemo(() => allPosts.filter((p) => !AGENT_ONLY.includes(p.status)), [allPosts])
  const pending = useMemo(() => allPosts.filter((p) => p.status === 'concept').length, [allPosts])

  const selected = posts.find((p) => p.id === selectedId) ?? null

  // Returning the previous value when nothing moved avoids a needless re-render
  function rememberPosition(next: CalendarPosition) {
    setCalendarPosition((prev) =>
      prev && prev.view === next.view && prev.date.getTime() === next.date.getTime() ? prev : next,
    )
  }

  function handleSaved(post: Post | null) {
    const id = post?.id ?? form?.post?.id // post is null after a delete
    setForm(null)
    setSelectedId(post?.id ?? null)
    if (id) apply(id, post)
  }

  return (
    <Layout view={view} onViewChange={setView} user={user} pending={pending}>
      {error && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          Couldn't load posts: {error}
        </div>
      )}
      {loading && <p className="text-sm text-neutral-500 mb-4">Loading posts…</p>}

      {view === 'calendar' ? (
        <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
          <div className="lg:w-[70%] min-w-0">
            <div className="flex justify-end mb-3">
              <button
                onClick={() => setForm({ date: format(new Date(), 'yyyy-MM-dd'), post: null })}
                className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-neutral-900 text-white hover:bg-neutral-700"
              >
                <Plus size={16} /> Add post manually
              </button>
            </div>
            <ErrorBoundary
              fallback={
                <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
                  Couldn't load the calendar.{' '}
                  <button onClick={() => window.location.reload()} className="font-semibold underline">
                    Reload
                  </button>
                </div>
              }
            >
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading calendar…</p>}>
                <CalendarView
                  initialPosition={calendarPosition}
                  onPositionChange={rememberPosition}
                  posts={posts}
                  selectedId={selectedId}
                  onDateClick={(date) => setForm({ date, post: null })}
                  onPostClick={(p) => setSelectedId(p.id)}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
          <div className="lg:w-[30%] lg:flex lg:flex-col lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)]">
            <PreviewPanel post={selected} profile={profile} onEdit={(p) => setForm({ date: p.post_date, post: p })} />
          </div>
        </div>
      ) : view === 'profile' ? (
        <ProfileView posts={posts} profile={profile} onProfileChange={setProfile} />
      ) : view === 'agent' && canUseAgent(user.email) ? (
        <Suspense fallback={<p className="text-sm text-neutral-500">Loading agent…</p>}>
          <AgentView onOpenBrand={() => setView('brand')} />
        </Suspense>
      ) : view === 'brand' && canUseAgent(user.email) ? (
        <Suspense fallback={<p className="text-sm text-neutral-500">Loading brand kit…</p>}>
          <BrandKitView />
        </Suspense>
      ) : null}

      {form && (
        <PostFormModal
          key={form.post?.id ?? form.date}
          date={form.date}
          post={form.post}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
          onGone={(id) => apply(id, null)}
        />
      )}
    </Layout>
  )
}
