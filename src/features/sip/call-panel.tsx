import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  ExternalLink,
  ArrowDownLeft,
} from 'lucide-react'
import { Brand, PersonAvatar } from '../../components/app-ui'
import { Button } from '../../components/ui/button'
import { useSip } from './sip-context'
import { callLabels } from './types'
import { isPstnPeer } from '../calls/phone-number'
import { callClock } from '../calls/call-format'
import { MOBILE_LAYOUT } from '../../lib/brand'
import { useMediaQuery } from '../../hooks/use-media-query'
import './call-panel.css'

function Duration({ since }: { since: number | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!since) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])
  return (
    <span className="call-duration" aria-label="Thời lượng cuộc gọi">
      {callClock(since ? now - since : 0)}
    </span>
  )
}

export function CallPanel({
  children,
  detached,
  onWindow,
  choosingRoute,
}: {
  children: ReactNode
  detached: boolean
  onWindow: () => void
  choosingRoute: boolean
}) {
  const sip = useSip()
  const { state } = sip
  const peer = state.peer.replace(/^sip:/, '').split('@')[0]
  const byPhone = !!sip.pendingPhone || isPstnPeer(state.peer)
  const name = sip.pendingPhone || sip.peerName || peer
  const visible =
    !choosingRoute && (state.call !== 'idle' || !!sip.pendingPhone)
  const mobile = useMediaQuery(MOBILE_LAYOUT) && !detached
  const video =
    state.call === 'active' && (state.hasVideo || state.offeredVideo)
  const pending = state.call === 'answering' || state.call === 'ending'
  const panel = (
    <section
      className={`call-panel ${video ? 'with-video' : ''}`}
      hidden={!visible}
      aria-label="Cuộc gọi hiện tại"
    >
      {mobile ? (
        <Dialog.Title className="sr-only">Cuộc gọi hiện tại</Dialog.Title>
      ) : null}
      <div className="call-panel-header">
        <Brand small />
        <span>{state.offeredVideo ? 'Cuộc gọi video' : 'Cuộc gọi thoại'}</span>
      </div>
      <Button variant="ghost" className="call-window-action" onClick={onWindow}>
        {detached ? <ArrowDownLeft /> : <ExternalLink />}
        {detached ? 'Đưa về cửa sổ chính' : 'Mở cửa sổ cuộc gọi'}
      </Button>
      <div className="call-person">
        <PersonAvatar
          name={byPhone && name === peer ? '☎' : name || '?'}
          large
        />
        <h2>{name}</h2>
        {peer && name !== peer ? (
          <p>{byPhone ? peer : `Máy nhánh ${peer}`}</p>
        ) : null}
        <div className="call-indicator" role="status" aria-live="polite">
          <span className="status-dot" />
          {sip.pendingPhone ? 'Đang tra số…' : callLabels[state.call]}
        </div>
        {state.call === 'active' ? <Duration since={sip.startedAt} /> : null}
      </div>
      {children}
      {sip.error ? (
        <p className="call-error" role="alert">
          {sip.error}
        </p>
      ) : null}
      {state.call === 'incoming' ? (
        <div className="incoming-actions">
          <Button
            variant="destructive"
            className="danger-action"
            onClick={() => void sip.hangup()}
          >
            <PhoneOff />
            Từ chối
          </Button>
          <Button
            className="answer-action"
            onClick={() => void sip.answer(false)}
          >
            <Phone />
            Trả lời
          </Button>
          {state.offeredVideo ? (
            <Button
              className="primary-action"
              onClick={() => void sip.answer(true)}
            >
              <Video />
              Bật video
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="call-controls">
            <Button
              variant="secondary"
              disabled={state.call !== 'active'}
              onClick={() => void sip.toggle('audio')}
              aria-pressed={state.muted}
            >
              {state.muted ? <MicOff /> : <Mic />}
              {state.muted ? 'Bật mic' : 'Tắt mic'}
            </Button>
            {state.hasVideo ? (
              <Button
                variant="secondary"
                disabled={state.call !== 'active'}
                onClick={() => void sip.toggle('video')}
                aria-pressed={state.cameraOff}
              >
                {state.cameraOff ? <VideoOff /> : <Video />}
                {state.cameraOff ? 'Bật camera' : 'Tắt camera'}
              </Button>
            ) : null}
          </div>
          <Button
            variant="destructive"
            className="danger-action end-call"
            disabled={pending}
            onClick={() => void sip.hangup()}
          >
            <PhoneOff />
            {sip.pendingPhone || state.call === 'outgoing'
              ? 'Hủy cuộc gọi'
              : 'Kết thúc cuộc gọi'}
          </Button>
        </>
      )}
    </section>
  )
  if (!mobile) return panel

  return (
    <Dialog.Root open={visible}>
      <Dialog.Portal>
        <Dialog.Content
          asChild
          aria-describedby={undefined}
          aria-modal="true"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          {panel}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
