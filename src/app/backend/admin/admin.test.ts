import { POST as setPassword } from "../auth/set-password/route"

import { DB } from "@/app/database"
import { destroy } from "@/helpers/jest"
import RequestHelper from "@/helpers/tests/request.helper"
import Stand from "@/helpers/tests/stand.helper"
import User from "@/helpers/tests/user.helper"
import { StandKind, StandSource } from "@/interfaces/stand.interface"

import { GET as getNamespaceSettings, PATCH as patchNamespaceSettings } from "./namespace/route"
import { PATCH } from "./stands/[standId]/route"
import { PATCH as updateUser, GET as getById } from "./users/[userId]/route"
import { PATCH as resetPassword } from "./users/reset-password/[userId]/route"
import { GET } from "./users/route"

// yarn test src/app/backend/admin/admin.test.ts

describe("Backend admin stands", () => {
  let user: User
  let stand: Stand

  beforeEach(async () => {
    user = await new User().create({ email: "stand-admin@test.wavix", name: "Stand admin" })
    if (!user.data) throw new Error()
    stand = await new Stand(user.data.namespace_id).create()
  })

  afterEach(async () => {
    await user.destroy()
    await stand.destroy()
  })

  const patchStand = async (payload: Record<string, unknown>) => {
    const { request, query } = new RequestHelper(user.token).patchRequest(payload, { standId: `${stand.id}` })
    const response = await PATCH(request, query)
    const row = await DB.models.Stand.findByPk(stand.id, { raw: true })
    return { response, row }
  }

  it("switches smoke-test mode with the body the dashboard sends", async () => {
    const { response, row } = await patchStand({ is_smoke_test: true })

    expect(response.status).toBe(200)
    expect((await response.json()).stand.is_smoke_test).toBe(true)
    expect(row?.is_smoke_test).toBeTruthy()
  })

  it.each([
    ["source", { source: StandSource.K8s }],
    ["kind", { kind: StandKind.Ephemeral }],
    ["source next to a valid field", { is_smoke_test: true, source: StandSource.K8s }],
    ["name", { name: "qa1" }],
    ["owner", { owner: "1@test.wavix" }],
    ["namespace_id", { namespace_id: 1 }],
    ["nothing", {}]
  ])("refuses an update that sets %s and keeps the stand", async (_, payload) => {
    const before = await DB.models.Stand.findByPk(stand.id, { raw: true })
    const { response, row } = await patchStand(payload)

    expect(response.status).toBe(400)
    expect(row).toEqual(before)
  })

  it("does not reach a stand of another namespace", async () => {
    const foreign = await DB.models.Namespace.create({ name: "foreign-namespace" })
    const { id } = stand
    await DB.models.Stand.update({ namespace_id: foreign.id }, { where: { id } })

    const { response, row } = await patchStand({ is_smoke_test: true })
    await foreign.destroy()

    expect(response.status).toBe(400)
    expect(row?.is_smoke_test).toBeFalsy()
  })

  it("refuses a user who is not an admin", async () => {
    await DB.models.User.update({ is_admin: false }, { where: { id: user.id } })
    const { response, row } = await patchStand({ is_smoke_test: true })

    expect(response.status).toBe(403)
    expect(row?.is_smoke_test).toBeFalsy()
  })
})

