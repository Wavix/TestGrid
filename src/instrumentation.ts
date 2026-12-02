import { config, validateK8sConfig } from "@/config"

export const register = async () => {
  const error = validateK8sConfig(config.k8s)
  if (error) throw error

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startK8sStandSync } = await import("@/app/services/k8s/sync-stands")
    startK8sStandSync()
  }
}
