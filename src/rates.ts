import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import envPaths from 'env-paths'
import type {
  CurrencyApiResponse,
  ExchangeRateResponse,
  RateProvider,
} from './types.js'

const paths = envPaths('expenses-cli')

const CACHE_VERSION = 'v3'

// The default, free backend: https://freecurrencyapi.com
export const freeCurrencyApi: RateProvider = {
  name: 'freecurrencyapi',
  baseUrl: 'https://api.freecurrencyapi.com/v1/historical',
  apiKeyEnvVar: 'FREECURRENCY_API_KEY',
  extractRate(body, date, to) {
    return (body as ExchangeRateResponse).data?.[date]?.[to.toUpperCase()]
  },
}

// The paid backend, for users on a Currency API plan:
// https://currencyapi.com
export const currencyApi: RateProvider = {
  name: 'currencyapi',
  baseUrl: 'https://api.currencyapi.com/v3/historical',
  apiKeyEnvVar: 'CURRENCY_API_KEY',
  extractRate(body, _date, to) {
    return (body as CurrencyApiResponse).data?.[to.toUpperCase()]?.value
  },
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stats = await stat(filePath)
    return stats.isFile()
  } catch (_error) {
    return false
  }
}

export async function getRate(
  date: string,
  from: string,
  to: string,
  provider: RateProvider = freeCurrencyApi,
): Promise<number> {
  const apiKey = process.env[provider.apiKeyEnvVar]
  if (apiKey === undefined) {
    console.error(
      `Please set the ${provider.apiKeyEnvVar} environment variable`,
    )
    process.exit(1)
  }

  // The provider is part of the cache key because the two backends return
  // different response shapes, so their cached payloads cannot be shared.
  const cacheKey = `${date}-${from}-${to}-${provider.name}-${CACHE_VERSION}.json`
  const cacheFilePath = join(paths.cache, cacheKey)

  if (await fileExists(cacheFilePath)) {
    const responseBody = JSON.parse(await readFile(cacheFilePath, 'utf8'))
    const rate = provider.extractRate(responseBody, date, to)
    if (rate === undefined) {
      throw new Error(`Rate for ${to.toUpperCase()} not found in cached data`)
    }
    return rate
  }

  const url = `${provider.baseUrl}?date=${date}&base_currency=${from.toUpperCase()}&currencies=${to.toUpperCase()}`

  const response = await fetchWithRateLimitControl(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'expenses-cli',
      apikey: apiKey,
    },
  })

  if (response.status !== 200) {
    const responseBody = await response.text()
    throw new Error(
      `Failed to fetch exchange rate: ${response.status} ${response.statusText}\nResponse: ${responseBody}`,
    )
  }

  const responseBody = await response.json()

  await mkdir(paths.cache, { recursive: true })
  await writeFile(cacheFilePath, JSON.stringify(responseBody), 'utf8')

  const rate = provider.extractRate(responseBody, date, to)
  if (rate === undefined) {
    throw new Error(`Rate for ${to.toUpperCase()} not found in API response`)
  }

  return rate
}

// Makes a fetch request with an exponential backoff strategy for rate limiting
async function fetchWithRateLimitControl(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  let response: Response
  let attempts = 0
  const maxAttempts = 5
  const backoffFactor = 2
  const initialDelay = 5000 // 5 seconds
  let delay = initialDelay
  while (attempts < maxAttempts) {
    try {
      response = await fetch(url, options)
      if (response.status !== 429) {
        return response
      }
      // Too many requests, apply exponential backoff
      console.warn(
        `Rate limit exceeded. Retrying in ${delay}ms... (Attempt ${attempts + 1})`,
      )
      await setTimeout(delay)
      delay *= backoffFactor
    } catch (error) {
      console.error(`Error fetching ${url}:`, error)
      throw error
    }
    attempts++
  }
  throw new Error(
    `Failed to fetch ${url} after ${maxAttempts} attempts due to rate limiting.`,
  )
}
