import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowUpRight, Check, ChevronDown, CircleHelp, Crown, ExternalLink,
  LockKeyhole, Palette, Radar, Settings, Settings2, Star, UserRound, X, Zap,
} from 'lucide-react'
import { socials } from './config/socials'
import { AmbientBackground } from './components/AmbientBackground'
import { BrandLogo } from './components/BrandLogo'
import { Snowfall } from './components/Snowfall'
import { StarIcon } from './components/StarIcon'
import { translate, type Locale, type TranslationKey } from './lib/i18n'
import { createInvoice, getEntitlements, getLots, getLotStatuses, getUserSettings, redeemPromo, saveUserSettings, scan } from './lib/api'
import { BACKDROPS, type Entitlements, type Lot, type Plan, type TelegramUser, type UserSettings } from './lib/types'
import { haptic, openBuyLink, openInvoice, telegramUser } from './lib/telegram'

type Section = 'scanner' | 'plans' | 'settings' | 'profile'
type PresetName = 'MONOCHROME' | 'VOID VIOLET' | 'TOXIC ACID' | 'CRIMSON'
type Preset = { name: PresetName; colors: [string, string, string] }
const PRESETS: Preset[] = [
  { name: 'MONOCHROME', colors: ['#ffffff', '#52525b', '#3f3f46'] },
  { name: 'VOID VIOLET', colors: ['#a78bfa', '#6d28d9', '#312e81'] },
  { name: 'TOXIC ACID', colors: ['#d9f99d', '#84cc16', '#365314'] },
  { name: 'CRIMSON', colors: ['#fda4af', '#e11d48', '#7f1d1d'] },
]
const SOLID_COLORS = ['#030303', '#111827', '#17111e', '#151515']
const DEFAULT_ENTITLEMENTS: Entitlements = {
  plan: 'free', scans_used: 0, scans_limit: 3, price_cap: 300,
  backdrop_filter: false, subscription_expires_at: null, promo_enabled: false,
}
const DEFAULT_SETTINGS: UserSettings = {
  language: 'en', theme_preset: 'MONOCHROME', solid_color: '#030303',
  custom_theme: null, compact_mode: false, haptics: true, custom_theme_unlocked: false,
}
const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === 'true'
const LOW_POWER_DEVICE = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4
const MIN_SNOWFLAKES = 4
const MAX_SNOWFLAKES = LOW_POWER_DEVICE ? 8 : 28
const DEFAULT_SNOWFLAKES = LOW_POWER_DEVICE ? 8 : 14

function storedValue<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) as T : fallback
  } catch {
    return fallback
  }
}

function storedLocale(): Locale {
  const saved = localStorage.getItem('hexaparse-language')
  return saved === 'ru' ? 'ru' : 'en'
}

function storedPalette(): [string, string, string] {
  const saved = storedValue<unknown>('hexaparse-theme', PRESETS[0].colors)
  return Array.isArray(saved) && saved.length === 3 && saved.every((color) => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color))
    ? saved as [string, string, string]
    : PRESETS[0].colors
}

function storedSnowEnabled(): boolean {
  const saved = localStorage.getItem('hexaparse-snow-enabled')
  return saved === null ? true : saved === 'true'
}

function storedSnowAmount(): number {
  const saved = Number(localStorage.getItem('hexaparse-snow-amount'))
  return Number.isInteger(saved) && saved >= MIN_SNOWFLAKES && saved <= MAX_SNOWFLAKES
    ? saved
    : DEFAULT_SNOWFLAKES
}

function sameEntitlements(current: Entitlements, next: Entitlements): boolean {
  return current.plan === next.plan
    && current.scans_used === next.scans_used
    && current.scans_limit === next.scans_limit
    && current.price_cap === next.price_cap
    && current.backdrop_filter === next.backdrop_filter
    && current.subscription_expires_at === next.subscription_expires_at
    && current.promo_enabled === next.promo_enabled
}

function sameLots(current: Lot[], next: Lot[]): boolean {
  return current.length === next.length && current.every((lot, index) => {
    const candidate = next[index]
    return lot.id === candidate.id
      && lot.gift_name === candidate.gift_name
      && lot.gift_number === candidate.gift_number
      && lot.backdrop === candidate.backdrop
      && lot.price_stars === candidate.price_stars
      && lot.floor_stars === candidate.floor_stars
      && lot.market_name === candidate.market_name
      && lot.buy_url === candidate.buy_url
      && lot.image_url === candidate.image_url
      && lot.backdrop_image_url === candidate.backdrop_image_url
      && lot.profit_percent === candidate.profit_percent
      && lot.is_locked === candidate.is_locked
      && lot.is_available === candidate.is_available
      && lot.updated_at === candidate.updated_at
  })
}

function saveCloudValue(key: string, value: string, onError: (message: string) => void): void {
  const webApp = window.Telegram?.WebApp
  if (!webApp?.isVersionAtLeast?.('6.9')) return
  webApp.CloudStorage?.setItem(key, value, (cause) => {
    if (cause) onError(cause.message)
  })
}

