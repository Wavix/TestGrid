import { getBooking } from "./booking"
import { checkToken } from "./user"

describe("backend calls of the UI", () => {
  const assign = jest.fn()
  let stored: string | null

  beforeEach(() => {
    jest.clearAllMocks()
    stored = "token"
    Object.assign(global, {
      localStorage: {
        getItem: () => stored,
        removeItem: () => {
          stored = null
        }
      },
      window: { location: { assign } }
    })
  })

  const answer = (status: number, onRequest?: () => void) =>
    jest.spyOn(global, "fetch").mockImplementation(async () => {
      onRequest?.()
      return Response.json({}, { status })
    })

  const logInAgain = () => {
    stored = "new token"
  }

  it("clears the login token and opens the login page on a 401", async () => {
    answer(401)
    await getBooking()

    expect(stored).toBeNull()
    expect(assign).toHaveBeenCalledWith("/login")
  })

  it.each([200, 403, 500, 503])("keeps the session on a %i", async status => {
    answer(status)
    await getBooking()
    await checkToken("token")

    expect(stored).toBe("token")
    expect(assign).not.toHaveBeenCalled()
  })

  it("keeps a newer session when an old request gets a 401", async () => {
    answer(401, logInAgain)
    await getBooking()

    expect(stored).toBe("new token")
    expect(assign).not.toHaveBeenCalled()
  })

  it("clears only the token that the check refused", async () => {
    answer(401)
    await checkToken("token")
    expect(stored).toBeNull()

    answer(401, logInAgain)
    await checkToken("token")
    expect(stored).toBe("new token")
  })
})
