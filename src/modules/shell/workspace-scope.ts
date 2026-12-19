import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useSession } from '../identity/session'

export function useWorkspaceScope() {
  const session = useSession()
  const { activeScope } = storeToRefs(session)
  const currentWorkspace = computed(() =>
    activeScope.value === 'personal'
      ? null
      : (session.workspaces.find((ws) => ws.id === activeScope.value) ?? null)
  )

  return { activeScope, currentWorkspace, setWorkspaceScope: session.setWorkspaceScope }
}
