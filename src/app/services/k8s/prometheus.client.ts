import { ClusterErrorReason, ClusterRequestError, requestJson } from "./http"

export interface PrometheusSample {
  labels: Record<string, string>
  value: number
}

export interface PrometheusSeries {
  labels: Record<string, string>
  points: Array<[number, number]>
}

export interface RangeWindow {
  start: Date
  end: Date
  stepSeconds: number
}

export interface MetricsClient {
  query(promql: string): Promise<Array<PrometheusSample> | Error>
  queryRange(promql: string, window: RangeWindow): Promise<Array<PrometheusSeries> | Error>
}

interface PrometheusResponse<T> {
  status: string
  error?: string
  data?: {
    resultType: string
    result: Array<T>
  }
}

type VectorSample = { metric: Record<string, string>; value: [number, string] }
type MatrixSeries = { metric: Record<string, string>; values: Array<[number, string]> }

const REQUEST_TIMEOUT_MS = 5000
const VECTOR = "vector"
const MATRIX = "matrix"

export class PrometheusClient implements MetricsClient {
  private readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  public async query(promql: string): Promise<Array<PrometheusSample> | Error> {
    try {
      const url = new URL("/api/v1/query", this.baseUrl)
      url.searchParams.set("query", promql)

      const response = await requestJson<PrometheusResponse<VectorSample>>({ url, timeoutMs: REQUEST_TIMEOUT_MS })

      if (response.status !== "success" || response.data?.resultType !== VECTOR) {
        return new ClusterRequestError(
          ClusterErrorReason.Unexpected,
          `Prometheus query failed: ${response.error || `${response.status} ${response.data?.resultType}`}`
        )
      }

      return response.data.result.map(sample => ({ labels: sample.metric, value: Number(sample.value[1]) }))
    } catch (e) {
      return e as Error
    }
  }

  public async queryRange(promql: string, window: RangeWindow): Promise<Array<PrometheusSeries> | Error> {
    try {
      const url = new URL("/api/v1/query_range", this.baseUrl)
      url.searchParams.set("query", promql)
      url.searchParams.set("start", String(window.start.getTime() / 1000))
      url.searchParams.set("end", String(window.end.getTime() / 1000))
      url.searchParams.set("step", String(window.stepSeconds))

      const response = await requestJson<PrometheusResponse<MatrixSeries>>({ url, timeoutMs: REQUEST_TIMEOUT_MS })

      if (response.status !== "success" || response.data?.resultType !== MATRIX) {
        return new ClusterRequestError(
          ClusterErrorReason.Unexpected,
          `Prometheus range query failed: ${response.error || `${response.status} ${response.data?.resultType}`}`
        )
      }

      return response.data.result.map(series => ({
        labels: series.metric,
        points: series.values.map(([time, value]) => [time, Number(value)])
      }))
    } catch (e) {
      return e as Error
    }
  }
}
