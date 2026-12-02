import { config } from "@/config"

import type { DashboardStandItem } from "@/app/backend/dashboard/interface"
import type { BookingAttributes } from "@/app/database/interfaces/booking.interface"
import type { LastBranchAttributes } from "@/app/database/interfaces/last-branch.interface"
import type { RepositoryAttributes } from "@/app/database/interfaces/repository.interface"
import type { StandAttributes } from "@/app/database/interfaces/stand.interface"
import type { UserAttributes } from "@/app/database/interfaces/user.interface"
import type { BaseUserResponse } from "@/interfaces/auth.interface"

export class DashboardService {
  public getDashboard(
    stands: Array<StandAttributes>,
    books: Array<BookingAttributes>,
    repositories: Array<RepositoryAttributes>,
    lastBranches: Array<LastBranchAttributes>,
    user: BaseUserResponse
  ): Array<DashboardStandItem> {
    return stands.map(stand => {
      const standBooks = books.filter(booking => booking.stand_id === stand.id)

      return {
        id: stand.id,
        name: stand.name,
        is_smoke_test: stand.is_smoke_test,
        source: stand.source,
        kind: stand.kind,
        owner: stand.owner,
        runtime_state: stand.runtime_state,
        runtime_state_synced_at: stand.runtime_state_synced_at,
        repositories: repositories.map(repo => {
          const booking = standBooks.find(item => item.repository_id === repo.id)

          const lastBranch = lastBranches.find(item => item.stand_id === stand.id && item.repository_id === repo.id)

          return {
            id: repo.id,
            name: repo.name,
            last_branch: lastBranch?.branch_name ?? null,
            booking: booking
              ? {
                  id: booking.id,
                  created_at: booking.created_at,
                  can_release: booking.user?.id === user.id || user.is_admin,
                  branch_name: booking.branch_name,
                  task_name: this.getJiraTaskName(booking.branch_name),
                  user: booking.user as UserAttributes
                }
              : null
          }
        })
      }
    })
  }

  private getJiraTaskName(branchName: string): string | null {
    const regex = /([A-Za-z]+-\d+)/
    const match = branchName.match(regex)

    if (match) {
      const jiraTaskName = match[0].toUpperCase()
      const { jiraTaskReplaceFrom, jiraTaskReplaceTo } = config

      if (jiraTaskReplaceFrom && jiraTaskReplaceTo) {
        return jiraTaskName.replaceAll(jiraTaskReplaceFrom.toUpperCase(), jiraTaskReplaceTo.toUpperCase())
      }

      return jiraTaskName
    }

    return null
  }
}
