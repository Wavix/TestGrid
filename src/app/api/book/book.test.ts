import jwt from "jsonwebtoken"

import { DB } from "@/app/database"
import { authConfig } from "@/config/auth"
import { destroy } from "@/helpers/jest"
import Booking from "@/helpers/tests/booking.helper"
import Repository from "@/helpers/tests/repository.helper"
import RequestHelper from "@/helpers/tests/request.helper"
import Stand from "@/helpers/tests/stand.helper"
import User from "@/helpers/tests/user.helper"

import { POST } from "./route"

// yarn test src/app/api/book/book.test.ts

const UNAUTHORIZED_NAMESPACE = "unauthorized-namespace"

const bookingRequest = (token?: string) =>
  new RequestHelper(token).postRequest({
    user_name: "Intruder",
    user_email: "intruder@test.wavix",
    namespace: UNAUTHORIZED_NAMESPACE,
    repository: "backend",
    stand: "unauthorized-stand",
    branch: "test/test"
  })

describe("Api Book credentials", () => {
  const userToken = jwt.sign({ id: 1, is_admin: true }, authConfig.jwtSecret)

  it.each([
    ["no token", undefined],
    ["a wrong token of the same length", "0".repeat(authConfig.bookingToken.length)],
    ["a prefix of the token", authConfig.bookingToken.slice(0, -1)],
    ["a user's token", userToken]
  ])("refuses a booking with %s and creates nothing", async (_, token) => {
    const response = await POST(bookingRequest(token))
    if (response instanceof Error) throw response

    expect(response.status).toBe(401)
    expect(await DB.models.Namespace.count({ where: { name: UNAUTHORIZED_NAMESPACE } })).toBe(0)
    expect(await DB.models.Stand.count({ where: { name: "unauthorized-stand" } })).toBe(0)
    expect(await DB.models.User.count({ where: { email: "intruder@test.wavix" } })).toBe(0)
  })

  it("refuses every booking while no token is configured", async () => {
    const { bookingToken } = authConfig
    authConfig.bookingToken = ""
    const response = await POST(bookingRequest(""))
    authConfig.bookingToken = bookingToken
    if (response instanceof Error) throw response

    expect(response.status).toBe(401)
  })

  it("answers with the separator that pipelines read as a refusal", async () => {
    const response = await POST(bookingRequest())
    if (response instanceof Error) throw response

    expect((await response.json()).error).toMatch(/^1\|.+/)
  })
})

