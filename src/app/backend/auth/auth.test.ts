import jwt from "jsonwebtoken"

import { DB } from "@/app/database"
import { UserService } from "@/app/services/user.service"
import { destroy } from "@/helpers/jest"
import RequestHelper from "@/helpers/tests/request.helper"
import User from "@/helpers/tests/user.helper"

import { POST, GET } from "./route"
import { POST as setPassword } from "./set-password/route"

// yarn test src/app/backend/auth/auth.test.ts

describe("Backend auth", () => {
  it("Auth test", async () => {
    const password = "test"
    const user = await new User().create({ email: "1@test.wavix", name: "1@test", password })
    if (!user.data) throw new Error()

    const payload = {
      email: user.data.email,
      password
    }

    const requestHelper = new RequestHelper(user.token)
    const request = requestHelper.postRequest(payload)

    const response = await POST(request)

    await user.destroy()

    expect(response.status).toBe(200)

    const body = await response.json()

    expect(body.user).toBeDefined()
    expect(body.user.id).toBe(user.id)
  })

  it("Get token test", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()

    const requestHelper = new RequestHelper(user.token)
    const { request } = requestHelper.getRequest()

    const response = await GET(request)

    await user.destroy()

    expect(response.status).toBe(200)

    const { user: body } = await response.json()

    expect(body.name).toBe(user.data.name)
    expect(body.email).toBe(user.data.email)
    expect(body.is_admin).toBe(user.data.is_admin)

    expect(body.namespace.id).toBe(user.data.namespace_id)
    expect(body.namespace.name).toBe(user.data.namespace?.name)
  })

  describe("set password", () => {
    let user: User

    beforeEach(async () => {
      user = await new User().create({ email: "first-login@test.wavix", name: "First login" })
    })

    afterEach(async () => {
      jest.useRealTimers()
      await user.destroy()
    })

    const newLink = async () => {
      const link = await new UserService().createSetupLinkToken({ id: user.id })
      if (link instanceof Error) throw link
      return link
    }
    const submit = (body: Record<string, unknown>) => setPassword(new RequestHelper().postRequest(body))
    const storedPassword = async () => (await DB.models.User.findByPk(user.id))?.password

    it("sets the first password with a setup token and logs the user in", async () => {
      const response = await submit({ token: await newLink(), password: "test-password" })

      expect(response.status).toBe(200)
      const { user: body } = await response.json()
      expect(body.email).toBe("first-login@test.wavix")
      expect(await storedPassword()).not.toBe("")
      expect((await GET(new RequestHelper(body.token).getRequest().request)).status).toBe(200)
    })

    it.each([
      ["only an email", () => ({ email: "first-login@test.wavix" })],
      ["a login token", () => ({ token: user.token })],
      ["a token signed with another secret", () => ({ token: jwt.sign({ id: user.id }, "another secret") })],
      ["a malformed token", () => ({ token: { id: user.id } })]
    ])("answers 401 to %s and keeps the account without a password", async (_, body) => {
      const response = await submit({ ...body(), password: "test-password" })

      expect(response.status).toBe(401)
      expect(await storedPassword()).toBe("")
    })

    it("answers 401 to an expired setup token", async () => {
      const token = await newLink()
      jest.useFakeTimers({ now: Date.now() + 25 * 60 * 60 * 1000, doNotFake: ["nextTick", "setImmediate"] })

      expect((await submit({ token, password: "test-password" })).status).toBe(401)
    })

    it("refuses a second use of a setup token", async () => {
      const token = await newLink()
      await submit({ token, password: "test-password" })
      const first = await storedPassword()

      expect((await submit({ token, password: "other-password" })).status).toBe(401)
      expect(await storedPassword()).toBe(first)
    })

    it("refuses a used setup token after the next password reset", async () => {
      const token = await newLink()
      await submit({ token, password: "test-password" })
      await newLink()

      expect((await submit({ token, password: "other-password" })).status).toBe(401)
      expect(await storedPassword()).toBe("")
    })

    it("accepts one of two parallel uses of a setup token", async () => {
      const token = await newLink()
      const responses = await Promise.all([
        submit({ token, password: "test-password" }),
        submit({ token, password: "other-password" })
      ])

      expect(responses.map(response => response.status).sort()).toEqual([200, 401])
    })

    it("does not log in when a reset lands while the password is being set", async () => {
      const token = await newLink()
      const findOne = DB.models.User.findOne.bind(DB.models.User)
      const spy = jest.spyOn(DB.models.User, "findOne").mockImplementationOnce(async options => {
        await new UserService().resetPasswords({ id: user.id })
        return findOne(options)
      })

      const { user: body } = await (await submit({ token, password: "test-password" })).json()
      spy.mockRestore()

      expect((await GET(new RequestHelper(body.token).getRequest().request)).status).toBe(401)
    })

    describe("makeAdmin", () => {
      const makeAdmin = (email = "first-login@test.wavix") => new UserService().makeAdmin(email)
      const setUser = async (values: { is_active: boolean; is_admin: boolean }) => {
        await submit({ token: await newLink(), password: "test-password" })
        await DB.models.User.update(values, { where: { id: user.id } })
        return await DB.models.User.findByPk(user.id, { raw: true })
      }

      it.each([
        ["a deactivated admin", { is_active: false, is_admin: true }],
        ["a user without rights", { is_active: true, is_admin: false }]
      ])("makes %s an active admin and ends the old password and sessions", async (_, values) => {
        const before = await setUser(values)

        expect(await makeAdmin()).toBe(true)
        expect(await DB.models.User.findByPk(user.id)).toMatchObject({
          is_active: true,
          is_admin: true,
          password: "",
          session_version: (before?.session_version ?? 0) + 1
        })
      })

      it("leaves an active admin as is", async () => {
        const before = await setUser({ is_active: true, is_admin: true })

        expect(await makeAdmin()).toBe(true)
        expect(await DB.models.User.findByPk(user.id, { raw: true })).toEqual(before)
      })

      it("reports an unknown email", async () => {
        expect(await makeAdmin("nobody@test.wavix")).toBe(false)
      })
    })

    it("does not create a link for a deactivated user", async () => {
      await DB.models.User.update({ is_active: false }, { where: { id: user.id } })

      expect(await new UserService().createSetupLinkToken({ id: user.id })).toBeInstanceOf(Error)
    })

    it("resets every password with one call", async () => {
      await submit({ token: await newLink(), password: "test-password" })

      expect(await new UserService().resetPasswords({})).toBeGreaterThan(0)
      expect(await storedPassword()).toBe("")
    })

    it("ends the sessions of the user when the password is reset", async () => {
      const { request } = new RequestHelper(user.token).getRequest()
      expect((await GET(request)).status).toBe(200)

      await newLink()

      expect((await GET(new RequestHelper(user.token).getRequest().request)).status).toBe(401)
    })

    it.each(["", "short", undefined])("answers 400 to the password %p", async password => {
      expect((await submit({ token: await newLink(), password })).status).toBe(400)
      expect(await storedPassword()).toBe("")
    })

    it("does not accept a setup token as a login token", async () => {
      const { request } = new RequestHelper(await newLink()).getRequest()

      expect((await GET(request)).status).toBe(401)
    })
  })
})

afterAll(async () => {
  await destroy()
})
