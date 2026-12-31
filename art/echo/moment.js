// Shared moments contain only public edition names and playback controls.
export const initial = { minute: 1200, span: 0, shutter: 0, decay: 1, reveal: 0.5 }

export function readMoment(params) {
  const state = { ...initial }
  const cut = params.get('cut')
  if (cut === '24' || cut === 'flow') {
    Object.assign(state, { minute: 960, span: 1440, shutter: cut === '24' ? 24 : 0, reveal: 1 })
  }
  const at = Number(params.get('at'))
  if (Number.isInteger(at) && at >= 240 && at <= 1680) state.minute = at
  const view = params.get('view')
  if (view === 'city') state.reveal = 1
  if (view === 'light') state.reveal = 0
  const gate = params.get('gate')
  if (/^\d{1,4}$/.test(gate) && Number(gate) <= 1000) state.reveal = Number(gate) / 1000
  if (params.get('hold') === 'short') state.decay = 0.08
  if (params.get('hold') === 'long') state.decay = 2.8
  return state
}

export function momentQuery(state, place) {
  const params = new URLSearchParams()
  if (place === 'keelung') params.set('place', place)
  params.set('at', Math.round(state.minute))
  if (state.span) params.set('cut', state.shutter ? '24' : 'flow')
  if (state.reveal === 0 || state.reveal === 1) params.set('view', state.reveal ? 'city' : 'light')
  else params.set('gate', Math.round(state.reveal * 1000))
  if (state.decay !== 1) params.set('hold', state.decay < 1 ? 'short' : 'long')
  return '?' + params
}
