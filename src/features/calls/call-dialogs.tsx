import { useId, useState } from 'react'
import {
  ArrowLeft,
  MessageCircle,
  Phone,
  Smartphone,
  Star,
  Wifi,
} from 'lucide-react'
import { PersonAvatar } from '../../components/app-ui'
import { Button } from '../../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../components/ui/dialog'
import type { CallStatus, ResolvedPhoneCall } from './call-history-context'
import { callClock, callOutcome } from './call-format'
import './call-dialogs.css'

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
})
const ratingStars = [1, 2, 3, 4, 5]

function CallRating() {
  const groupName = useId()
  const [rating, setRating] = useState(0)

  return (
    <div className="call-rating">
      <fieldset>
        <legend>Chất lượng cuộc gọi thế nào?</legend>
        <div className="call-rating-stars">
          {ratingStars.map((star) => (
            <label key={star} data-filled={star <= rating}>
              <input
                type="radio"
                name={groupName}
                aria-label={`${star} sao`}
                checked={star === rating}
                onChange={() => setRating(star)}
              />
              <Star aria-hidden="true" />
            </label>
          ))}
        </div>
      </fieldset>
      <p role="status">
        {rating ? `Đã chọn ${rating}/5 sao` : 'Chọn số sao để đánh giá'}
      </p>
    </div>
  )
}

export function CallOptionsDialog({
  routes,
  close,
  dial,
}: {
  routes: ResolvedPhoneCall[]
  close: () => void
  dial: (route: ResolvedPhoneCall) => void
}) {
  const [selected, setSelected] = useState(routes[0])
  const destination = routes[0]
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="call-flow" showCloseButton={false}>
        <header className="call-flow-header">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Quay lại"
            onClick={close}
          >
            <ArrowLeft />
          </Button>
          <DialogTitle>Kết nối cuộc gọi</DialogTitle>
        </header>
        <div className="call-flow-body">
          <div className="call-flow-person">
            <PersonAvatar name={destination.displayName || '☎'} large />
            {destination.displayName ? (
              <strong>{destination.displayName}</strong>
            ) : null}
            <DialogDescription>{destination.phoneNumber}</DialogDescription>
          </div>
          <fieldset className="call-route-options">
            <legend>Chọn cách gọi</legend>
            {routes.map((route) => {
              const throughApp = route.type === 'APP_TO_APP'
              const Icon = throughApp ? Wifi : Smartphone
              return (
                <label className="call-route-option" key={route.type}>
                  <Icon aria-hidden="true" />
                  <span>
                    <strong>
                      {throughApp
                        ? 'Gọi qua ứng dụng'
                        : 'Gọi đến số điện thoại'}
                    </strong>
                    <small>
                      {throughApp
                        ? 'Kết nối qua Wi-Fi hoặc dữ liệu di động'
                        : 'Kết nối qua mạng điện thoại'}
                    </small>
                  </span>
                  <input
                    type="radio"
                    name="call-route"
                    checked={route === selected}
                    onChange={() => setSelected(route)}
                  />
                </label>
              )
            })}
          </fieldset>
        </div>
        <footer className="call-flow-actions">
          <Button className="primary-action" onClick={() => dial(selected)}>
            <Phone /> Bắt đầu gọi
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  )
}

export function CallDetailsDialog({
  name,
  number,
  status,
  method,
  answeredAt,
  endedAt,
  close,
  redial,
  message,
}: {
  name: string
  number?: string
  status: CallStatus
  method: string
  answeredAt: number | null
  endedAt: number
  close: () => void
  redial?: () => void
  message?: () => void
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="call-flow" showCloseButton={false}>
        <header className="call-flow-header">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Quay lại"
            onClick={close}
          >
            <ArrowLeft />
          </Button>
          <DialogTitle>Chi tiết cuộc gọi</DialogTitle>
        </header>
        <div className="call-flow-body">
          <div className="call-flow-person">
            <PersonAvatar name={number === name ? '☎' : name} large />
            <h2>
              {status === 'COMPLETED'
                ? 'Cuộc gọi đã kết thúc'
                : callOutcome[status]}
            </h2>
            <DialogDescription>{name}</DialogDescription>
          </div>
          {answeredAt !== null ? (
            <div className="call-flow-duration">
              <strong>{callClock(endedAt - answeredAt)}</strong>
              <span>Thời lượng cuộc gọi</span>
            </div>
          ) : null}
          <dl className="call-flow-facts">
            <div>
              <dt>Hình thức</dt>
              <dd>{method}</dd>
            </div>
            <div>
              <dt>Thời điểm</dt>
              <dd>{dateFormat.format(endedAt)}</dd>
            </div>
            {number ? (
              <div>
                <dt>Số điện thoại</dt>
                <dd>{number}</dd>
              </div>
            ) : null}
          </dl>
          {status === 'COMPLETED' ? <CallRating /> : null}
        </div>
        <footer className="call-flow-actions">
          {message ? (
            <Button variant="outline" onClick={message}>
              <MessageCircle /> Nhắn tin
            </Button>
          ) : null}
          <Button className="primary-action" onClick={redial ?? close}>
            {redial ? (
              <>
                <Phone /> Gọi lại
              </>
            ) : (
              'Đóng'
            )}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
