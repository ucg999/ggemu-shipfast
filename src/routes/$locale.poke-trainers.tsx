import { createFileRoute } from '@tanstack/react-router'
import { PokeChallenge } from '#/components/poke-challenge'
import { MemberAccountButton } from '#/components/member-account'
import { useMemberSession } from '#/lib/member-client'
import { normalizeLocale } from '#/lib/i18n'

const ignoreBalance=()=>{}
export const Route=createFileRoute('/$locale/poke-trainers')({
 head:()=>({meta:[{title:'选择对手｜挑战训练家'},{name:'robots',content:'noindex'}]}),
 component:TrainerOpponentsPage,
})
function TrainerOpponentsPage(){
 const locale=normalizeLocale(Route.useParams().locale),member=useMemberSession()
 return <PokeChallenge screen="opponents" locale={locale} owned={[]} initialTeam={[]} memberId={member?.id} accountControl={<MemberAccountButton locale={locale}/>} onBalance={ignoreBalance} onClose={()=>window.location.assign(`/${locale}/poke-arena?challenge=1`)}/>
}
