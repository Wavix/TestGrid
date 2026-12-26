import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import { Op } from "sequelize"

import { DB } from "../database"

import { authConfig } from "@/config/auth"

import { TokenCheckUnavailableError } from "./auth-error"
import { createSetupToken, readSetupToken } from "./setup-token"

import type { NamespaceAttributes } from "@/app/database/interfaces/namespace.interface"
import type { UserAttributes, UserCreationAttributes, UserInstance } from "@/app/database/interfaces/user.interface"
import type {
  BaseUserResponse,
  UserAuthFirstLoginResponse,
  UserListItem,
  UserResponseWithNameSpace,
  UserResponseWithToken
} from "@/interfaces/auth.interface"
import type { UserDetails } from "@/interfaces/user.interface"
import type { OrderItem, WhereOptions } from "sequelize"

type LoginTokenPayload = BaseUserResponse & Pick<UserAttributes, "session_version">

const endedAccess = () => ({ password: "", session_version: DB.sequelize.literal("session_version + 1") })

export class UserService {
  private saltRounds = 10

  public async getOrCreateUser(data: UserCreationAttributes): Promise<UserAttributes | Error> {
    try {
      const hashedPassword = data.password ? await this.getHashedPassword(data.password) : ""

      const nameOwner = await DB.models.User.findOne({ where: { name: data.name } })
      const isNameTaken = !!nameOwner && nameOwner.email !== data.email
      const name = isNameTaken ? `${data.name} (${data.email})` : data.name

      const [item, created] = await DB.models.User.findOrCreate({
        where: {
          email: data.email
        },
        defaults: { ...data, name, password: hashedPassword }
      })

      if (!created && !item) return new Error("User creation failed")

      return item
    } catch (error) {
      return error as Error
    }
  }

  public async getUsersList(namespaceId: number, order?: Array<OrderItem>): Promise<Array<UserListItem> | Error> {
    try {
      const users = await DB.models.User.findAll({
        where: { namespace_id: namespaceId },
        include: {
          model: DB.models.Namespace,
          as: "namespace",
          attributes: ["id", "name"]
        },
        ...(order && { order })
      })

      return users.map(user => this.formatUserDetails(user))
    } catch (e) {
      return e as Error
    }
  }

  public async setPassword(setupToken: string, password: string): Promise<UserResponseWithToken | Error> {
    const payload = readSetupToken(setupToken)
    if (!payload) return new Error("Invalid setup token")

    const { id, session_version } = payload

    try {
      const [updated] = await DB.models.User.update(
        { password: await this.getHashedPassword(password), session_version: session_version + 1 },
        { where: { id, session_version, password: "", is_active: true } }
      )
      if (!updated) return new Error("Invalid setup token")

      const user = await this.findUser({ id })
      if (user instanceof Error) return user

      const token = this.generateToken({ ...user.toJSON(), session_version: session_version + 1 })

      return this.formatUserResponseWithToken(user, token)
    } catch (e) {
      return e as Error
    }
  }

  public async updateUser(payload: UserAttributes, userId: number, namespaceId: number): Promise<UserDetails | Error> {
    try {
      const user = await this.findUser({ id: userId, namespace_id: namespaceId })
      if (user instanceof Error) return user

      const updatePayload = {
        name: payload?.name ? payload.name : user.name,
        is_admin: "is_admin" in payload ? payload.is_admin : user.is_admin,
        is_active: "is_active" in payload ? payload.is_active : user.is_active
      }

      const isReactivated = updatePayload.is_active && !user.is_active
      const updatedUser = await user.update({ ...updatePayload, ...(isReactivated && endedAccess()) })

      return this.formatUserDetails(updatedUser)
    } catch (e) {
      return e as Error
    }
  }

  public async getUserById(userId: number, namespaceId: number): Promise<UserDetails | Error> {
    try {
      const user = await this.findUser({ id: userId, namespace_id: namespaceId })
      if (user instanceof Error) return user

      return this.formatUserDetails(user)
    } catch (e) {
      return e as Error
    }
  }

  public async resetPasswords(where: WhereOptions<UserAttributes>): Promise<number> {
    const [count] = await DB.models.User.update(endedAccess(), { where })

    return count
  }

