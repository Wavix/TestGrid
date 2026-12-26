/* eslint-disable no-console */
import { createSetupToken } from "@/app/services/setup-token"
import { authConfig, validateAuthConfig } from "@/config/auth"

import { DB, dbCreate } from "./connect"

enum Command {
  CreateDatabase = "dbcreate",
  SetupLink = "setuplink"
}

const printSetupLink = async (email: string) => {
  const configError = validateAuthConfig(authConfig)
  if (configError) throw configError

  const user = await DB.models.User.findOne({ where: { email: email || "" } })
  if (!user) throw new Error(`User ${email} not found`)
  if (user.password) throw new Error(`${email} already has a password`)

  console.log(`/set-password#token=${createSetupToken(user.id)}`)
}

const main = async (args: Array<string>) => {
  const command = args[0]

  switch (command) {
    case Command.CreateDatabase:
      await dbCreate()
      break

    case Command.SetupLink:
      await printSetupLink(args[1])
      break

    default:
      console.log("Unknown command")
  }
}

main(process.argv.slice(2))
