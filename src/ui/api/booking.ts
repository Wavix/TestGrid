import { getAuthToken } from "./helpers"

import type { Dashboard } from "@/app/backend/dashboard/interface"

export const getBooking = async (): Promise<Dashboard & ApiResponseError & { is_unauthorized: boolean }> => {
  const response = await fetch("/backend/dashboard", {
    headers: { Authorization: getAuthToken() }
  })
  const data = await response.json()
  return { ...data, is_unauthorized: response.status === 401 }
}

export const release = async (bookingId: number): Promise<ApiResponseBasic & ApiResponseError> => {
  const response = await fetch(`/backend/book-stand/${bookingId}`, {
    headers: { Authorization: getAuthToken() },
    method: "DELETE"
  })
  const data = await response.json()
  return data
}
