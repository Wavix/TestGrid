import { createHash } from "crypto"

export interface AuthConfig {
  jwtSecret: string
  bookingToken: string
}

const MIN_CREDENTIAL_LENGTH = 32

// Up to 1.6.0 the source code held the JWT secret; anyone can sign an admin token with it.
const PUBLISHED_SECRET_HASHES = ["fa4ea614b852673be220c4834b54b5d1724b085ce5b16db267d70890dee0816b"]

export const authConfig: AuthConfig = {
  jwtSecret: process.env.AUTH_JWT_SECRET || "",
  bookingToken: process.env.BOOKING_API_TOKEN || ""
}

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex")

export const validateAuthConfig = (
  auth: AuthConfig,
  publishedHashes: Array<string> = PUBLISHED_SECRET_HASHES
): Error | null => {
  const variables = [
    { name: "AUTH_JWT_SECRET", value: auth.jwtSecret },
    { name: "BOOKING_API_TOKEN", value: auth.bookingToken }
  ]

  const short = variables.filter(({ value }) => value.length < MIN_CREDENTIAL_LENGTH).map(({ name }) => name)
  if (short.length) return new Error(`${short.join(", ")} must be set to at least ${MIN_CREDENTIAL_LENGTH} characters`)

  const published = variables.filter(({ value }) => publishedHashes.includes(sha256(value))).map(({ name }) => name)
  if (published.length) return new Error(`${published.join(", ")} holds a value published in the source code`)

  if (auth.jwtSecret === auth.bookingToken) return new Error("AUTH_JWT_SECRET and BOOKING_API_TOKEN must differ")

  return null
}