describe("Api Book", () => {
  it("Book test", async () => {
    const user = await new User().create()
    if (!user.data || !user.data.namespace) throw new Error()

    const stand = await new Stand(user.data.namespace_id).create()
    const repository = await new Repository(user.data.namespace_id).create()

    const requestHelper = new RequestHelper(authConfig.bookingToken)

    const payload = {
      user_name: user.data.name,
      user_email: user.data.email,
      namespace: user.data.namespace.name,
      repository: repository.data?.name,
      stand: stand.data?.name,
      branch: "test/test"
    }

    const request = requestHelper.postRequest(payload)
    const response = await POST(request)

    await stand.destroy()
    await repository.destroy()
    await user.destroy()

    expect(response instanceof Error).toBe(false)
    if (response instanceof Error) return

    expect(response.status).toBe(200)

    const body = await response.json()
    expect(body).toBe("Success!")
  })

  it("answers 500 when the booking could not be stored", async () => {
    const user = await new User().create()
    if (!user.data || !user.data.namespace) throw new Error()
    const stand = await new Stand(user.data.namespace_id).create()
    const create = jest.spyOn(DB.models.Booking, "create").mockRejectedValue(new Error("database is locked"))

    const response = await POST(
      new RequestHelper(authConfig.bookingToken).postRequest({
        user_name: user.data.name,
        user_email: user.data.email,
        namespace: user.data.namespace.name,
        repository: "backend",
        stand: stand.data?.name,
        branch: "test/test"
      })
    )

    create.mockRestore()
    await stand.destroy()
    await user.destroy()

    if (response instanceof Error) throw response
    expect(response.status).toBe(500)
  })

  it("books for a new user whose name another user has", async () => {
    const user = await new User().create()
    if (!user.data || !user.data.namespace) throw new Error()
    const stand = await new Stand(user.data.namespace_id).create()

    const response = await POST(
      new RequestHelper(authConfig.bookingToken).postRequest({
        user_name: user.data.name,
        user_email: "namesake@test.wavix",
        namespace: user.data.namespace.name,
        repository: "backend",
        stand: stand.data?.name,
        branch: "test/test"
      })
    )
    const namesake = await DB.models.User.findOne({ where: { email: "namesake@test.wavix" } })

    await namesake?.destroy()
    await stand.destroy()
    await user.destroy()

    if (response instanceof Error) throw response
    expect(await response.json()).toBe("Success!")
    expect(namesake?.name).toBe(`${user.data.name} (namesake@test.wavix)`)
  })

  it("Book test with smoke", async () => {
    const user = await new User().create()
    if (!user.data || !user.data.namespace) throw new Error()

    const stand = await new Stand(user.data.namespace_id).create({ is_smoke_test: true })
    const repository = await new Repository(user.data.namespace_id).create()

    const requestHelper = new RequestHelper(authConfig.bookingToken)

    const payload = {
      user_name: user.data.name,
      user_email: user.data.email,
      namespace: user.data.namespace.name,
      repository: repository.data?.name,
      stand: stand.data?.name,
      branch: "test/test"
    }

    const request = requestHelper.postRequest(payload)

    const response = await POST(request)

    await stand.destroy()
    await repository.destroy()
    await user.destroy()

    expect(response instanceof Error).toBe(false)

    if (response instanceof Error) return
    expect(response.status).toBe(200)

    const body = await response.json()
    expect(body).toBe(`1|SMOKE TEST IS RUNNING NOW ON ${stand.data?.name.toUpperCase()}`)
  })

  it("Book test with already booked", async () => {
    const bookingUser = await new User().create({ email: "1@test.wavix", name: "1@test" })
    const currentUser = await new User().create({
      namespace_id: bookingUser.data?.namespace_id,
      email: "2@test.wavix",
      name: "2@test"
    })
    if (!bookingUser.data || !currentUser.data) throw new Error()

    const stand = await new Stand(bookingUser.data.namespace_id).create()
    const repository = await new Repository(bookingUser.data.namespace_id).create()
    const booking = await new Booking(bookingUser.data).create({
      stand_id: stand.id,
      repository_id: repository.id,
      user_id: bookingUser.id
    })

    const requestHelper = new RequestHelper(authConfig.bookingToken)

    const payload = {
      user_name: currentUser.data.name,
      user_email: currentUser.data.email,
      namespace: bookingUser.data.namespace?.name,
      repository: repository.data?.name,
      stand: stand.data?.name,
      branch: "test/test"
    }

    const request = requestHelper.postRequest(payload)

    const response = await POST(request)

    await stand.destroy()
    await repository.destroy()
    await booking.destroy()
    await currentUser.destroy()
    await bookingUser.destroy()

    expect(response instanceof Error).toBe(false)

    if (response instanceof Error) return
    expect(response.status).toBe(200)

    const body = await response.json()
    expect(body).toBe(`1|STAND IS ALREADY BOOKED BY ${bookingUser.data.name.toUpperCase()}`)
  })
  it("Deploy from a booking-free branch leaves the service free", async () => {
    const user = await new User().create()
    if (!user.data || !user.data.namespace) throw new Error()
    await DB.models.Namespace.update({ booking_free_branches: "main" }, { where: { id: user.data.namespace_id } })

    const stand = await new Stand(user.data.namespace_id).create()
    const repository = await new Repository(user.data.namespace_id).create()

    const request = new RequestHelper(authConfig.bookingToken).postRequest({
      user_name: user.data.name,
      user_email: user.data.email,
      namespace: user.data.namespace.name,
      repository: repository.data?.name,
      stand: stand.data?.name,
      branch: "main"
    })
    const response = await POST(request)
    const bookings = await DB.models.Booking.count({ where: { stand_id: stand.id, repository_id: repository.id } })
    const lastBranch = await DB.models.LastBranch.findOne({
      where: { stand_id: stand.id, repository_id: repository.id }
    })

    await stand.destroy()
    await repository.destroy()
    await user.destroy()

    if (response instanceof Error) throw response
    expect(await response.json()).toBe("Success!")
    expect(bookings).toBe(0)
    expect(lastBranch?.branch_name).toBe("main")
  })

  it("Deploy from a booking-free branch is refused while another user has the service booked", async () => {
    const bookingUser = await new User().create({ email: "1@test.wavix", name: "1@test" })
    const currentUser = await new User().create({
      namespace_id: bookingUser.data?.namespace_id,
      email: "2@test.wavix",
      name: "2@test"
    })
    if (!bookingUser.data || !currentUser.data) throw new Error()
    await DB.models.Namespace.update(
      { booking_free_branches: "main" },
      { where: { id: bookingUser.data.namespace_id } }
    )

    const stand = await new Stand(bookingUser.data.namespace_id).create()
    const repository = await new Repository(bookingUser.data.namespace_id).create()
    const booking = await new Booking(bookingUser.data).create({
      stand_id: stand.id,
      repository_id: repository.id,
      user_id: bookingUser.id
    })

    const request = new RequestHelper(authConfig.bookingToken).postRequest({
      user_name: currentUser.data.name,
      user_email: currentUser.data.email,
      namespace: bookingUser.data.namespace?.name,
      repository: repository.data?.name,
      stand: stand.data?.name,
      branch: "main"
    })
    const response = await POST(request)

    await stand.destroy()
    await repository.destroy()
    await booking.destroy()
    await currentUser.destroy()
    await bookingUser.destroy()

    if (response instanceof Error) throw response
    expect(await response.json()).toBe(`1|STAND IS ALREADY BOOKED BY ${bookingUser.data.name.toUpperCase()}`)
  })
  it("Last branch follows allowed deploys and ignores refused ones", async () => {
    const bookingUser = await new User().create({ email: "1@test.wavix", name: "1@test" })
    const otherUser = await new User().create({
      namespace_id: bookingUser.data?.namespace_id,
      email: "2@test.wavix",
      name: "2@test"
    })
    if (!bookingUser.data?.namespace || !otherUser.data) throw new Error()

    const stand = await new Stand(bookingUser.data.namespace_id).create()
    const repository = await new Repository(bookingUser.data.namespace_id).create()

    const deploy = async (user: typeof bookingUser.data, branch: string) => {
      const response = await POST(
        new RequestHelper(authConfig.bookingToken).postRequest({
          user_name: user?.name,
          user_email: user?.email,
          namespace: bookingUser.data?.namespace?.name,
          repository: repository.data?.name,
          stand: stand.data?.name,
          branch
        })
      )
      if (response instanceof Error) throw response
      const lastBranch = await DB.models.LastBranch.findOne({
        where: { stand_id: stand.id, repository_id: repository.id }
      })
      return { body: await response.json(), lastBranch: lastBranch?.branch_name }
    }

    const first = await deploy(bookingUser.data, "feature/DEV-1-first")
    const second = await deploy(bookingUser.data, "feature/DEV-2-second")
    const refused = await deploy(otherUser.data, "feature/DEV-3-other")

    await DB.models.Booking.destroy({ where: { stand_id: stand.id } })
    await DB.models.LastBranch.destroy({ where: { stand_id: stand.id } })
    await stand.destroy()
    await repository.destroy()
    await otherUser.destroy()
    await bookingUser.destroy()

    expect(first).toEqual({ body: "Success!", lastBranch: "feature/DEV-1-first" })
    expect(second).toEqual({ body: "Success!", lastBranch: "feature/DEV-2-second" })
    expect(refused).toEqual({
      body: `1|STAND IS ALREADY BOOKED BY ${bookingUser.data.name.toUpperCase()}`,
      lastBranch: "feature/DEV-2-second"
    })
  })
})

afterAll(async () => {
  await destroy()
})
