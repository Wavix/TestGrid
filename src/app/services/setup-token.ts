import { createHmac } from "crypto"

import jwt from "jsonwebtoken"

import { authConfig } from "@/config/auth"

const SETUP_TOKEN_LIFETIME = "24h"

// A separate key: a login token must not set a password, and a setup token must not log in.
const setupKey = (): Buffer => createHmac("sha256", authConfig.jwtSecret).update("set-password").digest()

export interface SetupTokenPayload {
  id: number
  session_version: number
}

export const createSetupToken = ({ id, session_version }: SetupTokenPayload): string =>
  jwt.sign({ id, session_version }, setupKey(), { expiresIn: SETUP_TOKEN_LIFETIME })

export const readSetupToken = (token: string): SetupTokenPayload | null => {
  try {
    return jwt.verify(token, setupKey(), { algorithms: ["HS256"] }) as SetupTokenPayload
  } catch {
    return null
  }
}
