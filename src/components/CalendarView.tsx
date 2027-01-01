import { useMemo } from 'react'
import FullCalendar, { type EventDisplayInfo } from '@fullcalendar/react'
import classicThemePlugin from '@fullcalendar/react/themes/classic'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import interactionPlugin from '@fullcalendar/react/interaction'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import { format } from 'date-fns'
import { Video } from 'lucide-react'
import type { Post } from '../lib/types'

/** What the calendar was showing, so it can be restored after switching tabs. */
export type CalendarPosition = { view: string; date: Date }

interface Props {
  initialPosition: CalendarPosition | null
  onPositionChange: (position: CalendarPosition) => void
  posts: Post[]
  selectedId: string | null
  onDateClick: (date: string) => void
  onPostClick: (post: Post) => void
}

/** What a post holds decides its colour on the calendar */
const KINDS = {
  image: { label: 'Image', color: 'var(--color-lilac)' },
  video: { label: 'Video', color: 'var(--color-peach)' },
  none: { label: 'No media yet', color: 'var(--color-mint)' },
}
const kindOf = (p: Post): keyof typeof KINDS => (p.media_url ? (p.media_type ?? 'image') : 'none')

function EventContent({ info }: { info: EventDisplayInfo }) {
  const post = info.event.extendedProps.post as Post
  return (
    <div className="flex items-center gap-1.5 px-1 py-0.5 overflow-hidden w-full">
      {post.media_url &&
        (post.media_type === 'video' ? (
          <Video size={14} className="shrink-0" />
        ) : (
          <img src={post.thumb_url ?? post.media_url} alt="" loading="lazy" className="fc-event-thumb" />
        ))}
      <span className="truncate text-xs font-medium">{post.title}</span>
    </div>
  )
}

export default function CalendarView({ initialPosition, onPositionChange, posts, selectedId, onDateClick, onPostClick }: Props) {
  const events = useMemo(
    () =>
      posts.map((p) => ({
        id: p.id,
        title: p.title,
        start: p.post_date,
        allDay: true,
        color: p.id === selectedId ? '#ffffff' : KINDS[kindOf(p)].color,
        extendedProps: { post: p },
      })),
    [posts, selectedId],
  )

  return (
    <div className="bg-card rounded-xl border border-neutral-200 p-4 h-full">
      <FullCalendar
        plugins={[classicThemePlugin, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView={initialPosition?.view ?? 'dayGridMonth'}
        initialDate={initialPosition?.date}
        datesSet={(info) => {
          onPositionChange({ view: info.view.type, date: info.view.currentStart })
        }}
        headerToolbar={{
          start: 'prev,next today',
          center: 'title',
          end: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
        }}
        buttons={{
          today: { text: 'Today' },
          dayGridMonth: { text: 'Month' },
          timeGridWeek: { text: 'Week' },
          timeGridDay: { text: 'Day' },
          listMonth: { text: 'List' },
        }}
        height="auto"
        dayMaxEvents={3}
        events={events}
        dateClick={(info) => onDateClick(format(info.date, 'yyyy-MM-dd'))}
        eventClick={(info) => {
          info.jsEvent.preventDefault()
          onPostClick(info.event.extendedProps.post as Post)
        }}
        eventContent={(info) => <EventContent info={info} />}
      />
      <ul className="mt-3 flex flex-wrap gap-4 text-xs text-neutral-500">
        {Object.values(KINDS).map((k) => (
          <li key={k.label} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: k.color }} /> {k.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
