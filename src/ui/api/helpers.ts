import dayjs from "dayjs"

export const getAuthToken = (): string => {
  const token = localStorage.getItem("auth_jwt")
  return token ? `Bearer ${token}` : ""
}

export const clearRefusedToken = (authorization: string): boolean => {
  if (getAuthToken() !== authorization) return false

  localStorage.removeItem("auth_jwt")
  return true
}

export const backendFetch = async (
  url: string,
  init: RequestInit & { headers: { Authorization: string } }
): Promise<Response> => {
  const response = await fetch(url, init)

  if (response.status === 401 && clearRefusedToken(init.headers.Authorization)) window.location.assign("/login")

  return response
}

export const buildQueryString = (obj: { [key: string]: any }) => {
  const keyValuePairs = Object.entries(obj).map(
    ([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
  )
  return `?${keyValuePairs.join("&")}`
}

export const dateToString = (date: Date | null): string => {
  if (!date) return ""
  return dayjs(date).format("MM/DD/YYYY")
}
