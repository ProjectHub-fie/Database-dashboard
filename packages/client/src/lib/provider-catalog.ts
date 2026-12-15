import { ProviderCatalogEntry } from './types'

/**
 * The provider the server registers today. `POST /api/connections/*` pins
 * `providerId` to this value server-side, so offering it can never send an
 * unsupported id.
 */
export const FALLBACK_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'neon',
    name: 'Neon PostgreSQL',
    kind: 'postgres',
    available: true,
    authMethods: ['connection', 'api'],
    controlPlane: true,
    capabilities: [],
  },
]

/**
 * Example database URL for the selected provider's engine, used as the input
 * placeholder. Defaults to the Postgres shape so catalogs shipping with no
 * kind still render a sensible hint.
 */
export function urlPlaceholderFor(provider: ProviderCatalogEntry): string {
  switch (provider.kind) {
    case 'mongodb':
      return 'mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/myDB?retryWrites=true&w=majority'
    case 'mysql':
      return 'mysql://user:password@db.example.com:3306/mydb'
    case 'mariadb':
      return 'mariadb://user:password@db.example.com:3306/mydb'
    default:
      return 'postgresql://user:password@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require'
  }
}

/**
 * Example provider API key: Neon keys start with `neon_`, MongoDB Atlas
 * digest credentials are `publicKey:privateKey`.
 */
export function apiKeyPlaceholderFor(provider: ProviderCatalogEntry): string {
  if (provider.id === 'mongodb-atlas') return 'publicKey:privateKey'
  return 'neon_xxxxxxxxxxxxxxxx'
}

export interface CatalogState {
  /** Providers from `GET /api/providers`, or null when the request failed. */
  providers: ProviderCatalogEntry[] | null
  /** Message shown under the selector when the catalog is unavailable. */
  issue: string | null
}

/**
 * Resolve what the connection forms should render.
 *
 * A failed catalog fetch must not blank the selector. Without a fallback the
 * dropdown renders empty and the submit button disables itself, so a deployment
 * whose API is misconfigured looks like it has no providers at all instead of
 * saying what is actually wrong. Returns null only while the first request is
 * still in flight.
 */
export function resolveCatalog({ providers, issue }: CatalogState): ProviderCatalogEntry[] | null {
  if (providers) return providers
  return issue ? FALLBACK_CATALOG : null
}

/** Whether the selected provider supports a given auth method. */
export function supportsAuthMethod(
  catalog: ProviderCatalogEntry[] | null,
  providerId: string,
  method: 'connection' | 'api',
): boolean {
  const entry = catalog?.find((p) => p.id === providerId)
  // `available` is part of the gate, not just documentation: a provider can
  // declare the auth methods it implements and still be unshippable (coming
  // soon, or blocked), and selecting it would open a workflow that cannot work.
  return entry?.available === true && entry.authMethods.includes(method)
}

/** Providers a form can offer for the given auth method. */
export function usableProviders(
  catalog: ProviderCatalogEntry[] | null,
  method: 'connection' | 'api',
): ProviderCatalogEntry[] {
  return (catalog ?? []).filter((p) => p.available && p.authMethods.includes(method))
}

/**
 * Providers that are shown but not selectable because the implementation is
 * still being finished. They carry the "Coming soon" badge; the flag comes from
 * the server so shipping the provider removes the badge with no UI change.
 */
export function comingSoonProviders(catalog: ProviderCatalogEntry[] | null): ProviderCatalogEntry[] {
  return (catalog ?? []).filter((p) => p.comingSoon === true)
}

/** Roadmap entries with no implementation behind them yet. */
export function plannedProviders(catalog: ProviderCatalogEntry[] | null): ProviderCatalogEntry[] {
  return (catalog ?? []).filter((p) => !p.available && p.comingSoon !== true)
}

/** Engine family label, used where the provider name alone is not descriptive. */
export function engineLabel(kind: ProviderCatalogEntry['kind']): string {
  switch (kind) {
    case 'mongodb':
      return 'Document'
    case 'mysql':
      return 'MySQL'
    case 'mariadb':
      return 'MariaDB'
    default:
      return 'PostgreSQL'
  }
}

/**
 * The value of an untouched provider selector. The forms render this as a
 * disabled "Choose a provider" placeholder, so the engine is never implied: a
 * connection opened against the wrong provider looks identical to a successful
 * one until data does not match.
 */
export const NO_PROVIDER = ''

/**
 * Which provider stays selected after the catalog loads or reloads.
 *
 * A missing or no-longer-available provider clears back to the placeholder
 * instead of falling through to the first available engine. Auto-selecting was
 * the original behaviour and it quietly substituted a different provider for
 * the one the operator had in mind.
 */
export function reconcileProviderSelection(current: string, catalog: ProviderCatalogEntry[]): string {
  return current && catalog.some((p) => p.id === current && p.available) ? current : NO_PROVIDER
}

/** Message for a catalog failure, distinguishing a misconfigured deployment. */
export function catalogIssueMessage(errorCode: string | undefined): string {
  return errorCode === 'API_NOT_CONFIGURED'
    ? 'This deployment has no API origin configured, so the provider catalog is unavailable. Showing Neon only.'
    : 'Could not load the provider catalog. Showing Neon only.'
}
