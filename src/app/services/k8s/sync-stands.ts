import { DB } from "@/app/database"
import { config } from "@/config"

import { K8sClusterClient } from "./cluster.client"
import { StandSyncService } from "./stand-sync.service"

const SYNC_INTERVAL_MS = 60_000

const globalSync = globalThis as typeof globalThis & { k8sStandSyncTimer?: NodeJS.Timeout }

const syncOnce = async (standSyncService: StandSyncService): Promise<void> => {
  const namespace = await DB.models.Namespace.findOne({ where: { name: config.k8s.testgridNamespace } })
  if (!namespace) return

  const standsError = await standSyncService.syncNamespaceStands(namespace.id)
  if (standsError) console.error(`Kubernetes stand sync failed: ${standsError.message}`)

  const stateErrors = await standSyncService.syncRuntimeStates(namespace.id)
  stateErrors.forEach(error => console.error(`Kubernetes stand state sync failed: ${error.message}`))
}

export const startK8sStandSync = (): void => {
  if (!config.k8s.enabled || globalSync.k8sStandSyncTimer) return

  const standSyncService = new StandSyncService(new K8sClusterClient(config.k8s))
  const run = () => syncOnce(standSyncService).catch(e => console.error(`Kubernetes stand sync crashed: ${e}`))

  run()
  globalSync.k8sStandSyncTimer = setInterval(run, SYNC_INTERVAL_MS)
}