  public async makeAdmin(email: string): Promise<boolean> {
    await DB.models.User.update(
      { is_admin: true, is_active: true, ...endedAccess() },
      { where: { email, [Op.or]: [{ is_admin: false }, { is_active: false }] } }
    )

    return !!(await DB.models.User.count({ where: { email } }))
  }

  public async createSetupLinkToken(where: WhereOptions<UserAttributes>): Promise<string | Error> {
    try {
      const count = await this.resetPasswords({ ...where, is_active: true })
      if (!count) return new Error("Active user not found")

      const user = await this.findUser(where)
      if (user instanceof Error) return user

      return createSetupToken(user)
    } catch (e) {
      return e as Error
    }
  }

  public async auth(email: string, password: string): Promise<UserResponseWithToken | Error> {
    try {
      const user = await DB.models.User.findOne({
        where: { email },
        include: {
          model: DB.models.Namespace,
          as: "namespace",
          attributes: ["id", "name"]
        },
        attributes: ["id", "email", "is_admin", "is_active", "password", "name", "session_version"]
      })

      if (user instanceof Error) return user

      if (!user || !user.is_active) throw new Error("Wrong login or password")
      if (!user.namespace) throw new Error("Namespace not found")

      const isPasswordMatch = await bcrypt.compare(password, user.password)

      if (!isPasswordMatch) throw new Error("Wrong login or password")

      const token = this.generateToken(user)

      return this.formatUserResponseWithToken(user, token)
    } catch {
      throw new Error("Wrong login or password")
    }
  }

  public async checkIsFirstLogin(email: string): Promise<UserAuthFirstLoginResponse | Error> {
    try {
      const user = await DB.models.User.findOne({ where: { email } })
      if (user instanceof Error) return user

      if (!user || !user.is_active) throw new Error("Wrong login or password")

      return {
        is_first_login: !user.password
      }
    } catch {
      throw new Error("Wrong login or password")
    }
  }

  public async checkToken(request: Request): Promise<UserResponseWithNameSpace | Error> {
    const token = request.headers.get("Authorization")?.replace("Bearer ", "")
    const payload = token ? this.readLoginToken(token) : null
    if (!payload) return new Error("Invalid token")

    try {
      const user = await DB.models.User.findByPk(payload.id, {
        include: {
          model: DB.models.Namespace,
          as: "namespace",
          attributes: ["id", "name"]
        }
      })
      if (!user || !user.is_active || !user.namespace) return new Error("User not found")
      if (user.session_version !== payload.session_version) return new Error("Invalid token")

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        namespace: {
          id: user.namespace.id,
          name: user.namespace.name
        },
        is_admin: user.is_admin
      }
    } catch {
      return new TokenCheckUnavailableError()
    }
  }

  private readLoginToken(token: string): LoginTokenPayload | null {
    try {
      return jwt.verify(token, authConfig.jwtSecret, { algorithms: ["HS256"] }) as LoginTokenPayload
    } catch {
      return null
    }
  }

  private async getHashedPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, this.saltRounds)
  }

  private generateToken = ({ id, email, is_admin, name, session_version }: UserAttributes) => {
    return jwt.sign({ id, email, is_admin, name, session_version }, authConfig.jwtSecret, { expiresIn: "90d" })
  }

  private async findUser(where: WhereOptions<UserAttributes>): Promise<UserInstance | Error> {
    try {
      const user = await DB.models.User.findOne({
        where,
        include: {
          model: DB.models.Namespace,
          as: "namespace",
          attributes: ["id", "name"]
        }
      })
      if (!user) return new Error("User not found")

      return user
    } catch (error) {
      return error as Error
    }
  }

  private formatUserDetails(user: UserAttributes): UserDetails {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      is_admin: user.is_admin,
      is_active: user.is_active,
      created_at: user.created_at,
      namespace: user.namespace
        ? {
            id: user.namespace.id,
            name: user.namespace.name
          }
        : null
    }
  }

  private formatUserResponseWithToken(user: UserAttributes, token: string): UserResponseWithToken {
    return {
      id: user.id,
      email: user.email,
      namespace: user.namespace as NamespaceAttributes,
      name: user.name,
      is_admin: user.is_admin,
      token
    }
  }
}
