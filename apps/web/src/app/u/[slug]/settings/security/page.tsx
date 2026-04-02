import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { getPublicBaseUrl } from '@/lib/http'
import { readMcpSettings } from '@/lib/mcp/settings'
import { getRuntimeCapabilities } from '@/lib/runtime/capabilities'
import { getSession } from '@/lib/runtime/session'
import { patService } from '@/lib/services'
import { get2FAStatus } from './actions'
import { normalizeTwoFactorStatus } from './status'
import { SettingsPageContent } from './settings-page-content'

export default async function SecuritySettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  await params

  const session = await getSession()
  if (!session) redirect('/login')

  const caps = getRuntimeCapabilities()
  const status = caps.twoFactor ? await get2FAStatus() : null
  if (caps.twoFactor && (!status || !status.ok)) redirect('/login')

  const { enabled, verifiedAt, recoveryCodesRemaining } = normalizeTwoFactorStatus(status)
  const releaseVersion =
    process.env.ARCHE_GIT_SHA?.trim() ||
    process.env.ARCHE_RELEASE_VERSION?.trim() ||
    'dev'
  const requestHeaders = await headers()
  const baseUrl = getPublicBaseUrl(new Headers(requestHeaders), 'http://localhost')
  const mcpSettings = caps.mcp ? await readMcpSettings() : null
  const personalAccessTokens = caps.mcp
    ? await patService.findManyByUserId(session.user.id)
    : []

  return (
    <SettingsPageContent
      passwordChangeEnabled={caps.auth}
      twoFactorEnabled={caps.twoFactor}
      enabled={enabled}
      verifiedAt={verifiedAt}
      recoveryCodesRemaining={recoveryCodesRemaining}
      mcpAvailable={caps.mcp}
      mcpEnabled={mcpSettings?.ok ? mcpSettings.enabled : false}
      mcpConfigError={mcpSettings && !mcpSettings.ok ? formatMcpConfigError(mcpSettings.error) : null}
      canManageMcp={session.user.role === 'ADMIN'}
      mcpBaseUrl={baseUrl}
      personalAccessTokens={personalAccessTokens.map((token) => ({
        id: token.id,
        name: token.name,
        scopes: token.scopes,
        createdAt: token.createdAt.toISOString(),
        expiresAt: token.expiresAt.toISOString(),
        lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
        revokedAt: token.revokedAt?.toISOString() ?? null,
      }))}
      releaseVersion={releaseVersion}
    />
  )
}

function formatMcpConfigError(error: string): string {
  switch (error) {
    case 'not_found':
      return 'Knowledge base configuration is not initialized yet.'
    case 'kb_unavailable':
      return 'Knowledge base configuration is unavailable.'
    case 'invalid_config':
      return 'Knowledge base configuration is invalid.'
    default:
      return 'Failed to read MCP settings.'
  }
}
