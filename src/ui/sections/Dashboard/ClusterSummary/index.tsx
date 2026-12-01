import classNames from "classnames"

import style from "./style.module.scss"

import type { ClusterNode, ClusterResourcesResponse } from "@/interfaces/stand-control.interface"
import type { FC } from "react"

interface Props {
  resources: ClusterResourcesResponse | null
}

const NOT_AVAILABLE = "n/a"
const HIGH_LOAD_PERCENT = 90
const PERCENT = 100

const formatValue = (value: number | null): string => (value === null ? NOT_AVAILABLE : String(value))

const memoryPercent = (node: ClusterNode): number =>
  node.memory_allocatable_gib ? Math.round((node.memory_requested_gib / node.memory_allocatable_gib) * PERCENT) : 0

const NodeRow: FC<{ node: ClusterNode }> = ({ node }) => {
  const percent = memoryPercent(node)

  return (
    <span
      className={classNames(style.node, {
        [style.unschedulable]: !node.is_schedulable,
        [style.high]: node.is_schedulable && percent >= HIGH_LOAD_PERCENT
      })}
      title={node.taints.join(", ")}
      data-id={`dashboard.clusterNode.${node.name}`}
    >
      <b>{node.name}</b>
      {node.is_schedulable ? (
        <>
          memory {node.memory_requested_gib} / {node.memory_allocatable_gib} GiB ({percent}%), CPU{" "}
          {node.cpu_requested_cores} / {node.cpu_allocatable_cores} cores
        </>
      ) : (
        <>not schedulable ({node.taints.join(", ") || "cordoned"})</>
      )}
    </span>
  )
}

export const ClusterSummary: FC<Props> = ({ resources }) => {
  if (!resources) return null

  return (
    <div className={style.clusterSummary}>
      <div className={style.totals}>
        <span className={style.title}>Cluster</span>
        <span>
          CPU used <b>{formatValue(resources.cpu_used_cores)} cores</b>
        </span>
        <span>
          CPU requested{" "}
          <b>
            {formatValue(resources.cpu_requested_cores)} / {formatValue(resources.cpu_allocatable_cores)} cores
          </b>
        </span>
        <span>
          memory used <b>{formatValue(resources.memory_used_gib)} GiB</b>
        </span>
        <span>
          memory requested{" "}
          <b>
            {formatValue(resources.memory_requested_gib)} / {formatValue(resources.memory_allocatable_gib)} GiB
          </b>
        </span>
        {resources.nodes.length > 0 && <span className={style.scope}>requests count schedulable nodes only</span>}
      </div>
      {resources.nodes.length > 0 && (
        <div className={style.nodes}>
          {resources.nodes.map(node => (
            <NodeRow key={node.name} node={node} />
          ))}
        </div>
      )}
    </div>
  )
}
