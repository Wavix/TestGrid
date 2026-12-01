import { StandKind } from "@/interfaces/stand.interface"

import type { DashboardRepositoryItem, DashboardStandItem } from "@/app/backend/dashboard/interface"

export const DEFAULT_STAND = "qa1"

const isFree = (stand: DashboardStandItem, repository: DashboardRepositoryItem): boolean =>
  !stand.is_smoke_test && !repository.booking

export const isPersonalStand = (stand: DashboardStandItem): boolean => stand.kind === StandKind.Ephemeral

export const selectStand = (
  stands: Array<DashboardStandItem>,
  requested: string | undefined
): DashboardStandItem | undefined =>
  stands.find(stand => stand.name === requested) || stands.find(stand => stand.name === DEFAULT_STAND) || stands.at(0)

export const freeModulesCount = (stand: DashboardStandItem): number =>
  stand.repositories.filter(repository => isFree(stand, repository)).length

export const isStandFreeFor = (stand: DashboardStandItem, components: Array<string>): boolean => {
  if (!components.length || isPersonalStand(stand)) return false

  return components.every(component =>
    stand.repositories.some(repository => repository.name === component && isFree(stand, repository))
  )
}

export const ALL_OWNERS = "all"
export const NO_OWNER = "none"

export interface OwnerSummary {
  value: string
  standCount: number
  memoryGib: number
}

const MEMORY_PRECISION = 100

const ownerKey = (stand: DashboardStandItem): string => stand.owner?.toLowerCase() || NO_OWNER

export const filterByOwner = (
  stands: Array<DashboardStandItem>,
  owner: string | undefined
): Array<DashboardStandItem> => {
  if (!owner || owner === ALL_OWNERS) return stands

  return stands.filter(stand => !isPersonalStand(stand) || ownerKey(stand) === owner.toLowerCase())
}

export const summarizeOwners = (
  stands: Array<DashboardStandItem>,
  memoryByStand: Record<string, number>
): Array<OwnerSummary> => {
  const owners = stands.filter(isPersonalStand).reduce((summary, stand) => {
    const value = ownerKey(stand)
    const current = summary.get(value) || { value, standCount: 0, memoryGib: 0 }

    return summary.set(value, {
      value,
      standCount: current.standCount + 1,
      memoryGib: current.memoryGib + (memoryByStand[stand.name] || 0)
    })
  }, new Map<string, OwnerSummary>())

  return Array.from(owners.values())
    .map(owner => ({ ...owner, memoryGib: Math.round(owner.memoryGib * MEMORY_PRECISION) / MEMORY_PRECISION }))
    .sort((a, b) => b.memoryGib - a.memoryGib || a.value.localeCompare(b.value))
}
