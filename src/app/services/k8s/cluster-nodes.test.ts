import { buildClusterNodes, nodesFromResults, standMemoryByNamespace, sumSchedulable } from "./cluster-nodes"

import type { NodeSamples } from "./cluster-nodes"
import type { PrometheusSample } from "./prometheus.client"

const GIB = 1024 ** 3

const sample = (labels: Record<string, string>, value: number): PrometheusSample => ({ labels, value })

const perNode = (values: Record<string, number>, scale = 1): Array<PrometheusSample> =>
  Object.entries(values).map(([node, value]) => sample({ node }, value * scale))

const samples = (overrides: Partial<NodeSamples> = {}): NodeSamples => ({
  cpuAllocatable: perNode({ "cp-1": 11, "smpp-1": 7, "worker-1": 63, "worker-2": 39 }),
  cpuRequested: perNode({ "cp-1": 1.9, "smpp-1": 0.4, "worker-1": 27, "worker-2": 16 }),
  memoryAllocatable: perNode({ "cp-1": 43, "smpp-1": 27, "worker-1": 119, "worker-2": 121.5 }, GIB),
  memoryRequested: perNode({ "cp-1": 4, "smpp-1": 1, "worker-1": 119, "worker-2": 120 }, GIB),
  taints: [
    sample({ node: "cp-1", key: "node-role.kubernetes.io/control-plane", effect: "NoSchedule" }, 1),
    sample({ node: "smpp-1", key: "wavix.net/dedicated", value: "smpp", effect: "NoSchedule" }, 1)
  ],
  cordoned: perNode({ "worker-1": 0, "worker-2": 0 }),
  ...overrides
})

describe("cluster nodes", () => {
  it("marks tainted nodes as not schedulable and names the taint", () => {
    const nodes = buildClusterNodes(samples())

    expect(nodes.map(node => [node.name, node.is_schedulable])).toEqual([
      ["cp-1", false],
      ["smpp-1", false],
      ["worker-1", true],
      ["worker-2", true]
    ])
    expect(nodes.find(node => node.name === "cp-1")?.taints).toEqual([
      "node-role.kubernetes.io/control-plane:NoSchedule"
    ])
    expect(nodes.find(node => node.name === "smpp-1")?.taints).toEqual(["wavix.net/dedicated=smpp:NoSchedule"])
  })

  it("marks a cordoned node as not schedulable", () => {
    const nodes = buildClusterNodes(
      samples({ taints: [], cordoned: [sample({ node: "worker-1" }, 1), sample({ node: "worker-2" }, 0)] })
    )

    expect(nodes.find(node => node.name === "worker-1")?.is_schedulable).toBe(false)
    expect(nodes.find(node => node.name === "worker-2")?.is_schedulable).toBe(true)
  })

  it("converts memory to GiB and keeps a node without requests at zero", () => {
    const [node] = buildClusterNodes(samples({ memoryRequested: [], cpuRequested: [] }))

    expect(node).toMatchObject({ memory_requested_gib: 0, cpu_requested_cores: 0, memory_allocatable_gib: 43 })
  })

  it("sums requests and allocatable over schedulable nodes only", () => {
    expect(sumSchedulable(buildClusterNodes(samples()))).toEqual({
      cpu_requested_cores: 43,
      cpu_allocatable_cores: 102,
      memory_requested_gib: 239,
      memory_allocatable_gib: 240.5
    })
  })

  it("ignores samples without a node label", () => {
    expect(buildClusterNodes(samples({ cpuAllocatable: [sample({}, 24)] }))).toEqual([])
  })

  it("returns the first failure when any node query failed", () => {
    const failure = new Error("prometheus down")

    expect(nodesFromResults({ ...samples(), taints: failure })).toBe(failure)
  })

  it("groups requested memory by namespace in GiB", () => {
    expect(
      standMemoryByNamespace([
        sample({ namespace: "dev-ann" }, 12.5 * GIB),
        sample({ namespace: "qa1" }, 42 * GIB),
        sample({}, GIB)
      ])
    ).toEqual({ "dev-ann": 12.5, "qa1": 42 })
  })
})
