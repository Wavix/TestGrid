import type { PrometheusSample } from "./prometheus.client"
import type { ClusterNode, ClusterResources } from "@/interfaces/stand-control.interface"

export const NODE_TAINT_EFFECTS = "NoSchedule|NoExecute"

const BYTES_IN_GIB = 1024 ** 3
const VALUE_PRECISION = 100

export interface NodeSamples {
  cpuAllocatable: Array<PrometheusSample>
  cpuRequested: Array<PrometheusSample>
  memoryAllocatable: Array<PrometheusSample>
  memoryRequested: Array<PrometheusSample>
  taints: Array<PrometheusSample>
  cordoned: Array<PrometheusSample>
}

export type NodeResults = { [K in keyof NodeSamples]: NodeSamples[K] | Error }

type SchedulableTotals = Pick<
  ClusterResources,
  "cpu_requested_cores" | "cpu_allocatable_cores" | "memory_requested_gib" | "memory_allocatable_gib"
>

const rounded = (value: number): number => Math.round(value * VALUE_PRECISION) / VALUE_PRECISION

const valuesByNode = (samples: Array<PrometheusSample>): Map<string, number> =>
  new Map(samples.filter(sample => sample.labels.node).map(sample => [sample.labels.node, sample.value]))

const taintLabel = ({ labels }: PrometheusSample): string =>
  `${labels.key}${labels.value ? `=${labels.value}` : ""}:${labels.effect}`

const taintsByNode = (samples: Array<PrometheusSample>): Map<string, Array<string>> =>
  samples
    .filter(sample => sample.labels.node)
    .reduce((taints, sample) => {
      const { node } = sample.labels
      return taints.set(node, [...(taints.get(node) || []), taintLabel(sample)])
    }, new Map<string, Array<string>>())

export const buildClusterNodes = (samples: NodeSamples): Array<ClusterNode> => {
  const cpuAllocatable = valuesByNode(samples.cpuAllocatable)
  const memoryAllocatable = valuesByNode(samples.memoryAllocatable)
  const cpuRequested = valuesByNode(samples.cpuRequested)
  const memoryRequested = valuesByNode(samples.memoryRequested)
  const taints = taintsByNode(samples.taints)
  const cordoned = new Set(
    samples.cordoned.filter(sample => sample.value === 1 && sample.labels.node).map(sample => sample.labels.node)
  )

  return Array.from(cpuAllocatable.keys())
    .sort((a, b) => a.localeCompare(b))
    .map(name => ({
      name,
      is_schedulable: !taints.has(name) && !cordoned.has(name),
      taints: taints.get(name) || [],
      cpu_requested_cores: rounded(cpuRequested.get(name) || 0),
      cpu_allocatable_cores: rounded(cpuAllocatable.get(name) || 0),
      memory_requested_gib: rounded((memoryRequested.get(name) || 0) / BYTES_IN_GIB),
      memory_allocatable_gib: rounded((memoryAllocatable.get(name) || 0) / BYTES_IN_GIB)
    }))
}

const samplesOf = (result: Array<PrometheusSample> | Error): Array<PrometheusSample> =>
  result instanceof Error ? [] : result

export const nodesFromResults = (results: NodeResults): Array<ClusterNode> | Error => {
  const failure = Object.values(results).find(result => result instanceof Error)
  if (failure instanceof Error) return failure

  return buildClusterNodes({
    cpuAllocatable: samplesOf(results.cpuAllocatable),
    cpuRequested: samplesOf(results.cpuRequested),
    memoryAllocatable: samplesOf(results.memoryAllocatable),
    memoryRequested: samplesOf(results.memoryRequested),
    taints: samplesOf(results.taints),
    cordoned: samplesOf(results.cordoned)
  })
}

export const sumSchedulable = (nodes: Array<ClusterNode>): SchedulableTotals => {
  const schedulable = nodes.filter(node => node.is_schedulable)
  const total = (pick: (node: ClusterNode) => number): number =>
    rounded(schedulable.reduce((sum, node) => sum + pick(node), 0))

  return {
    cpu_requested_cores: total(node => node.cpu_requested_cores),
    cpu_allocatable_cores: total(node => node.cpu_allocatable_cores),
    memory_requested_gib: total(node => node.memory_requested_gib),
    memory_allocatable_gib: total(node => node.memory_allocatable_gib)
  }
}

export const standMemoryByNamespace = (samples: Array<PrometheusSample>): Record<string, number> =>
  Object.fromEntries(
    samples
      .filter(sample => sample.labels.namespace)
      .map(sample => [sample.labels.namespace, rounded(sample.value / BYTES_IN_GIB)])
  )
