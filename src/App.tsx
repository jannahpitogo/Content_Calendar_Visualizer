import { useState } from 'react'
import CalendarView from './components/CalendarView'
import Layout, { type View } from './components/Layout'
import LoginScreen from './components/LoginScreen'
import PostFormModal from './components/PostFormModal'
import PreviewPanel from './components/PreviewPanel'
import ProfileView from './components/ProfileView'
import { usePosts } from './hooks/usePosts'
import { useSession } from './hooks/useSession'
import { useProfile } from './lib/profile'
import { isConfigured } from './lib/supabase'
import type { Post } from './lib/types'

type FormState = { date: string; post: Post | null } | null

export default function App() {
  const [view, setView] = useState<View>('calendar')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(null)
  const { session, loading: sessionLoading } = useSession()
  const user = session?.user ?? null
  const { posts, loading, error, refresh } = usePosts(user?.id ?? null)
  const [profile, setProfile] = useProfile(user)

  const selected = posts.find((p) => p.id === selectedId) ?? null

  async function handleSaved(post: Post | null) {
    setForm(null)
    setSelectedId(post?.id ?? null)
    await refresh()
  }

  if (!isConfigured) {
    return (
      <div className="m-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Supabase isn't configured. Copy <code>.env.example</code> to <code>.env</code>, add your project URL and anon key,
        then restart the dev server.
      </div>
    )
  }
  if (sessionLoading) return <p className="p-6 text-sm text-neutral-500">Loading…</p>
  if (!user) return <LoginScreen />

  return (
    <Layout view={view} onViewChange={setView} user={user}>
      {error && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          Couldn't load posts: {error}
        </div>
      )}
      {loading && <p className="text-sm text-neutral-500 mb-4">Loading posts…</p>}

      {view === 'calendar' ? (
        <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
          <div className="lg:w-[70%] min-w-0">
            <CalendarView
              posts={posts}
              selectedId={selectedId}
              onDateClick={(date) => setForm({ date, post: null })}
              onPostClick={(p) => setSelectedId(p.id)}
            />
          </div>
          <div className="lg:w-[30%] lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)]">
            <PreviewPanel post={selected} profile={profile} onEdit={(p) => setForm({ date: p.post_date, post: p })} />
          </div>
        </div>
      ) : (
        <ProfileView posts={posts} profile={profile} onProfileChange={setProfile} />
      )}

      {form && (
        <PostFormModal
          key={form.post?.id ?? form.date}
          date={form.date}
          post={form.post}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
        />
      )}
    </Layout>
  )
}
