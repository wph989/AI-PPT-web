import { inject, type InjectionKey } from 'vue'

export const audienceChannelKey: InjectionKey<string> = Symbol('audienceChannel')
export const isAudienceView = () =>
  new URLSearchParams(window.location.search).get('mode') === 'audience'

export function useAudienceChannel() {
  return inject(audienceChannelKey)!
}
