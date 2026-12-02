import { CategoryScale, Chart as ChartJS, Filler, LinearScale, LineElement, PointElement, Tooltip } from "chart.js"
import classNames from "classnames"
import { useContext, useMemo } from "react"
import { Line } from "react-chartjs-2"

import { useClusterHistory } from "../useClusterHistory"

import { ThemeContext } from "@/ui/ThemeContext"

import style from "./style.module.scss"

import type { ClusterHistoryPoint, ClusterResourcesResponse } from "@/interfaces/stand-control.interface"
import type { ChartOptions } from "chart.js"
import type { FC } from "react"

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

interface Props {
  resources: ClusterResourcesResponse | null
}

interface LoadCardProps {
  label: string
  used: number | null
  requested: number | null
  total: number | null
  unit: string
  history: Array<ClusterHistoryPoint>
}

enum Level {
  Normal = "normal",
  Warning = "warning",
  High = "high"
}

const PERCENT = 100
const WARNING_PERCENT = 70
const HIGH_PERCENT = 90
const NOT_AVAILABLE = "n/a"
const SECONDS_TO_MS = 1000

const LEVEL_COLOR_VARIABLE: Record<Level, string> = {
  [Level.Normal]: "--tg-success",
  [Level.Warning]: "--tg-warning",
  [Level.High]: "--tg-danger"
}

const percentOf = (value: number | null, total: number | null): number | null =>
  value === null || !total ? null : Math.round((value / total) * PERCENT)

const levelOf = (percent: number | null): Level => {
  if (percent !== null && percent >= HIGH_PERCENT) return Level.High
  if (percent !== null && percent >= WARNING_PERCENT) return Level.Warning

  return Level.Normal
}

const cssColor = (variable: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(variable).trim()

const timeLabel = (seconds: number): string =>
  new Date(seconds * SECONDS_TO_MS).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

const CHART_OPTIONS: ChartOptions<"line"> = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { display: false },
    y: { display: false, min: 0, max: PERCENT }
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      displayColors: false,
      callbacks: { label: item => `${item.dataset.label}: ${item.formattedValue}%` }
    }
  },
  elements: { point: { radius: 0, hoverRadius: 3 }, line: { borderWidth: 1.5, tension: 0.3 } }
}

const LoadCard: FC<LoadCardProps> = ({ label, used, requested, total, unit, history }) => {
  const { theme } = useContext(ThemeContext)
  const usedPercent = percentOf(used, total)
  const requestedPercent = percentOf(requested, total)
  const level = levelOf(usedPercent)

  const data = useMemo(() => {
    const color = cssColor(LEVEL_COLOR_VARIABLE[level])
    const muted = cssColor("--tg-muted-foreground")

    return {
      labels: history.map(point => timeLabel(point.time)),
      datasets: [
        {
          label: "Used",
          data: history.map(point => point.value),
          borderColor: color,
          backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
          fill: true
        },
        {
          label: "Requested",
          data: history.map(() => requestedPercent),
          borderColor: muted,
          borderDash: [4, 4],
          borderWidth: 1,
          fill: false
        }
      ]
    }
  }, [history, level, requestedPercent, theme])

  return (
    <div className={style.card} data-id={`dashboard.clusterLoad.${label.toLowerCase()}`}>
      <div className={style.header}>
        <span className={style.label}>{label}</span>
        <span className={classNames(style.percent, style[level])}>
          {usedPercent === null ? NOT_AVAILABLE : `${usedPercent}%`}
        </span>
        <span className={style.details}>
          {used ?? NOT_AVAILABLE} / {total ?? NOT_AVAILABLE} {unit}
          {requestedPercent !== null && ` · requested ${requestedPercent}%`}
        </span>
        <span className={style.window}>1h</span>
      </div>
      <div className={style.chart}>
        <Line data={data} options={CHART_OPTIONS} />
      </div>
    </div>
  )
}

export const ClusterSummary: FC<Props> = ({ resources }) => {
  const history = useClusterHistory()

  if (!resources) return null

  return (
    <section className={style.clusterSummary}>
      <LoadCard
        label="CPU"
        used={resources.cpu_used_cores}
        requested={resources.cpu_requested_cores}
        total={resources.cpu_allocatable_cores}
        unit="cores"
        history={history?.cpu_used_percent || []}
      />
      <LoadCard
        label="MEM"
        used={resources.memory_used_gib}
        requested={resources.memory_requested_gib}
        total={resources.memory_allocatable_gib}
        unit="GiB"
        history={history?.memory_used_percent || []}
      />
    </section>
  )
}
