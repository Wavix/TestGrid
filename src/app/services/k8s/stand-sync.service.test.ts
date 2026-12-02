import { DB } from "@/app/database"
import { destroy } from "@/helpers/jest"
import { StandRuntimeState, WorkloadKind } from "@/interfaces/stand-control.interface"
import { StandKind, StandSource } from "@/interfaces/stand.interface"

import { StandSyncService } from "./stand-sync.service"

import type { ClusterClient, ClusterStand, ClusterWorkload } from "./cluster.client"

const shared = (name: string): ClusterStand => ({ name, kind: StandKind.Permanent, owner: null })

const clusterWith = (
  result: Array<string | ClusterStand> | Error,
  workloads: Record<string, Array<ClusterWorkload> | Error> = {}
): ClusterClient => ({
  listStands: async () =>
    result instanceof Error ? result : result.map(stand => (typeof stand === "string" ? shared(stand) : stand)),
  listWorkloads: async namespace => workloads[namespace] || []
})

const workload = (name: string, desired: number, ready: number): ClusterWorkload => ({
  kind: WorkloadKind.Deployment,
  name,
  application: null,
  desired,
  ready
})

const runtimeStates = async (namespaceId: number): Promise<Record<string, string | null>> => {
  const stands = await DB.models.Stand.findAll({ where: { namespace_id: namespaceId } })

  return Object.fromEntries(stands.map(stand => [stand.name, stand.runtime_state]))
}

const standsBySource = async (namespaceId: number): Promise<Record<string, string>> => {
  const stands = await DB.models.Stand.findAll({ where: { namespace_id: namespaceId } })

  return Object.fromEntries(stands.map(stand => [stand.name, stand.source]))
}

describe("Kubernetes stand sync", () => {
  let namespaceId: number

  beforeEach(async () => {
    const namespace = await DB.models.Namespace.create({ name: "k8s sync namespace" })
    namespaceId = namespace.id
  })

  afterEach(async () => {
    await DB.models.Stand.destroy({ where: { namespace_id: namespaceId } })
    await DB.models.Namespace.destroy({ where: { id: namespaceId } })
  })

  it("creates a k8s stand for every stand found in the cluster", async () => {
    const result = await new StandSyncService(clusterWith(["sync-qa1", "sync-qa2"])).syncNamespaceStands(namespaceId)

    expect(result).toBeNull()
    expect(await standsBySource(namespaceId)).toEqual({
      "sync-qa1": StandSource.K8s,
      "sync-qa2": StandSource.K8s
    })
  })

  it("turns a manual stand with a cluster stand's name into a k8s stand, keeping its id", async () => {
    const manual = await DB.models.Stand.create({ name: "sync-qa1", namespace_id: namespaceId })

    await new StandSyncService(clusterWith(["sync-qa1"])).syncNamespaceStands(namespaceId)

    const stands = await DB.models.Stand.findAll({ where: { namespace_id: namespaceId } })
    expect(stands).toHaveLength(1)
    expect(stands[0].id).toBe(manual.id)
    expect(stands[0].source).toBe(StandSource.K8s)
  })

  it("removes k8s stands that left the cluster and keeps manual stands", async () => {
    await DB.models.Stand.create({ name: "sync-swarm", namespace_id: namespaceId })
    await new StandSyncService(clusterWith(["sync-qa1", "sync-qa2"])).syncNamespaceStands(namespaceId)

    await new StandSyncService(clusterWith(["sync-qa2"])).syncNamespaceStands(namespaceId)

    expect(await standsBySource(namespaceId)).toEqual({
      "sync-qa2": StandSource.K8s,
      "sync-swarm": StandSource.Manual
    })
  })

  it("changes nothing when the cluster cannot be read", async () => {
    await new StandSyncService(clusterWith(["sync-qa1"])).syncNamespaceStands(namespaceId)

    const result = await new StandSyncService(clusterWith(new Error("cluster unreachable"))).syncNamespaceStands(
      namespaceId
    )

    expect(result).toBeInstanceOf(Error)
    expect(await standsBySource(namespaceId)).toEqual({ "sync-qa1": StandSource.K8s })
  })

  it("stores the kind and owner of a personal stand and follows later changes", async () => {
    const personal = { name: "sync-dev", kind: StandKind.Ephemeral, owner: "ann@example.org" }
    await new StandSyncService(clusterWith([personal])).syncNamespaceStands(namespaceId)

    const created = await DB.models.Stand.findOne({ where: { name: "sync-dev", namespace_id: namespaceId } })
    expect(created?.kind).toBe(StandKind.Ephemeral)
    expect(created?.owner).toBe("ann@example.org")

    await new StandSyncService(clusterWith([{ ...personal, owner: "john@example.org" }])).syncNamespaceStands(
      namespaceId
    )

    const updated = await DB.models.Stand.findOne({ where: { name: "sync-dev", namespace_id: namespaceId } })
    expect(updated?.id).toBe(created?.id)
    expect(updated?.owner).toBe("john@example.org")
  })

  it("keeps a stand without a kind label permanent and without an owner", async () => {
    await new StandSyncService(clusterWith(["sync-qa1"])).syncNamespaceStands(namespaceId)

    const stand = await DB.models.Stand.findOne({ where: { name: "sync-qa1", namespace_id: namespaceId } })
    expect(stand?.kind).toBe(StandKind.Permanent)
    expect(stand?.owner).toBeNull()
  })

  it("stores the runtime state of every k8s stand", async () => {
    const cluster = clusterWith(["sync-up", "sync-down", "sync-broken"], {
      "sync-up": [workload("api", 1, 1)],
      "sync-down": [workload("api", 0, 0)],
      "sync-broken": [workload("api", 2, 1)]
    })
    await DB.models.Stand.create({ name: "sync-swarm", namespace_id: namespaceId })
    const service = new StandSyncService(cluster)
    await service.syncNamespaceStands(namespaceId)

    const errors = await service.syncRuntimeStates(namespaceId)

    expect(errors).toEqual([])
    expect(await runtimeStates(namespaceId)).toEqual({
      "sync-up": StandRuntimeState.Running,
      "sync-down": StandRuntimeState.Stopped,
      "sync-broken": StandRuntimeState.Degraded,
      "sync-swarm": null
    })
  })

  it("keeps the last known state of a stand whose workloads cannot be read", async () => {
    const service = new StandSyncService(clusterWith(["sync-qa1"], { "sync-qa1": [workload("api", 1, 1)] }))
    await service.syncNamespaceStands(namespaceId)
    await service.syncRuntimeStates(namespaceId)

    const errors = await new StandSyncService(
      clusterWith(["sync-qa1"], { "sync-qa1": new Error("forbidden") })
    ).syncRuntimeStates(namespaceId)

    expect(errors.map(error => error.message)).toEqual(["sync-qa1: forbidden"])
    expect(await runtimeStates(namespaceId)).toEqual({ "sync-qa1": StandRuntimeState.Running })
  })

  it("leaves another namespace's stands alone", async () => {
    const other = await DB.models.Namespace.create({ name: "k8s sync other namespace" })
    await new StandSyncService(clusterWith(["sync-other"])).syncNamespaceStands(other.id)

    await new StandSyncService(clusterWith([])).syncNamespaceStands(namespaceId)

    const otherStands = await standsBySource(other.id)
    await DB.models.Stand.destroy({ where: { namespace_id: other.id } })
    await DB.models.Namespace.destroy({ where: { id: other.id } })

    expect(otherStands).toEqual({ "sync-other": StandSource.K8s })
  })
})

afterAll(async () => {
  await destroy()
})
