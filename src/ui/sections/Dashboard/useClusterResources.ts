import { useEffect, useState } from "react"

import { getClusterResources } from "@/ui/api/stand"

import type { ClusterResourcesResponse } from "@/interfaces/stand-control.interface"

const REFRESH_INTERVAL_MS = 30_000

export const useClusterResources = (): ClusterResourcesResponse | null => {
  const [resources, setResources] = useState<ClusterResourcesResponse | null>(null)

  useEffect(() => {
    const refresh = async () => {
      const response = await getClusterResources().catch(() => null)
      if (!response || response.error) return

      setResources(response as ClusterResourcesResponse)
    }

    const refreshVisible = () => {
      if (!document.hidden) refresh()
    }

    refresh()
    const interval = setInterval(refreshVisible, REFRESH_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [])

  return resources
}
