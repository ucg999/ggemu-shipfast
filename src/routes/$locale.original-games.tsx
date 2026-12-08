import { createFileRoute, redirect } from '@tanstack/react-router'
import { normalizeLocale } from '#/lib/i18n'
export const Route = createFileRoute('/$locale/original-games')({
  beforeLoad: ({ params }) => { throw redirect({ to: '/$locale/mahjong', params: { locale: normalizeLocale(params.locale) } }) },
})
