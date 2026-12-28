import { config, validateK8sConfig } from "@/config"

export const register = async () => {
  const error = validateK8sConfig(config.k8s)
  if (error) throw error

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { authConfig, validateAuthConfig } = await import("@/config/auth")
    const authError = validateAuthConfig(authConfig)
    if (authError) {
      console.error(authError.message)
      // Next.js keeps listening and answers 500 after an error thrown here, so a TCP probe would pass.
      process.exit(1)
    }

    const { startK8sStandSync } = await import("@/app/services/k8s/sync-stands")
    startK8sStandSync()
  }
}
