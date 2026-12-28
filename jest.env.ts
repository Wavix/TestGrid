import { randomBytes } from "crypto"

const randomCredential = () => randomBytes(32).toString("hex")

process.env.AUTH_JWT_SECRET = randomCredential()
process.env.BOOKING_API_TOKEN = randomCredential()
