export class TokenCheckUnavailableError extends Error {
  constructor() {
    super("TestGrid cannot check the login now, try again")
  }
}
