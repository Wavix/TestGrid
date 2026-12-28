import { randomBytes } from "crypto"

import jwt from "jsonwebtoken"

import { GET as getNamespace, PATCH as patchNamespace } from "../admin/namespace/route"
import { PATCH as patchStand } from "../admin/stands/[standId]/route"
import { GET as getUser, PATCH as patchUser } from "../admin/users/[userId]/route"
import { PATCH as resetPassword } from "../admin/users/reset-password/[userId]/route"
import { GET as getUsers } from "../admin/users/route"
import { GET as checkToken } from "../auth/route"
import { GET as getUserHistory } from "../booking-history/[userId]/route"
import { GET as getHistory } from "../booking-history/route"
import { GET as getClusterHistory } from "../cluster/history/route"
import { GET as getCluster } from "../cluster/route"
import { GET as getDashboard } from "../dashboard/route"
import { GET as getNotifications } from "../notifications/route"
import { PATCH as viewNotifications } from "../notifications/view-notifications/route"
import { DELETE as deleteStand } from "../stands/[standId]/route"
import { POST as scaleStand } from "../stands/[standId]/scale/route"
import { GET as getStandState } from "../stands/[standId]/state/route"
import { GET as getStats } from "../stats/route"

import { DELETE as releaseBooking } from "@/app/backend/book-stand/[bookingId]/route"
import { DB } from "@/app/database"
import { config } from "@/config"
import { authConfig } from "@/config/auth"
import { destroy } from "@/helpers/jest"
import Booking from "@/helpers/tests/booking.helper"
import RequestHelper from "@/helpers/tests/request.helper"
import Stand from "@/helpers/tests/stand.helper"
import User from "@/helpers/tests/user.helper"
import { StandKind, StandSource } from "@/interfaces/stand.interface"

type Handler = (request: Request, query: NextQuery) => Promise<Response>

const ROUTES: Array<[string, Handler]> = [
  ["PATCH admin/stands/:id", patchStand],
  ["DELETE stands/:id", deleteStand],
  ["POST stands/:id/scale", scaleStand],
  ["GET stands/:id/state", getStandState],
  ["DELETE book-stand/:id", releaseBooking],
  ["GET admin/namespace", getNamespace],
  ["PATCH admin/namespace", patchNamespace],
  ["GET admin/users", getUsers],
  ["GET admin/users/:id", getUser],
  ["PATCH admin/users/:id", patchUser],
  ["PATCH admin/users/reset-password/:id", resetPassword],
  ["GET auth", checkToken],
  ["GET dashboard", getDashboard],
  ["GET cluster", getCluster],
  ["GET cluster/history", getClusterHistory],
  ["GET booking-history", getHistory],
  ["GET booking-history/:id", getUserHistory],
  ["GET notifications", getNotifications],
  ["PATCH view-notifications", viewNotifications],
  ["GET stats", getStats]
]

const call = (handler: Handler, token: string | undefined, id: number) => {
  const { request, query } = new RequestHelper(token).patchRequest(
    { action: "stop" },
    { standId: `${id}`, userId: `${id}`, bookingId: `${id}` }
  )
  return handler(request, query)
}

describe("Backend access", () => {
  let user: User
  let stand: Stand

  beforeAll(() => {
    config.k8s.enabled = true
  })

  beforeEach(async () => {
    const namespace = await DB.models.Namespace.create({ name: "access-namespace" })
    user = await new User().create({ email: "access@test.wavix", name: "Access", namespace_id: namespace.id })
    stand = await new Stand(namespace.id).create({ name: "access-stand" })
    await DB.models.Stand.update(
      { source: StandSource.K8s, kind: StandKind.Ephemeral, owner: "someone-else@test.wavix" },
      { where: { id: stand.id } }
    )
  })

  afterEach(async () => {
    await stand.destroy()
    await user.destroy()
  })

  it.each(ROUTES)("answers 503 to %s when the database fails", async (_, handler) => {
    const spy = jest.spyOn(DB.models.User, "findByPk").mockRejectedValueOnce(new Error("SQLITE_BUSY"))
    const response = await call(handler, user.token, stand.id)
    spy.mockRestore()

    expect(response.status).toBe(503)
    expect(JSON.stringify(await response.json())).not.toContain("SQLITE")
  })

  const signedWith = (secret: string) => jwt.sign({ id: user.id, is_admin: true }, secret)

  it.each(ROUTES)("%s answers 401 to an admin token signed with another secret", async (_, handler) => {
    const response = await call(handler, signedWith(randomBytes(32).toString("hex")), stand.id)

    expect(response.status).toBe(401)
  })

  it.each(ROUTES)("%s answers 401 without a token", async (_, handler) => {
    expect((await call(handler, undefined, stand.id)).status).toBe(401)
  })

  it("answers 401 to an unsigned token", async () => {
    const unsigned = jwt.sign({ id: user.id }, "", { algorithm: "none" })

    expect((await call(patchStand, unsigned, stand.id)).status).toBe(401)
  })

  it("answers 401 to the booking token of the pipelines", async () => {
    expect((await call(patchStand, authConfig.bookingToken, stand.id)).status).toBe(401)
  })

  it("answers 401 to a deactivated user", async () => {
    await DB.models.User.update({ is_active: false }, { where: { id: user.id } })

    expect((await call(patchStand, user.token, stand.id)).status).toBe(401)
  })

  it("does not let a user change, scale, delete or release what belongs to another user", async () => {
    await DB.models.User.update({ is_admin: false }, { where: { id: user.id } })
    if (!user.data) throw new Error()
    const other = await new User().create({
      email: "access-other@test.wavix",
      name: "Other",
      namespace_id: user.data.namespace_id
    })
    const booking = await new Booking(user.data).create({ stand_id: stand.id, user_id: other.id })

    const refused = [
      await call(patchStand, user.token, stand.id),
      await call(scaleStand, user.token, stand.id),
      await call(deleteStand, user.token, stand.id)
    ]
    const release = await call(releaseBooking, user.token, booking.id)
    const remaining = await DB.models.Booking.count({ where: { id: booking.id } })
    await booking.destroy()
    await other.destroy()

    expect(refused.map(response => response.status)).toEqual([403, 403, 403])
    expect(await release.json()).toEqual({ success: false })
    expect(remaining).toBe(1)
  })
})

afterAll(async () => {
  config.k8s.enabled = false
  await destroy()
})
