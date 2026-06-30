export interface ExpenseRecord {
  date: string
  provider: string
  description: string
  amount: number
  currency: string
  rate: number
  total: string
}

// Response shape returned by the free Free Currency API
// (https://api.freecurrencyapi.com/v1/historical), where `data` is keyed by
// date and then by currency code.
export interface ExchangeRateResponse<
  DATE extends string = string,
  CURRENCY extends string = string,
> {
  data: Record<DATE, Record<CURRENCY, number>>
}

// Response shape returned by the paid Currency API
// (https://api.currencyapi.com/v3/historical), where `data` is keyed directly
// by currency code and each entry wraps the rate in a `value` field.
export interface CurrencyApiResponse<CURRENCY extends string = string> {
  meta?: { last_updated_at: string }
  data: Record<CURRENCY, { code: string; value: number }>
}

// Describes a currency-rate API backend. The CLI ships with two: the free
// Free Currency API and the paid Currency API (see `--paid`).
export interface RateProvider {
  // Identifier used in cache keys and user-facing messages.
  name: string
  // Base URL of the historical exchange rate endpoint.
  baseUrl: string
  // Name of the environment variable holding this provider's API key.
  apiKeyEnvVar: string
  // Extracts the rate for `to` on `date` from this provider's response body.
  extractRate(body: unknown, date: string, to: string): number | undefined
}

export interface CommandOptions {
  targetCurrency: string
  header: boolean
  paid: boolean
}