describe("Backend admin users", () => {
  it("Get users list test", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()

    const requestHelper = new RequestHelper(user.token)
    const { request } = requestHelper.getRequest()

    const response = await GET(request)

    await user.destroy()

    expect(response.status).toBe(200)

    const body = (await response.json()).users.at(0)

    expect(body.id).toBe(user.id)

    expect(body.name).toBe(user.data.name)
    expect(body.email).toBe(user.data.email)
    expect(body.is_admin).toBe(user.data.is_admin)
    expect(body.is_active).toBe(user.data.is_active)

    expect(body.namespace.id).toBe(user.data.namespace_id)
    expect(body.namespace.name).toBe(user.data.namespace?.name)
  })

  it("Get user by ID test", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()

    const requestHelper = new RequestHelper(user.token)
    const { request, query } = requestHelper.getRequest({ userId: `${user.id}` })
    if (!query) throw new Error()

    const response = await getById(request, query)

    await user.destroy()

    expect(response.status).toBe(200)

    const { user: body } = await response.json()

    expect(body.id).toBe(user.id)

    expect(body.name).toBe(user.data.name)
    expect(body.email).toBe(user.data.email)
    expect(body.is_admin).toBe(user.data.is_admin)
    expect(body.is_active).toBe(user.data.is_active)

    expect(body.namespace.id).toBe(user.data.namespace_id)
    expect(body.namespace.name).toBe(user.data.namespace?.name)
  })

  it("Patch user by ID test", async () => {
    const user = await new User().create({
      email: "1@test.wavix",
      name: "1@test",
      is_admin: true,
      is_active: false
    })
    if (!user.data) throw new Error()

    const payload = {
      name: "Updated user name",
      is_admin: false,
      is_active: true
    }

    const requestHelper = new RequestHelper(user.token)
    const { request, query } = requestHelper.patchRequest(payload, { userId: `${user.id}` })

    const response = await updateUser(request, query)

    await user.destroy()

    expect(response.status).toBe(200)

    const { user: body } = await response.json()

    expect(body.id).toBe(user.id)

    expect(body.name).toBe(payload.name)
    expect(body.is_admin).toBe(payload.is_admin)
    expect(body.is_active).toBe(payload.is_active)
  })

  it("Reset user password test", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()

    const requestHelper = new RequestHelper(user.token)
    const { request, query } = requestHelper.patchRequest({}, { userId: `${user.id}` })

    const response = await resetPassword(request, query)
    const body = await response.json()
    const setup = await setPassword(
      new RequestHelper().postRequest({ token: body.setup_token, password: "test-password" })
    )

    await user.destroy()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect((await setup.json()).user.id).toBe(user.id)
  })

  it("ends the old password and sessions of a user who becomes active again", async () => {
    const admin = await new User().create({ email: "activate-admin@test.wavix", name: "Admin" })
    const target = await new User().create({
      email: "activate-target@test.wavix",
      name: "Target",
      password: "test-password"
    })
    const patch = async (payload: Record<string, unknown>) => {
      const { request, query } = new RequestHelper(admin.token).patchRequest(payload, { userId: `${target.id}` })
      await updateUser(request, query)
      return await DB.models.User.findByPk(target.id, { raw: true })
    }

    const renamed = await patch({ name: "Renamed", is_active: true })
    await patch({ is_active: false })
    const activated = await patch({ is_active: true })

    await target.destroy()
    await admin.destroy()

    expect(renamed).toMatchObject({ password: target.data?.password, session_version: 0 })
    expect(activated).toMatchObject({ password: "", session_version: 1 })
    expect(activated?.is_active).toBeTruthy()
  })

  it("does not show or change a user of another namespace", async () => {
    const admin = await new User().create({ email: "update-admin@test.wavix", name: "Admin" })
    const foreign = await DB.models.Namespace.create({ name: "foreign-update-namespace" })
    const target = await new User().create({
      email: "update-target@test.wavix",
      name: "Target",
      namespace_id: foreign.id
    })
    await DB.models.User.update({ is_admin: false }, { where: { id: target.id } })

    const { request, query } = new RequestHelper(admin.token).patchRequest(
      { is_admin: true },
      { userId: `${target.id}` }
    )
    const updated = await updateUser(request, query)
    const shown = await getById(new RequestHelper(admin.token).getRequest().request, query)
    const stored = await DB.models.User.findByPk(target.id)

    await target.destroy()
    await admin.destroy()

    expect([updated.status, shown.status]).toEqual([400, 400])
    expect(stored?.is_admin).toBe(false)
  })

  it("does not reset the password of a user in another namespace", async () => {
    const admin = await new User().create({ email: "reset-admin@test.wavix", name: "Admin" })
    const foreign = await DB.models.Namespace.create({ name: "foreign-reset-namespace" })
    const target = await new User().create({
      email: "reset-target@test.wavix",
      name: "Target",
      namespace_id: foreign.id,
      password: "test-password"
    })

    const { request, query } = new RequestHelper(admin.token).patchRequest({}, { userId: `${target.id}` })
    const response = await resetPassword(request, query)
    const stored = await DB.models.User.findByPk(target.id)

    await target.destroy()
    await admin.destroy()

    expect(response.status).toBe(400)
    expect(stored?.password).toBe(target.data?.password)
  })
})

afterAll(async () => {
  await destroy()
})

describe("Backend admin namespace settings", () => {
  it("Saves booking-free branches trimmed and without duplicates", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()

    const requestHelper = new RequestHelper(user.token)
    const { request } = requestHelper.patchRequest({ booking_free_branches: [" main ", "main", "release"] }, {})
    const patchResponse = await patchNamespaceSettings(request)
    const getResponse = await getNamespaceSettings(requestHelper.getRequest().request)

    await user.destroy()

    expect(patchResponse.status).toBe(200)
    expect((await getResponse.json()).settings.booking_free_branches).toEqual(["main", "release"])
  })

  it("Refuses a non-admin user", async () => {
    const user = await new User().create({ email: "1@test.wavix", name: "1@test" })
    if (!user.data) throw new Error()
    await DB.models.User.update({ is_admin: false }, { where: { id: user.id } })

    const { request } = new RequestHelper(user.token).patchRequest({ booking_free_branches: ["main"] }, {})
    const response = await patchNamespaceSettings(request)

    await user.destroy()

    expect(response.status).toBe(403)
  })
})
