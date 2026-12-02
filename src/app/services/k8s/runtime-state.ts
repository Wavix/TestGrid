import { StandRuntimeState } from "@/interfaces/stand-control.interface"

import type { ClusterWorkload } from "./cluster.client"

export const runtimeStateOf = (workloads: Array<ClusterWorkload>): StandRuntimeState => {
  if (!workloads.length) return StandRuntimeState.Degraded
  if (workloads.every(workload => workload.desired === 0)) return StandRuntimeState.Stopped
  if (workloads.some(workload => workload.ready < workload.desired)) return StandRuntimeState.Degraded

  return StandRuntimeState.Running
}
