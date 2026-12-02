import { useEffect, useState } from "react"

import { getClusterHistory } from "@/ui/api/stand"

import type { ClusterHistoryResponse } from "@/interfaces/stand-control.interface"

const REFRESH_INTERVAL_MS = 60_000

export const useClusterHistory = (): ClusterHistoryResponse | null => {
  const [history, setHistory] = useState<ClusterHistoryResponse | null>(null)

  useEffect(() => {
    const refresh = async () => {
      const response = await getClusterHistory().catch(() => null)
      if (!response || response.error) return

      setHistory(response as ClusterHistoryResponse)
    }

    const refreshVisible = () => {
      if (!document.hidden) refresh()
    }

    refresh()
    const interval = setInterval(refreshVisible, REFRESH_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [])

  return history
}
