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

interface Props {
  posts: Post[]
  selectedId: string | null
  onDateClick: (date: string) => void
  onPostClick: (post: Post) => void
}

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

export default function CalendarView({ posts, selectedId, onDateClick, onPostClick }: Props) {
  const events = useMemo(
    () =>
      posts.map((p) => ({
        id: p.id,
        title: p.title,
        start: p.post_date,
        allDay: true,
        color: p.id === selectedId ? '#db2777' : '#7c3aed',
        extendedProps: { post: p },
      })),
    [posts, selectedId],
  )

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-4 h-full">
      <FullCalendar
        plugins={[classicThemePlugin, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView="dayGridMonth"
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
    </div>
  )
}
