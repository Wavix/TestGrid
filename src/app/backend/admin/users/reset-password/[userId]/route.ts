import httpStatus from "http-status"
import { NextResponse } from "next/server"

import { authErrorResponse } from "@/app/backend/helpers"
import { UserService } from "@/app/services/user.service"

import type { ErrorResponse } from "@/interfaces/general.interface"
import type { UserResetPasswordResponse } from "@/interfaces/user.interface"

const userService = new UserService()

export const PATCH = async (request: Request, query: NextQuery) => await resetPassword(request, query)

const resetPassword = async (
  request: Request,
  query: NextQuery
): Promise<NextResponse<UserResetPasswordResponse | ErrorResponse>> => {
  const user = await userService.checkToken(request)

  if (user instanceof Error) return authErrorResponse(user)
  if (!user.is_admin) return NextResponse.json({ error: "Unauthorized" }, { status: httpStatus.FORBIDDEN })

  const params = await query.params
  const userId = Number(params.userId || 0)
  if (!userId)
    return NextResponse.json({ error: "User id must be a number" }, { status: httpStatus.INTERNAL_SERVER_ERROR })

  try {
    const setupToken = await userService.createSetupLinkToken({ id: userId, namespace_id: user.namespace.id })
    if (setupToken instanceof Error)
      return NextResponse.json({ error: setupToken.message }, { status: httpStatus.BAD_REQUEST })

    return NextResponse.json({ success: true, setup_token: setupToken })
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: httpStatus.BAD_REQUEST })
  }
}
