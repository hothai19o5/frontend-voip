import type { CallResult, CallStatus } from './call-history-context'

export const callOutcome: Record<CallStatus, string> = {
  COMPLETED: 'Đã kết thúc',
  MISSED: 'Cuộc gọi nhỡ',
  DECLINED: 'Đã từ chối',
  CANCELED: 'Đã hủy',
  BUSY: 'Máy bận',
  UNANSWERED: 'Không có người trả lời',
  FAILED: 'Không kết nối được',
  INTERRUPTED: 'Bị gián đoạn',
  ANSWERED_ELSEWHERE: 'Đã trả lời trên thiết bị khác',
}

export function callTitle(call: CallResult) {
  if (call.pstnPhoneNumber) return 'Cuộc gọi qua số điện thoại'
  return call.video ? 'Cuộc gọi video' : 'Cuộc gọi thoại'
}

export function callPreview(call: CallResult) {
  if (call.status === 'MISSED')
    return call.video ? 'Cuộc gọi video nhỡ' : 'Cuộc gọi nhỡ'
  return `${callTitle(call)} · ${callOutcome[call.status]}`
}

export function callClock(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = String(Math.floor(total / 60)).padStart(2, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}
