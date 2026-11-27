import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../../lib/api'
import type { AppSession, DirectoryUser } from '../../lib/contracts'
import { SipClient, INITIAL_STATE } from './sip-client'
import { CallPanel } from './call-panel'
import { SipContext } from './sip-context'
import type { SafeSipAccount } from './sip-context'
import { useMessages } from '../messages/message-context'
import { useCallWindow } from './use-call-window'
import { CallVideo } from './call-video'
import { Button } from '../../components/ui/button'
import { useToast } from '../../components/toast-context'
import { useCallHistory } from '../calls/call-history-context'
import type {
  CallResult,
  ResolvedPhoneCall,
} from '../calls/call-history-context'
import { dialableNumber, isPstnPeer } from '../calls/phone-number'
import { CallDetailsDialog, CallOptionsDialog } from '../calls/call-dialogs'
import { MOBILE_LAYOUT } from '../../lib/brand'

// This provider and all media elements sit ABOVE the route outlet. Navigation
// never destroys the user agent or detaches a call's media elements.
export function SipProvider({
  session,
  children,
}: {
  session: AppSession
  children: ReactNode
}) {
  const client = useRef<SipClient | null>(null)
  const pendingLookup = useRef<AbortController | null>(null)
  const notify = useToast()
  const navigate = useNavigate()
  const { dispatch } = useMessages()
  const { recordCall } = useCallHistory()
  const remoteAudio = useRef<HTMLAudioElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState(INITIAL_STATE)
  const [account, setAccount] = useState<SafeSipAccount | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [peerName, setPeerName] = useState('')
  const [pendingPhone, setPendingPhone] = useState('')
  const [phoneOptions, setPhoneOptions] = useState<ResolvedPhoneCall[] | null>(
    null,
  )
  const [completedCall, setCompletedCall] = useState<CallResult | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const {
    container,
    open: openCallWindow,
    close: closeCallWindow,
    syncCall,
  } = useCallWindow()

  const cancelLookup = useCallback(() => {
    const current = pendingLookup.current
    if (!current) return false
    pendingLookup.current = null
    current.abort()
    setPendingPhone('')
    setPhoneOptions(null)
    return true
  }, [])

  useEffect(() => {
    let alive = true
    const abort = new AbortController()
    const service = new SipClient({
      media: {
        remoteAudio: remoteAudio.current,
        remoteVideo: remoteVideo.current,
        localVideo: localVideo.current,
      },
      onState: (next) => {
        if (!alive) return
        setState(next)
        if (next.call === 'incoming') setCompletedCall(null)
        if (next.call !== 'idle' || next.connection !== 'registered')
          cancelLookup()
        if (!pendingLookup.current) syncCall(next.call)
        if (next.call === 'active') setStartedAt((value) => value ?? Date.now())
        if (next.call === 'idle') {
          setStartedAt(null)
          setPeerName('')
        }
      },
      onError: (cause) => {
        if (alive) setError(errorMessage(cause))
      },
      onMessage: (event) => {
        if (alive) dispatch({ type: 'message', event })
      },
      onCallResult: (call) => {
        if (!alive) return
        recordCall(call)
        if (
          call.status === 'COMPLETED' &&
          window.matchMedia(MOBILE_LAYOUT).matches
        )
          setCompletedCall(call)
      },
    })
    client.current = service
    async function start() {
      try {
        const config = await api.sipAccount(session.accessToken, abort.signal)
        if (!alive) return
        setAccount({
          extension: config.extension,
          domain: config.domain,
          wssUrl: config.wssUrl,
        })
        await service.connect({
          server: config.wssUrl,
          domain: config.domain,
          extension: config.extension,
          password: config.password,
          displayName: session.user.displayName,
        })
      } catch (cause) {
        if (alive) setError(errorMessage(cause))
      } finally {
        if (alive) setLoading(false)
      }
    }
    void start()
    return () => {
      alive = false
      abort.abort()
      if (cancelLookup()) closeCallWindow()
      client.current = null
      void service.disconnect().catch(() => {})
    }
  }, [
    session.accessToken,
    session.user.displayName,
    attempt,
    dispatch,
    recordCall,
    syncCall,
    cancelLookup,
    closeCallWindow,
  ])

  const run = useCallback(
    async (action: (service: SipClient) => unknown) => {
      const service = client.current
      if (!service) {
        closeCallWindow()
        return
      }
      setError('')
      try {
        await action(service)
      } catch (cause) {
        if (client.current === service) setError(errorMessage(cause))
      } finally {
        if (
          client.current === service &&
          service.state.call === 'idle' &&
          !pendingLookup.current
        )
          closeCallWindow()
      }
    },
    [closeCallWindow],
  )

  const call = async (user: DirectoryUser, video = false) => {
    if (
      user.status !== 'ACTIVE' ||
      user.sip?.provisioningStatus !== 'READY' ||
      user.sip.extensionPresent !== true
    )
      return
    await callAddress(
      `sip:${user.sip.extension}@${user.sip.domain}`,
      user.displayName,
      video,
    )
  }

  const callAddress = (peer: string, name: string, video = false) => {
    if (pendingLookup.current) return Promise.resolve()
    if (state.call === 'idle') {
      setCompletedCall(null)
      setPeerName(name)
      openCallWindow()
    }
    return run((service) => service.call(peer, video, name))
  }

  function startPhoneCall(route: ResolvedPhoneCall, label: string) {
    pendingLookup.current = null
    setPendingPhone('')
    setPhoneOptions(null)
    setPeerName(route.displayName || label)
    return run((sip) =>
      sip.call(route.sipUri, false, route.displayName ?? '', route.phoneNumber),
    )
  }

  const callPhone = async (
    number: string,
    forcePstn = false,
    chooseRoute = false,
  ) => {
    const digits = dialableNumber(number)
    const service = client.current
    if (
      !session.user.phoneCallingEnabled ||
      !service ||
      !digits ||
      pendingLookup.current ||
      service.state.call !== 'idle' ||
      service.state.connection !== 'registered'
    )
      return
    const lookup = new AbortController()
    pendingLookup.current = lookup
    const label = number.trim()
    setError('')
    setCompletedCall(null)
    setPendingPhone(label)
    openCallWindow()
    try {
      const route = await api.resolvePhoneCall(
        session.accessToken,
        digits,
        lookup.signal,
        forcePstn,
      )
      if (pendingLookup.current !== lookup) return
      if (forcePstn && route.type !== 'APP_TO_PHONE') {
        throw new Error('Chưa thể gọi qua số điện thoại.')
      }
      if (chooseRoute) {
        const options = [route]
        if (route.type === 'APP_TO_APP') {
          const phoneRoute = await api
            .resolvePhoneCall(session.accessToken, digits, lookup.signal, true)
            .catch(() => null)
          if (pendingLookup.current !== lookup) return
          if (phoneRoute?.type === 'APP_TO_PHONE') options.push(phoneRoute)
        }
        setPhoneOptions(options)
      } else {
        await startPhoneCall(route, label)
      }
    } catch (cause) {
      if (pendingLookup.current !== lookup) return
      pendingLookup.current = null
      setPendingPhone('')
      closeCallWindow()
      notify({ message: errorMessage(cause), tone: 'error' })
    }
  }

  const panel = (
    <CallPanel
      detached={!!container}
      onWindow={container ? closeCallWindow : openCallWindow}
      choosingRoute={!!phoneOptions}
    >
      <CallVideo
        remote={remoteVideo}
        local={localVideo}
        visible={
          state.call === 'active' && (state.hasVideo || state.offeredVideo)
        }
      />
    </CallPanel>
  )
  const summary = state.call === 'idle' ? completedCall : null
  const phoneCall = summary ? isPstnPeer(summary.peer) : false

  return (
    <SipContext.Provider
      value={{
        state,
        account,
        error,
        loading,
        peerName,
        pendingPhone,
        startedAt,
        retry: () => {
          if (state.call !== 'idle' || loading || pendingLookup.current) return
          setLoading(true)
          setError('')
          setAccount(null)
          setState({ ...INITIAL_STATE, connection: 'connecting' })
          setAttempt((value) => value + 1)
        },
        call,
        callAddress,
        callPhone,
        sendMessage: async (peer, body) => {
          const service = client.current
          if (!service) return false
          setError('')
          try {
            await service.sendMessage(peer, body)
            return true
          } catch (cause) {
            if (client.current === service) setError(errorMessage(cause))
            return false
          }
        },
        answer: (video = false) => run((service) => service.answer(video)),
        hangup: async () => {
          if (cancelLookup()) closeCallWindow()
          else await run((service) => service.hangup())
        },
        toggle: (kind) => run((service) => service.toggleTrack(kind)),
        replay: () =>
          run(async (service) => {
            await service.replayRemoteVideo()
            await remoteAudio.current?.play()
            const doc = container?.ownerDocument ?? document
            await Promise.all(
              Array.from(
                doc.querySelectorAll<HTMLVideoElement>(
                  '.call-video-stage video',
                ),
                (video) => video.play(),
              ),
            )
          }),
        dismissError: () => setError(''),
      }}
    >
      {children}
      <audio ref={remoteAudio} autoPlay aria-label="Âm thanh cuộc gọi" />
      <div hidden aria-hidden="true" data-call-media-owner>
        <video ref={remoteVideo} autoPlay playsInline muted />
        <video ref={localVideo} autoPlay playsInline muted />
      </div>
      {container ? createPortal(panel, container) : panel}
      {phoneOptions ? (
        <CallOptionsDialog
          routes={phoneOptions}
          close={cancelLookup}
          dial={(route) => {
            if (pendingLookup.current) void startPhoneCall(route, pendingPhone)
          }}
        />
      ) : null}
      {summary ? (
        <CallDetailsDialog
          name={
            summary.name ||
            summary.dialedPhoneNumber ||
            summary.peer.split('@')[0].replace(/^sips?:/, '')
          }
          number={summary.dialedPhoneNumber}
          status={summary.status}
          answeredAt={summary.answeredAt}
          endedAt={summary.endedAt}
          method={
            phoneCall
              ? 'Gọi đến số điện thoại'
              : summary.video
                ? 'Video qua ứng dụng'
                : 'Gọi qua ứng dụng'
          }
          close={() => setCompletedCall(null)}
          redial={
            state.connection === 'registered' &&
            (!phoneCall ||
              (session.user.phoneCallingEnabled && summary.dialedPhoneNumber))
              ? () => {
                  if (summary.dialedPhoneNumber)
                    void callPhone(
                      summary.dialedPhoneNumber,
                      phoneCall,
                      !phoneCall,
                    )
                  else
                    void callAddress(
                      summary.peer,
                      summary.name ?? '',
                      summary.video,
                    )
                }
              : undefined
          }
          message={
            phoneCall
              ? undefined
              : () => {
                  setCompletedCall(null)
                  navigate(
                    `/messages?${new URLSearchParams({ peer: summary.peer })}`,
                  )
                }
          }
        />
      ) : null}
      {container && (state.call !== 'idle' || pendingPhone) ? (
        <aside
          className="call-detached-bar"
          aria-label="Cuộc gọi trong cửa sổ riêng"
        >
          <span>Cuộc gọi đang mở trong cửa sổ riêng</span>
          <Button variant="secondary" onClick={openCallWindow}>
            Xem cuộc gọi
          </Button>
          <Button variant="ghost" onClick={closeCallWindow}>
            Đưa về đây
          </Button>
        </aside>
      ) : null}
    </SipContext.Provider>
  )
}
