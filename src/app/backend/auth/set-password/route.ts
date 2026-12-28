import httpStatus from "http-status"
import { NextResponse } from "next/server"

import { getBodyPayload } from "@/app/backend/helpers"
import { UserService } from "@/app/services/user.service"

const MIN_PASSWORD_LENGTH = 6

const userService = new UserService()

export const POST = async (request: Request) => await setPassword(request)

const setPassword = async (request: Request) => {
  try {
    const payload = await getBodyPayload(request)

    const { token, password } = payload

    if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH)
      return NextResponse.json(
        { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long` },
        { status: httpStatus.BAD_REQUEST }
      )

    const user = await userService.setPassword(token, password)
    if (user instanceof Error)
      return NextResponse.json(
        { error: "The link is wrong or expired. Ask an admin for a new one" },
        { status: httpStatus.UNAUTHORIZED }
      )

    return NextResponse.json({ user })
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: httpStatus.FORBIDDEN })
  }
}
