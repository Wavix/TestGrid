import { createHash } from "crypto"

import { validateAuthConfig } from "./auth"

const VALID = { jwtSecret: "a".repeat(32), bookingToken: "b".repeat(32) }

describe("Auth config", () => {
  it("accepts two long, different values", () => {
    expect(validateAuthConfig(VALID)).toBeNull()
  })

  it("names every missing or short variable without its value", () => {
    const error = validateAuthConfig({ jwtSecret: "", bookingToken: "too-short" })

    expect(error?.message).toContain("AUTH_JWT_SECRET")
    expect(error?.message).toContain("BOOKING_API_TOKEN")
    expect(error?.message).not.toContain("too-short")
  })

  it("refuses the same value for both", () => {
    expect(validateAuthConfig({ ...VALID, bookingToken: VALID.jwtSecret })).toBeInstanceOf(Error)
  })

  it.each(["jwtSecret", "bookingToken"] as const)("refuses a published value as %s", field => {
    const published = "published-in-the-source-code-of-testgrid"
    const hashes = [createHash("sha256").update(published).digest("hex")]

    expect(validateAuthConfig({ ...VALID, [field]: published }, hashes)).toBeInstanceOf(Error)
    expect(validateAuthConfig(VALID, hashes)).toBeNull()
  })
})
