import { createHash, timingSafeEqual } from "crypto"

import { authConfig } from "@/config/auth"

const digest = (value: string): Buffer => createHash("sha256").update(value).digest()

export const hasBookingCredentials = (request: Request): boolean => {
  const token = request.headers.get("Authorization")?.replace(/^Bearer /i, "")
  if (!token || !authConfig.bookingToken) return false

  return timingSafeEqual(digest(token), digest(authConfig.bookingToken))
}
