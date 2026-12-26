import { getBooking } from "./booking"

describe("backend calls of the UI", () => {
  const removeItem = jest.fn()
  const assign = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    Object.assign(global, {
      localStorage: { getItem: () => "token", removeItem },
      window: { location: { assign } }
    })
  })

  const answer = (status: number) => jest.spyOn(global, "fetch").mockResolvedValue(Response.json({}, { status }))

  it("clears the login token and opens the login page on a 401", async () => {
    answer(401)
    await getBooking()

    expect(removeItem).toHaveBeenCalledWith("auth_jwt")
    expect(assign).toHaveBeenCalledWith("/login")
  })

  it.each([200, 403, 500])("keeps the session on a %i", async status => {
    answer(status)
    await getBooking()

    expect(removeItem).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })
})
