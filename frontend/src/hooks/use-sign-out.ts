import { useQueryClient } from '@tanstack/react-query'

import { api, signedOut } from '@/lib/api'

export function useSignOut() {
  const client = useQueryClient()
  return () => void api.logout().finally(() => signedOut(client))
}
