import httpStatus from "http-status"
import { NextResponse } from "next/server"

import { getBodyPayload } from "@/app/backend/helpers"
import { userIdFromSetupToken } from "@/app/services/setup-token"
import { UserService } from "@/app/services/user.service"

const userService = new UserService()

export const POST = async (request: Request) => await setPassword(request)

const setPassword = async (request: Request) => {
  try {
    const payload = await getBodyPayload(request)

    const { token, password } = payload

    const userId = userIdFromSetupToken(token)
    if (userId === null)
      return NextResponse.json(
        { error: "The link is wrong or expired. Ask an admin for a new one" },
        { status: httpStatus.UNAUTHORIZED }
      )

    const user = await userService.setPassword(userId, password)
    if (user instanceof Error) return NextResponse.json({ error: user.message }, { status: httpStatus.FORBIDDEN })

    return NextResponse.json({ user })
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: httpStatus.FORBIDDEN })
  }
}
