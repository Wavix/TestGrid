/* eslint-disable no-console */
import { UserService } from "@/app/services/user.service"
import { authConfig, validateAuthConfig } from "@/config/auth"

import { DB, dbCreate } from "./connect"

enum Command {
  CreateDatabase = "dbcreate",
  SetupLink = "setuplink",
  ResetPasswords = "resetpasswords"
}

const printSetupLink = async (email: string) => {
  const configError = validateAuthConfig(authConfig)
  if (configError) throw configError

  const token = await new UserService().createSetupLinkToken({ email: email || "" })
  if (token instanceof Error) throw token

  console.log(`/set-password#token=${token}`)
}

const resetAllPasswords = async () => {
  const [count] = await DB.models.User.update(
    { password: "", session_version: DB.sequelize.literal("session_version + 1") },
    { where: {} }
  )
  const admins = await DB.models.User.findAll({ where: { is_admin: true }, attributes: ["email"] })

  console.log(`Passwords reset: ${count}. Admins: ${admins.map(({ email }) => email).join(", ")}`)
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

    case Command.ResetPasswords:
      await resetAllPasswords()
      break

    default:
      console.log("Unknown command")
  }
}

main(process.argv.slice(2))
