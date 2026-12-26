import { createHmac } from "crypto"

import jwt from "jsonwebtoken"

import { authConfig } from "@/config/auth"

const SETUP_TOKEN_LIFETIME = "24h"

// A separate key: a login token must not set a password, and a setup token must not log in.
const setupKey = (): Buffer => createHmac("sha256", authConfig.jwtSecret).update("set-password").digest()

export const createSetupToken = (userId: number): string =>
  jwt.sign({ id: userId }, setupKey(), { expiresIn: SETUP_TOKEN_LIFETIME })

export const userIdFromSetupToken = (token: string): number | null => {
  try {
    return (jwt.verify(token, setupKey(), { algorithms: ["HS256"] }) as { id: number }).id
  } catch {
    return null
  }
}