export default function App() {
  const [section, setSection] = useState<Section>('scanner')
  const [promoCode, setPromoCode] = useState('')
  const [promoBusy, setPromoBusy] = useState(false)
  const [backdrop, setBackdrop] = useState<string>(BACKDROPS[0])
  const [collection, setCollection] = useState('')
  const [liveLots, setLiveLots] = useState<Lot[]>([])
  const [scanResults, setScanResults] = useState<Lot[]>([])
  const [scanHasRun, setScanHasRun] = useState(false)
  const [scanResultsOpen, setScanResultsOpen] = useState(false)
  const [selectedLiveLot, setSelectedLiveLot] = useState<Lot | null>(null)
  const [entitlements, setEntitlements] = useState(DEFAULT_ENTITLEMENTS)
  const [userSettings, setUserSettings] = useState(DEFAULT_SETTINGS)
  const [locale, setLocale] = useState<Locale>(storedLocale)
  const [colors, setColors] = useState<[string, string, string]>(storedPalette)
  const [snowEnabled, setSnowEnabled] = useState(storedSnowEnabled)
  const [snowAmount, setSnowAmount] = useState(storedSnowAmount)
  const [solidColor, setSolidColor] = useState(() => storedValue('hexaparse-solid-color', '#030303'))
  const [themeMode, setThemeMode] = useState<'preset' | 'solid' | 'custom'>('preset')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const t = useCallback((key: TranslationKey) => translate(locale, key), [locale])
  const profile = telegramUser()

  const sendHaptic = useCallback(() => {
    if (userSettings.haptics) haptic()
  }, [userSettings.haptics])

  const persistColors = useCallback((next: [string, string, string]) => {
    setColors(next)
    localStorage.setItem('hexaparse-theme', JSON.stringify(next))
    saveCloudValue('hexaparse-theme', JSON.stringify(next), (message) => setError(message))
  }, [])

  const previewColors = useCallback((next: [string, string, string]) => {
    next.forEach((color, index) => document.documentElement.style.setProperty(`--orb-${index + 1}`, color))
  }, [])

  const toggleSnow = (enabled: boolean) => {
    sendHaptic()
    setSnowEnabled(enabled)
    localStorage.setItem('hexaparse-snow-enabled', String(enabled))
    saveCloudValue('hexaparse-snow-enabled', String(enabled), (message) => setError(message))
  }

  const updateSnowAmount = (amount: number) => {
    const boundedAmount = Math.min(MAX_SNOWFLAKES, Math.max(MIN_SNOWFLAKES, amount))
    setSnowAmount(boundedAmount)
    localStorage.setItem('hexaparse-snow-amount', String(boundedAmount))
    saveCloudValue('hexaparse-snow-amount', String(boundedAmount), (message) => setError(message))
  }

  const persistLocale = async (next: Locale) => {
    setLocale(next)
    localStorage.setItem('hexaparse-language', next)
    saveCloudValue('hexaparse-language', next, (message) => setError(message))
    try {
      setUserSettings(await saveUserSettings({ language: next }))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
    }
  }

  const selectPreset = async (preset: Preset) => {
    sendHaptic()
    setThemeMode('preset')
    previewColors(preset.colors)
    persistColors(preset.colors)
    setSolidColor('#030303')
    document.documentElement.style.setProperty('--solid-bg', '#030303')
    localStorage.setItem('hexaparse-solid-color', JSON.stringify('#030303'))
    try {
      setUserSettings(await saveUserSettings({
        theme_preset: preset.name,
        solid_color: '#030303',
        custom_theme: null,
      }))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
    }
  }

  const applySolid = async () => {
    sendHaptic()
    setThemeMode('solid')
    document.documentElement.style.setProperty('--solid-bg', solidColor)
    localStorage.setItem('hexaparse-solid-color', JSON.stringify(solidColor))
    saveCloudValue('hexaparse-solid-color', solidColor, (message) => setError(message))
    try {
      setUserSettings(await saveUserSettings({
        theme_preset: 'SOLID',
        solid_color: solidColor,
        custom_theme: null,
      }))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
    }
  }

  const saveCustomTheme = async () => {
    sendHaptic()
    try {
      const updated = await saveUserSettings({ theme_preset: 'CUSTOM', custom_theme: colors })
      setUserSettings(updated)
      setThemeMode('custom')
      persistColors(colors)
      setError('')
      setNotice(t('customSaved'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
    }
  }

  useEffect(() => {
    previewColors(colors)
    document.documentElement.style.setProperty('--solid-bg', solidColor)
    document.documentElement.classList.toggle('compact-mode', userSettings.compact_mode)
    document.documentElement.classList.toggle('solid-theme', themeMode === 'solid')
  }, [colors, previewColors, solidColor, themeMode, userSettings.compact_mode])

  useEffect(() => {
    document.documentElement.classList.toggle('low-motion', LOW_POWER_DEVICE)
    return () => document.documentElement.classList.remove('low-motion')
  }, [])

  useEffect(() => {
    if (PREVIEW_MODE) return
    void getEntitlements().then(setEntitlements).catch((cause: Error) => setError(cause.message))
    void getUserSettings().then((settings) => {
      setUserSettings(settings)
      setLocale(settings.language)
      localStorage.setItem('hexaparse-language', settings.language)
      if (settings.theme_preset === 'SOLID') {
        setThemeMode('solid')
        setSolidColor(settings.solid_color)
      } else if (settings.theme_preset === 'CUSTOM' && settings.custom_theme && settings.custom_theme_unlocked) {
        setThemeMode('custom')
        persistColors(settings.custom_theme)
      } else {
        const preset = PRESETS.find((item) => item.name === settings.theme_preset) ?? PRESETS[0]
        setThemeMode('preset')
        persistColors(preset.colors)
      }
    }).catch((cause: Error) => setError(cause.message))
  }, [persistColors])

  useEffect(() => {
    if (section !== 'scanner' || PREVIEW_MODE) return
    let timer: number | undefined
    let disposed = false
    let refreshing = false
    let retryDelay = 5_000

    const scheduleRefresh = (delay: number) => {
      if (!disposed) timer = window.setTimeout(() => void refresh(), delay)
    }

    const refresh = async () => {
      if (disposed || refreshing) return
      if (document.visibilityState === 'hidden') {
        scheduleRefresh(15_000)
        return
      }

      refreshing = true
      try {
        const result = await getLots()
        if (disposed) return
        setLiveLots((current) => sameLots(current, result.lots) ? current : result.lots)
        setEntitlements((current) => sameEntitlements(current, result.entitlements) ? current : result.entitlements)
        retryDelay = 5_000
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : t('error'))
        retryDelay = Math.min(retryDelay * 2, 60_000)
      } finally {
        refreshing = false
        scheduleRefresh(retryDelay)
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      if (timer !== undefined) window.clearTimeout(timer)
      void refresh()
    }

    void refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [section, t])

  const scanResultIds = JSON.stringify(scanResults.map((lot) => lot.id))

  useEffect(() => {
    if (!scanResultsOpen || scanResults.length === 0) return
    const ids = JSON.parse(scanResultIds) as string[]
    let timer: number | undefined
    let disposed = false

    const refreshStatuses = async () => {
      try {
        const statuses = await getLotStatuses(ids)
        if (disposed) return
        setScanResults((current) => current.map((lot) => {
          const isAvailable = statuses[lot.id] ?? false
          return lot.is_available === isAvailable ? lot : { ...lot, is_available: isAvailable }
        }))
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : t('error'))
      } finally {
        if (!disposed) timer = window.setTimeout(() => void refreshStatuses(), 5_000)
      }
    }

    void refreshStatuses()
    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [scanResultsOpen, scanResultIds, scanResults.length, t])

  const selectedLiveLotId = selectedLiveLot?.id
  useEffect(() => {
    if (!selectedLiveLotId) return
    const lotId = selectedLiveLotId
    let timer: number | undefined
    let disposed = false

    const refreshStatus = async () => {
      try {
        const statuses = await getLotStatuses([lotId])
        if (disposed) return
        setSelectedLiveLot((current) => {
          if (!current) return current
          const isAvailable = statuses[lotId] ?? false
          return current.is_available === isAvailable ? current : { ...current, is_available: isAvailable }
        })
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : t('error'))
      } finally {
        if (!disposed) timer = window.setTimeout(() => void refreshStatus(), 5_000)
      }
    }

    void refreshStatus()
    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [selectedLiveLotId, t])

  const runScan = useCallback(async () => {
    sendHaptic()
    setLoading(true)
    setError('')
    try {
      const result = await scan(backdrop, collection)
      setScanResults(result.lots.slice(0, 3))
      setScanHasRun(true)
      setScanResultsOpen(false)
      setEntitlements(result.entitlements)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t('scanError')
      setError(message)
      if (message.includes('backdrop filters')) setSection('plans')
    } finally {
      setLoading(false)
    }
  }, [backdrop, collection, sendHaptic, t])

  const buyPlan = useCallback(async (plan: Exclude<Plan, 'free'>) => {
    sendHaptic()
    try {
      const invoiceLink = await createInvoice(plan)
      openInvoice(invoiceLink, (status) => {
        if (status === 'paid') {
          void getEntitlements().then(setEntitlements).catch((cause: Error) => setError(cause.message))
          void getUserSettings().then(setUserSettings).catch((cause: Error) => setError(cause.message))
        }
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('error'))
    }
  }, [sendHaptic, t])

  const changeSection = useCallback((next: Section) => {
    sendHaptic()
    setError('')
    setNotice('')
    setScanResultsOpen(false)
    setSelectedLiveLot(null)
    setSection(next)
  }, [sendHaptic])
  const goScanner = useCallback(() => changeSection('scanner'), [changeSection])
  const goPlans = useCallback(() => changeSection('plans'), [changeSection])
  const goProfile = useCallback(() => changeSection('profile'), [changeSection])
  const goSettings = useCallback(() => changeSection('settings'), [changeSection])
  const handleBackdropChange = useCallback((next: string) => {
    sendHaptic()
    if (next !== BACKDROPS[0] && !entitlements.backdrop_filter) {
      setSection('plans')
      return
    }
    setBackdrop(next)
  }, [entitlements.backdrop_filter, sendHaptic])
  const handleCollectionChange = useCallback((next: string) => {
    sendHaptic()
    setCollection(next)
  }, [sendHaptic])
  const handleScan = useCallback(() => { void runScan() }, [runScan])

  const applyPromo = async () => {
    sendHaptic()
    setPromoBusy(true)
    setError('')
    try {
      await redeemPromo(promoCode)
      setPromoCode('')
      setNotice(t('promoApplied'))
      setEntitlements(await getEntitlements())
      setUserSettings(await getUserSettings())
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.toLowerCase() : ''
      setError(
        message.includes('disabled') ? t('promoDisabled')
          : message.includes('invalid') || message.includes('already') ? t('promoInvalid')
            : t('error'),
      )
    } finally {
      setPromoBusy(false)
    }
  }

  return (
    <>
      <AmbientBackground />
      {snowEnabled && <Snowfall count={snowAmount} />}
      <main className="app-shell min-h-screen">
      <header className="topbar">
        <div className="brand">
          <BrandLogo />
          <div><strong>HEXAPARSE</strong><span>{t('giftMarket')}</span></div>
        </div>
        <nav className="desktop-nav" aria-label="Main navigation">
          <NavButton active={section === 'scanner'} onClick={goScanner} icon="scanner">{t('scanner')}</NavButton>
          <NavButton active={section === 'plans'} onClick={goPlans} icon="plans">{t('plans')}</NavButton>
          <NavButton active={section === 'profile'} onClick={goProfile} icon="profile">{t('profile')}</NavButton>
          <NavButton active={section === 'settings'} onClick={goSettings} icon="settings">{t('settings')}</NavButton>
        </nav>
        <div className="header-actions">
          <span className="plan-chip"><span className="live-dot" aria-hidden="true" />{entitlements.plan === 'free' ? <Activity size={14} strokeWidth={2} /> : <Crown size={14} strokeWidth={2} />}{entitlements.plan === 'free' ? 'FREE' : entitlements.plan === 'lite' ? 'PRO LITE' : 'HEXAPARSE PRO'}</span>
        </div>
      </header>

      {PREVIEW_MODE && <div className="preview-notice" role="status">{t('visualPreviewOnly')}</div>}

      {section === 'scanner' && (
        <Scanner
          t={t}
          backdrop={backdrop}
          collection={collection}
          entitlements={entitlements}
          liveLots={liveLots}
          scanResults={scanResults}
          scanHasRun={scanHasRun}
          loading={loading}
          error={error}
          onBackdrop={handleBackdropChange}
          onCollection={handleCollectionChange}
          onScan={handleScan}
          onOpenScanResults={() => setScanResultsOpen(true)}
          onOpenLiveLot={(lot) => setSelectedLiveLot(lot)}
        />
      )}

      {section === 'plans' && (
        <Plans
          t={t}
          locale={locale}
          entitlements={entitlements}
          error={error}
          onBuy={buyPlan}
        />
      )}

      {section === 'settings' && (
        <SettingsPage
          t={t}
          locale={locale}
          colors={colors}
          solidColor={solidColor}
          themeMode={themeMode}
          settings={userSettings}
          snowEnabled={snowEnabled}
          snowAmount={snowAmount}
          error={error}
          notice={notice}
          onLanguage={(next) => { sendHaptic(); void persistLocale(next) }}
          onPreset={(preset) => void selectPreset(preset)}
          onSolidColor={(color) => { sendHaptic(); setSolidColor(color); document.documentElement.style.setProperty('--solid-bg', color) }}
          onApplySolid={() => void applySolid()}
          onSnowChange={toggleSnow}
          onSnowAmountChange={updateSnowAmount}
          onCustomColor={(index, color) => {
            sendHaptic()
            const next = [...colors] as [string, string, string]
            next[index] = color
            setColors(next)
            previewColors(next)
          }}
          onSaveCustom={() => void saveCustomTheme()}
          onPlans={goPlans}
        />
      )}

      {section === 'profile' && (
        <ProfilePage
          t={t}
          locale={locale}
          profile={profile}
          entitlements={entitlements}
          promoCode={promoCode}
          promoBusy={promoBusy}
          notice={notice}
          error={error}
          onPromoCode={setPromoCode}
          onRedeem={() => void applyPromo()}
        />
      )}

      {scanResultsOpen && scanResults.length > 0 && (
        <ScanResultsModal t={t} lots={scanResults} onClose={() => setScanResultsOpen(false)} />
      )}
      {selectedLiveLot && (
        <LiveLotModal t={t} lot={selectedLiveLot} onClose={() => setSelectedLiveLot(null)} />
      )}

      <footer>© HEXAPARSE · MIT LICENSE</footer>

      <nav className="mobile-dock" aria-label="Mobile navigation">
        <NavButton active={section === 'scanner'} onClick={goScanner} icon="scanner">{t('scanner')}</NavButton>
        <NavButton active={section === 'plans'} onClick={goPlans} icon="plans">{t('plans')}</NavButton>
        <NavButton active={section === 'profile'} onClick={goProfile} icon="profile">{t('profile')}</NavButton>
        <NavButton active={section === 'settings'} onClick={goSettings} icon="settings">{t('settings')}</NavButton>
      </nav>
      </main>
    </>
  )
}

const NAV_ICONS = {
  scanner: <Radar size={18} strokeWidth={2} />,
  plans: <Crown size={18} strokeWidth={2} />,
  profile: <UserRound size={18} strokeWidth={2} />,
  settings: <Settings size={18} strokeWidth={2} />,
}

const NavButton = memo(function NavButton({
  active, onClick, icon, children,
}: {
  active: boolean
  onClick: () => void
  icon: keyof typeof NAV_ICONS
  children: string
}) {
  return <button className={`nav-button ${active ? 'active' : ''}`} onClick={onClick}>{NAV_ICONS[icon]}<span>{children}</span></button>
})

function Scanner({
  t, backdrop, collection, entitlements, liveLots, scanResults, scanHasRun, loading, error,
  onBackdrop, onCollection, onScan, onOpenScanResults, onOpenLiveLot,
}: {
  t: (key: TranslationKey) => string
  backdrop: string
  collection: string
  entitlements: Entitlements
  liveLots: Lot[]
  scanResults: Lot[]
  scanHasRun: boolean
  loading: boolean
  error: string
  onBackdrop: (value: string) => void
  onCollection: (value: string) => void
  onScan: () => void
  onOpenScanResults: () => void
  onOpenLiveLot: (lot: Lot) => void
}) {
  const previewLot = scanResults.find((lot) => lot.is_available) ?? scanResults[0]

  return (
    <section className="scanner-view view-enter">
      <div className="scanner-title">
        <div><span className="eyebrow"><span className="live-dot" /> {t('liveMonitor')}</span><h1>{t('scanTitle')}</h1><p>{t('scanSubtitle')}</p></div>
        <div className="scan-quota"><span>{t('dailyScans')}</span><strong>{entitlements.scans_used}<small> / {entitlements.scans_limit ?? '∞'}</small></strong></div>
      </div>

      <div className="scan-preview glass">
        <button
          type="button"
          className={`scan-preview-tile ${previewLot ? 'has-result' : ''}`}
          onClick={onOpenScanResults}
          disabled={!scanResults.length}
          aria-label={scanResults.length ? t('scanTileOpen') : t('scanTileHint')}
        >
          {previewLot ? (
            <NftArtwork lot={previewLot} key={previewLot.id} />
          ) : <CircleHelp size={38} strokeWidth={1.5} />}
        </button>
        <div className="scan-preview-copy">
          <span className="eyebrow">{t('scanResultTitle')}</span>
          <strong>{scanHasRun ? (scanResults.length ? `${scanResults.length} ${t('lots')}` : t('scanTileEmpty')) : t('scanNotRun')}</strong>
          <span>{scanHasRun && scanResults.length ? t('scanTileOpen') : t('scanTileHint')}</span>
        </div>
      </div>

      <section className="filter-panel glass">
        <div className="section-heading">
          <div><Settings2 size={16} strokeWidth={2} /><span>{t('filters')}</span></div>
          <span className={entitlements.backdrop_filter ? 'access-tag unlocked' : 'access-tag'}>{entitlements.backdrop_filter ? t('proEnabled') : t('proOnly')}</span>
        </div>
        <label className="filter-label">{t('collection')} <span className="optional">{t('optional')}</span></label>
        <div className="select-wrap">
          <select value={collection} onChange={(event) => onCollection(event.target.value)}>
            <option value="">{t('allCollections')}</option>
            <option>Plush Pepe</option><option>Magic Potion</option><option>Vintage Cigar</option><option>Heart Locket</option><option>Perfume Bottle</option>
          </select>
          <ChevronDown size={16} strokeWidth={2} />
        </div>
        <label className="filter-label">{t('backdrop')}</label>
        <div className="pills">{BACKDROPS.map((item, index) => {
          const label = index === 0 ? t('allBackdrops') : item
          const locked = item !== BACKDROPS[0] && !entitlements.backdrop_filter
          return <button key={item} className={backdrop === item ? 'pill selected' : 'pill'} onClick={() => onBackdrop(item)}>
            {locked && <LockKeyhole size={11} strokeWidth={2} />}{label}
          </button>
        })}</div>
        <button className="btn-primary scan-button" onClick={onScan} disabled={loading || PREVIEW_MODE}>
          <Radar size={17} strokeWidth={2} />{loading ? t('scanning') : t('scanAction')}<ArrowUpRight size={17} strokeWidth={2} />
        </button>
      </section>

      <section className="feed-section">
        <div className="feed-heading"><div><h2>{t('opportunities')}</h2><span>{t('belowFloor')}</span></div><span className="result-count">{liveLots.length.toString().padStart(2, '0')} {t('lots')}</span></div>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <div className="live-lot-panel glass">
          {liveLots.length ? (
            <div className="live-lot-grid">
              {liveLots.map((lot) => <LiveLotCard key={lot.id} lot={lot} t={t} onOpen={onOpenLiveLot} />)}
            </div>
          ) : (
            <div className="live-lot-empty">
              <Radar size={22} strokeWidth={2} />
              <strong>{t('ready')}</strong>
              <span>{t('readyHint')}</span>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

function Plans({ t, locale, entitlements, error, onBuy }: {
  t: (key: TranslationKey) => string
  locale: Locale
  entitlements: Entitlements
  error: string
  onBuy: (plan: Exclude<Plan, 'free'>) => void
}) {
  const featuresLite = useMemo(() => [t('scansDay'), t('liteCap'), t('backdropAccess')], [t])
  const featuresPro = useMemo(() => [t('unlimited'), t('fullMarket'), t('priorityProfit')], [t])
  const buyLite = useCallback(() => onBuy('lite'), [onBuy])
  const buyPro = useCallback(() => onBuy('pro'), [onBuy])
  return (
    <section className="plans-view view-enter">
      <div className="view-title"><span className="eyebrow">{t('giftMarket')}</span><h1>{t('plansTitle')}</h1></div>
      <div className="plans-grid">
        <PlanCard locale={locale} t={t} name="PRO LITE" plan="lite" originalPrice={199} price={99} features={featuresLite} onBuy={buyLite} current={entitlements.plan === 'lite'} />
        <PlanCard locale={locale} t={t} name="HEXAPARSE PRO" plan="pro" originalPrice={499} price={299} features={featuresPro} onBuy={buyPro} current={entitlements.plan === 'pro'} featured />
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
    </section>
  )
}

function getNewYearCountdown(): string {
  const now = new Date()
  let deadline = Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59)
  if (now.getTime() > deadline) deadline = Date.UTC(now.getUTCFullYear() + 1, 11, 31, 23, 59, 59)
  const secondsLeft = Math.max(0, Math.floor((deadline - now.getTime()) / 1000))
  const days = Math.floor(secondsLeft / 86_400)
  const hours = Math.floor((secondsLeft % 86_400) / 3_600)
  const minutes = Math.floor((secondsLeft % 3_600) / 60)
  const seconds = secondsLeft % 60
  const clock = [hours, minutes, seconds].map((part) => part.toString().padStart(2, '0')).join(':')
  return `${days}D ${clock}`
}

function SaleBadge({ t }: { t: (key: TranslationKey) => string }) {
  const [countdown, setCountdown] = useState(getNewYearCountdown)
  useEffect(() => {
    const timer = window.setInterval(() => setCountdown(getNewYearCountdown()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <span className="sale-badge">{`${t('newYearSale')} | ${countdown}`}</span>
}

function ProfilePage({
  t, locale, profile, entitlements, promoCode, promoBusy, notice, error,
  onPromoCode, onRedeem,
}: {
  t: (key: TranslationKey) => string
  locale: Locale
  profile: TelegramUser | null
  entitlements: Entitlements
  promoCode: string
  promoBusy: boolean
  notice: string
  error: string
  onPromoCode: (code: string) => void
  onRedeem: () => void
}) {
  const planName = entitlements.plan === 'lite' ? 'PRO LITE' : entitlements.plan === 'pro' ? 'HEXAPARSE PRO' : 'FREE'
  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
  const expiry = entitlements.subscription_expires_at
    ? new Date(entitlements.subscription_expires_at).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-US')
    : '—'
  const initials = (displayName || profile?.username || '?').slice(0, 1).toUpperCase()
  return (
    <section className="profile-view view-enter">
      <div className="view-title"><span className="eyebrow">{t('account')}</span><h1>{t('profileTitle')}</h1></div>
      <section className="settings-card glass profile-card">
        <div className="profile-identity">
          <div className="profile-avatar">
            {profile?.photo_url ? <img src={profile.photo_url} alt={displayName || profile.username || 'Telegram profile'} /> : <span>{initials}</span>}
          </div>
          <div className="profile-user">
            <strong>{displayName || (profile?.username ? `@${profile.username}` : t('accountUnavailable'))}</strong>
            <span>{profile?.username ? `@${profile.username}` : t('usernameMissing')}</span>
          </div>
        </div>
        {profile ? <div className="profile-id">{t('accountId')} <strong>{profile.id}</strong></div> : <p className="settings-description">{t('accountUnavailable')}</p>}
      </section>

      <section className="settings-card glass">
        <div className="section-heading"><div><Crown size={16} strokeWidth={2} /><span>{t('currentPlan')}</span></div><span className="access-tag unlocked">{entitlements.plan === 'free' ? 'FREE' : 'PRO ACTIVE'}</span></div>
        <h2 className="profile-plan-name">{planName}</h2>
        <div className="profile-stats">
          <div><span>{t('dailyLimit')}</span><strong>{entitlements.scans_limit ?? t('unlimited')}</strong></div>
          <div><span>{t('lotLimit')}</span><strong><StarIcon size={15} />{entitlements.price_cap.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')}</strong></div>
          <div><span>{t('expiration')}</span><strong>{expiry}</strong></div>
        </div>
      </section>

      <section className="settings-card glass">
        <div className="section-heading"><div><Zap size={16} strokeWidth={2} /><span>{t('promoTitle')}</span></div></div>
        <p className="settings-description">{t('promoHint')} {t('promoTestInfo')}</p>
        {!entitlements.promo_enabled && <p className="promo-disabled">{t('promoDisabled')}</p>}
        <form className="promo-form" onSubmit={(event) => { event.preventDefault(); onRedeem() }}>
          <input value={promoCode} onChange={(event) => onPromoCode(event.target.value)} placeholder={t('promoPlaceholder')} autoComplete="off" />
          <button className="btn-primary" type="submit" disabled={promoBusy || !promoCode.trim()}>{promoBusy ? '…' : t('promoRedeem')}</button>
        </form>
        {notice && <div className="success-note" role="status">{notice}</div>}
        {error && <div className="error-banner" role="alert">{error}</div>}
      </section>
    </section>
  )
}

function SettingsPage({
  t, locale, colors, solidColor, themeMode, settings, snowEnabled, snowAmount, error, notice,
  onLanguage, onPreset, onSolidColor, onApplySolid, onCustomColor,
  onSaveCustom, onPlans, onSnowChange, onSnowAmountChange,
}: {
  t: (key: TranslationKey) => string
  locale: Locale
  colors: [string, string, string]
  solidColor: string
  themeMode: 'preset' | 'solid' | 'custom'
  settings: UserSettings
  snowEnabled: boolean
  snowAmount: number
  error: string
  notice: string
  onLanguage: (locale: Locale) => void
  onPreset: (preset: Preset) => void
  onSolidColor: (color: string) => void
  onApplySolid: () => void
  onSnowChange: (enabled: boolean) => void
  onSnowAmountChange: (amount: number) => void
  onCustomColor: (index: number, color: string) => void
  onSaveCustom: () => void
  onPlans: () => void
}) {
  return (
    <section className="settings-view view-enter">
      <div className="view-title"><span className="eyebrow">{t('giftMarket')}</span><h1>{t('settingsTitle')}</h1></div>

      <section className="settings-card glass">
        <div className="section-heading"><div><Settings size={16} strokeWidth={2} /><span>{t('language')}</span></div></div>
        <div className="language-options">{(['ru', 'en'] as Locale[]).map((value) =>
          <button key={value} className={`language-option ${locale === value ? 'selected' : ''}`} onClick={() => onLanguage(value)}>{value.toUpperCase()}</button>,
        )}</div>
      </section>

      <section className="settings-card glass">
        <div className="section-heading"><div><Palette size={16} strokeWidth={2} /><span>{t('themes')}</span></div></div>
        <span className="filter-label">{t('presets')}</span>
        <div className="preset-list">{PRESETS.map((preset) =>
          <button key={preset.name} onClick={() => onPreset(preset)} className={`preset ${themeMode === 'preset' && colors.join() === preset.colors.join() ? 'preset-active' : ''}`}>
            <span className="swatches">{preset.colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}</span>
            {preset.name}
            {themeMode === 'preset' && colors.join() === preset.colors.join() && <Check size={15} strokeWidth={2} />}
          </button>,
        )}</div>

        <span className="filter-label">{t('solid')}</span>
        <div className="solid-options">{SOLID_COLORS.map((color) =>
          <button key={color} className={`solid-swatch ${solidColor === color && themeMode === 'solid' ? 'solid-active' : ''}`} style={{ backgroundColor: color }} onClick={() => onSolidColor(color)} aria-label={color} />,
        )}<input className="solid-picker" type="color" value={solidColor} onChange={(event) => onSolidColor(event.target.value)} aria-label={t('solid')} /></div>
        <div className="solid-preview" style={{ backgroundColor: solidColor }}><span>{t('themePreview')}</span><Star size={18} strokeWidth={2} /></div>
        <button className="btn-glass settings-action" onClick={onApplySolid}>{t('applySolid')}<Check size={15} strokeWidth={2} /></button>
        <div className="snow-setting">
          <div className="snow-setting-copy">
            <strong>{t('snowEffect')}</strong>
            <span>{t('snowEffectHint')}</span>
          </div>
          <button
            type="button"
            className="snow-switch"
            role="switch"
            aria-checked={snowEnabled}
            aria-label={t('snowEffect')}
            onClick={() => onSnowChange(!snowEnabled)}
          >
            <span />
          </button>
        </div>
        <div className="snow-amount">
          <div className="snow-amount-heading">
            <label htmlFor="snow-amount">{t('snowAmount')}</label>
            <output htmlFor="snow-amount">{snowAmount}</output>
          </div>
          <input
            id="snow-amount"
            className="snow-range"
            type="range"
            min={MIN_SNOWFLAKES}
            max={MAX_SNOWFLAKES}
            step={1}
            value={snowAmount}
            onChange={(event) => onSnowAmountChange(Number(event.target.value))}
          />
          <span className="snow-amount-hint">{t('snowAmountHint')}</span>
        </div>
      </section>

      <section className="settings-card glass">
        <div className="section-heading"><div><Palette size={16} strokeWidth={2} /><span>{t('customTheme')}</span></div>
          {!settings.custom_theme_unlocked && <span className="access-tag">{t('proOnly')}</span>}
        </div>
        {settings.custom_theme_unlocked ? <>
          <p className="settings-description">{t('customHint')}</p>
          <div className="custom-colors">{colors.map((color, index) =>
            <label key={index} className="color-control"><span>ORB {index + 1}</span><input type="color" value={color} onChange={(event) => onCustomColor(index, event.target.value)} /></label>,
          )}</div>
          <div className="ambient-preview"><span>{t('themePreview')}</span><div className="preview-orbs">{colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}</div></div>
          <button className="btn-primary settings-action" onClick={onSaveCustom}>{t('saveTheme')}<Check size={15} strokeWidth={2} /></button>
        </> : <>
          <p className="settings-description">{t('customLocked')}</p>
          <button className="btn-glass settings-action" onClick={onPlans}>{t('viewPlans')}<LockKeyhole size={14} strokeWidth={2} /></button>
        </>}
      </section>

      <section className="settings-card glass social-card">
        <div className="section-heading"><div><ExternalLink size={16} strokeWidth={2} /><span>{t('socials')}</span></div></div>
        <div className="social-links">
          <SocialLink href={socials.telegram} label={t('tgChannel')} />
          <SocialLink href={socials.tiktok} label={t('tiktok')} />
        </div>
        <p className="settings-description">{t('configureSocials')}</p>
      </section>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {notice && <div className="success-note" role="status">{notice}</div>}
    </section>
  )
}

function SocialLink({ href, label }: { href: string; label: string }) {
  return <a className="social-link" href={href} target="_blank" rel="noreferrer" onClick={(event) => {
    event.preventDefault()
    openBuyLink(href)
  }}>{label}<ArrowUpRight size={14} strokeWidth={2} /></a>
}

function ScanResultsModal({ t, lots, onClose }: {
  t: (key: TranslationKey) => string
  lots: Lot[]
  onClose: () => void
}) {
  return (
    <div
      className="modal-backdrop scan-results-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="scan-results-dialog glass" role="dialog" aria-modal="true" aria-label={t('scanResultsTitle')}>
        <button type="button" className="modal-close" onClick={onClose} aria-label={t('close')}>
          <X size={20} strokeWidth={2} />
        </button>
        <div className="scan-pick-grid">
          {lots.map((lot) => (
            <article className="scan-pick" key={lot.id} aria-label={`${lot.gift_name}${lot.gift_number !== null ? ` #${lot.gift_number}` : ''}`}>
              <div className="scan-pick-art">
                <NftArtwork lot={lot} />
                <LotAvailability lot={lot} t={t} />
              </div>
              <button
                type="button"
                className="scan-pick-buy"
                disabled={!lot.is_available || !lot.buy_url}
                aria-label={`${lot.is_available ? t('buyFor') : t('soldStatus')} ${lot.price_stars.toLocaleString()} Stars`}
                onClick={() => lot.buy_url && openBuyLink(lot.buy_url)}
              >
                <span>{t('buyFor')}</span>
                <strong>{lot.price_stars.toLocaleString()} <StarIcon size={15} /></strong>
                <ArrowUpRight size={15} strokeWidth={2} />
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

function LiveLotCard({ lot, t, onOpen }: { lot: Lot; t: (key: TranslationKey) => string; onOpen: (lot: Lot) => void }) {
  return (
    <article className="live-lot-card">
      <button
        type="button"
        className="live-lot-open"
        onClick={() => onOpen(lot)}
        aria-label={`${lot.gift_name}${lot.gift_number !== null ? ` #${lot.gift_number}` : ''}`}
      >
        <NftArtwork lot={lot} />
        <LotAvailability lot={lot} t={t} />
      </button>
      <button
        type="button"
        className="live-lot-buy"
        disabled={!lot.is_available || !lot.buy_url}
        aria-label={`${t('buyFor')} ${lot.price_stars.toLocaleString()} Stars`}
        onClick={() => lot.buy_url && openBuyLink(lot.buy_url)}
      >
        {t('buyFor')} <strong>{lot.price_stars.toLocaleString()} <StarIcon size={14} /></strong>
        <ArrowUpRight size={14} strokeWidth={2} />
      </button>
    </article>
  )
}

function NftArtwork({ lot }: { lot: Lot }) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const [failedBackdropUrl, setFailedBackdropUrl] = useState<string | null>(null)
  const imageAvailable = Boolean(lot.image_url && lot.image_url !== failedImageUrl)
  const backdropAvailable = Boolean(lot.backdrop_image_url && lot.backdrop_image_url !== failedBackdropUrl)
  const giftLabel = `${lot.gift_name}${lot.gift_number !== null ? ` #${lot.gift_number}` : ''}`

  return (
    <div className="nft-artwork" role="img" aria-label={giftLabel}>
      {imageAvailable ? (
        <>
          {backdropAvailable && (
            <img
              className="nft-backdrop"
              src={lot.backdrop_image_url ?? undefined}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailedBackdropUrl(lot.backdrop_image_url)}
            />
          )}
          <img
            className="nft-image"
            src={lot.image_url ?? undefined}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedImageUrl(lot.image_url)}
          />
        </>
      ) : (
        <span className="nft-fallback" aria-hidden="true"><CircleHelp size={36} strokeWidth={1.5} /></span>
      )}
    </div>
  )
}

function LotAvailability({ lot, t }: { lot: Lot; t: (key: TranslationKey) => string }) {
  return (
    <span
      className={`lot-availability-dot ${lot.is_available ? 'available' : 'sold'}`}
      role="img"
      aria-label={lot.is_available ? t('availableStatus') : t('soldStatus')}
    />
  )
}

function LiveLotModal({ t, lot, onClose }: {
  t: (key: TranslationKey) => string
  lot: Lot
  onClose: () => void
}) {
  return (
    <div
      className="modal-backdrop live-lot-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="live-lot-dialog glass" role="dialog" aria-modal="true" aria-label={lot.gift_name}>
        <button type="button" className="modal-close" onClick={onClose} aria-label={t('close')}>
          <X size={20} strokeWidth={2} />
        </button>
        <div className="live-lot-dialog-art">
          <NftArtwork lot={lot} />
          <LotAvailability lot={lot} t={t} />
        </div>
        <button
          type="button"
          className="live-lot-dialog-buy"
          disabled={!lot.is_available || !lot.buy_url}
          aria-label={`${lot.is_available ? t('buyFor') : t('soldStatus')} ${lot.price_stars.toLocaleString()} Stars`}
          onClick={() => lot.buy_url && openBuyLink(lot.buy_url)}
        >
          {t('buyFor')} <strong>{lot.price_stars.toLocaleString()} <StarIcon size={16} /></strong>
          <ArrowUpRight size={16} strokeWidth={2} />
        </button>
      </section>
    </div>
  )
}

const PlanCard = memo(function PlanCard({ locale, t, name, plan, originalPrice, price, features, onBuy, current, featured = false }: {
  locale: Locale
  t: (key: TranslationKey) => string
  name: string
  plan: Exclude<Plan, 'free'>
  originalPrice: number
  price: number
  features: string[]
  onBuy: () => void
  current: boolean
  featured?: boolean
}) {
  const tagline = plan === 'pro' ? t('proTagline') : t('liteTagline')
  return <article className={`plan-card glass ${featured ? 'featured-plan' : ''}`} lang={locale}>
    <SaleBadge t={t} />
    <div className="plan-title"><div><span className="eyebrow">{tagline}</span><h2>{name}</h2></div>{featured && <Crown size={20} strokeWidth={2} />}</div>
    <div className="plan-price">
      <del className="old-plan-price"><span>{originalPrice}</span><StarIcon size={13} /></del>
      <strong>{price}</strong><StarIcon size={19} /><span>{t('days30')}</span>
    </div>
    <ul>{features.map((feature) => <li key={feature}><Check size={15} strokeWidth={2} />{feature}</li>)}</ul>
    <button className={current ? 'btn-glass plan-action' : 'btn-primary plan-action'} onClick={onBuy} disabled={current}>{current ? t('currentPlan') : t('upgrade')}{!current && <ArrowUpRight size={15} strokeWidth={2} />}</button>
  </article>
})
