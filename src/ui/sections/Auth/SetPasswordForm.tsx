import { useEffect, useState, useContext } from "react"

import { LoginContext } from "@/ui/LoginContext"
import * as API from "@/ui/api/user"

import { Button } from "./Button"
import { Input } from "./Input"
import style from "./style.module.scss"

import type { FC } from "react"

interface Props {
  onError: (error: string | null) => void
}

const SetPasswordForm: FC<Props> = ({ onError }) => {
  const { onLoginStateChange } = useContext(LoginContext)

  const [isLoading, setIsLoading] = useState(false)
  const [password, setPassword] = useState("")
  const [passwordConfirm, setPasswordConfirm] = useState("")
  const [setupToken, setSetupToken] = useState("")
  const [isFormDisabled, setIsFormDisabled] = useState(false)

  const readLink = () => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token")

    if (!token) {
      onError("Ask an admin for a link to set your password")
      setIsFormDisabled(true)
      return
    }

    onError(null)
    setIsFormDisabled(false)

    setSetupToken(token)
  }

  useEffect(() => {
    readLink()
    window.addEventListener("hashchange", readLink)

    return () => window.removeEventListener("hashchange", readLink)
  }, [])

  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    onSetPassword()
  }

  const onSetPassword = async () => {
    setIsLoading(true)
    onError(null)

    try {
      if (password !== passwordConfirm) throw Error("Passwords do not match")
      if (password.length < 6) throw Error("Password must be at least 6 characters long")

      const response = await API.setPassword(setupToken, password)

      if ("error" in response) throw Error(response.error)
      if ("token" in response) localStorage.setItem("auth_jwt", response.token)

      onLoginStateChange(true)
    } catch (error) {
      onError((error as Error).message)
      return
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <h1>Set password</h1>
      {!isFormDisabled && (
        <div>
          <form className={style.form} onSubmit={onFormSubmit}>
            <Input
              type="password"
              placeHolder="password"
              value={password}
              focused
              onChange={value => setPassword(value)}
            />
            <Input
              type="password"
              placeHolder="password confirm"
              value={passwordConfirm}
              onChange={value => setPasswordConfirm(value)}
            />
            <button type="submit">Submit</button>
            <Button
              text="continue"
              disabled={isLoading || password !== passwordConfirm || !password.trim()}
              onClick={onSetPassword}
            />
          </form>
        </div>
      )}
    </>
  )
}

export default SetPasswordForm
