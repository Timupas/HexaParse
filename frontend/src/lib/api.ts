import type { Entitlements, Plan, PromoRedemption, ScanResult, UserSettings } from './types'
import { telegramInitData } from './telegram'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const DEV_MOCK = import.meta.env.DEV && !telegramInitData()

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Content-Type', 'application/json')
  headers.set('X-Telegram-Init-Data', telegramInitData())
  if (DEV_MOCK) headers.set('X-Dev-User-Id', '100000001')
  const response = await fetch(`${API_URL}${path}`, { ...init, headers })
  const body = await response.json() as { detail?: string | { message?: string; status?: string } }
  if (!response.ok) {
    const detail = body.detail
    throw new Error(typeof detail === 'string' ? detail : detail?.message ?? `Request failed (${response.status})`)
  }
  return body as T
}

export function scan(backdrop: string, collection?: string): Promise<ScanResult> {
  return request('/api/scan', {
    method: 'POST',
    body: JSON.stringify({ backdrop: backdrop === 'ALL BACKDROPS' ? null : backdrop, collection: collection || null }),
  })
}

export function getLots(): Promise<ScanResult> {
  return request('/api/lots')
}

export async function getLotStatuses(ids: string[]): Promise<Record<string, boolean>> {
  const response = await request<{ statuses: Record<string, boolean> }>('/api/lots/status', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  })
  return response.statuses
}

export function getEntitlements(): Promise<Entitlements> {
  return request('/api/me')
}

export function getUserSettings(): Promise<UserSettings> {
  return request('/api/settings')
}

export function saveUserSettings(patch: Partial<Omit<UserSettings, 'custom_theme_unlocked'>>): Promise<UserSettings> {
  return request('/api/settings', { method: 'PUT', body: JSON.stringify(patch) })
}

export function redeemPromo(code: string): Promise<PromoRedemption> {
  return request('/api/promo/redeem', { method: 'POST', body: JSON.stringify({ code }) })
}

export async function createInvoice(plan: Exclude<Plan, 'free'>): Promise<string> {
  const response = await request<{ invoice_link: string }>('/api/create-invoice', {
    method: 'POST',
    body: JSON.stringify({ plan }),
  })
  return response.invoice_link
}
