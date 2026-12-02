import classNames from "classnames"
import ReactSelect from "react-select"

import { freeModulesCount, isPersonalStand } from "../standSelection"

import style from "./style.module.scss"

import type { DashboardStandItem } from "@/app/backend/dashboard/interface"
import type { FC } from "react"

interface Props {
  stands: Array<DashboardStandItem>
  selectedName: string | undefined
  highlightedNames: Array<string>
  memoryByStand: Record<string, number>
  onSelect: (name: string) => void
}

interface StandOption {
  value: string
  stand: DashboardStandItem
  isHighlighted: boolean
  memoryGib: number | undefined
}

const StandLabel: FC<StandOption> = ({ stand, isHighlighted, memoryGib }) => (
  <span className={classNames(style.option, { [style.highlighted]: isHighlighted })}>
    <span
      className={classNames(style.dot, stand.runtime_state && style[stand.runtime_state])}
      title={
        stand.runtime_state_synced_at
          ? `Checked ${new Date(stand.runtime_state_synced_at).toLocaleTimeString()}`
          : undefined
      }
    />
    <span className={style.name}>{stand.name.toUpperCase()}</span>
    {!isPersonalStand(stand) && <span className={style.free}>{freeModulesCount(stand)} free</span>}
    {isPersonalStand(stand) && memoryGib !== undefined && <span className={style.free}>{memoryGib} GiB</span>}
    {isHighlighted && <span className={style.match}>matches filter</span>}
  </span>
)

export const StandSwitcher: FC<Props> = ({ stands, selectedName, highlightedNames, memoryByStand, onSelect }) => {
  const options: Array<StandOption> = stands.map(stand => ({
    value: stand.name,
    stand,
    isHighlighted: highlightedNames.includes(stand.name),
    memoryGib: memoryByStand[stand.name]
  }))

  return (
    <div className={style.switcher} data-id="dashboard.standSwitcher">
      <span className={style.title}>Stand</span>
      <ReactSelect<StandOption>
        className={style.select}
        classNamePrefix="dropdown"
        options={options}
        value={options.find(option => option.value === selectedName) || null}
        formatOptionLabel={option => <StandLabel {...option} />}
        getOptionLabel={option => option.value}
        onChange={option => option && onSelect(option.value)}
        isSearchable
        placeholder="Select a stand"
      />
      <span className={style.count}>{stands.length} stands</span>
    </div>
  )
}
