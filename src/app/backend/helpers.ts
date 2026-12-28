import { randomUUID } from "crypto"

import dayjs from "dayjs"
import httpStatus from "http-status"
import { NextResponse } from "next/server"

import { TokenCheckUnavailableError } from "@/app/services/auth-error"

import type { ErrorResponse } from "@/interfaces/general.interface"

enum PayloadKeySource {
  Request = "request",
  Response = "response"
}

export const authErrorResponse = (error: Error): NextResponse<ErrorResponse> => {
  const isUnavailable = error instanceof TokenCheckUnavailableError
  const status = isUnavailable ? httpStatus.SERVICE_UNAVAILABLE : httpStatus.UNAUTHORIZED

  return NextResponse.json({ error: error.message }, { status })
}

export const getBodyPayload = async (request: Request) => {
  try {
    return await request.json()
  } catch {
    return null
  }
}

// field1.array_field[0].field3.field4
export const getValueFromBodyByNestedKey = (nestedKeys: string, body: any) => {
  const keys = nestedKeys.split(".")
  let currentObj = body

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]

    if (key.includes("[")) {
      const [keyName, index] = key.split("[")
      const arrayIndex = Number(index.replace("]", ""))

      if (currentObj && typeof currentObj === "object" && currentObj[keyName][arrayIndex]) {
        currentObj = currentObj[keyName][arrayIndex]

        continue
      } else {
        return null
      }
    }

    if (currentObj && typeof currentObj === "object" && key in currentObj) {
      currentObj = currentObj[key]
    } else {
      return null
    }
  }

  return {
    value: currentObj,
    type: typeof currentObj
  }
}

export const parseResponseBody = (
  responseString: string | null | undefined,
  requestBody?: unknown,
  responseBody?: unknown
): string | null => {
  if (!responseString) return null

  const paramsReplace = parseVars(responseString, requestBody, responseBody)
  const result = parseVars(paramsReplace, requestBody, responseBody, false)
  return result
}

const parseVars = (
  responseString: string | null,
  requestBody?: unknown,
  responseBody?: unknown,
  paramsReplace = true
): string | null => {
  if (!responseString) return null
  let result = responseString

  const regex = /@([a-zA-Z0-9_.[\]]+)([^a-zA-Z0-9_.[\]]|$)/g
  const matches = Array.from(responseString.matchAll(regex))

  if (!matches.length) return result
  for (const [, key] of matches) {
    let value = null

    if (key.includes(".")) {
      const [source, ...nestedKeyArray] = key.split(".")
      const nestedKey = nestedKeyArray.join(".")

      const body = source === PayloadKeySource.Request ? requestBody : responseBody
      const response = getValueFromBodyByNestedKey(nestedKey, body)
      if (!response) value = null
      value = response?.value === undefined ? null : response?.value
      if (response?.type === "string") value = `"${response.value}"`
    } else {
      value = parseVar(key)
    }

    result = paramsReplace
      ? result.replace(`":@${key}`, `":${value}`)
      : result.replace(`@${key}`, `${value}`.replaceAll('"', ""))
  }

  return result
}

const parseVar = (key: string): string | number | null => {
  switch (key) {
    case "uuid":
      return `"${randomUUID()}"`
    case "unix":
      return dayjs().unix()
    case "dateYYYYMMDD":
      return `"${dayjs().format("YYYYMMDD")}"`
    case "date":
      return `"${dayjs().toISOString()}"`
    default:
      return null
  }
}
