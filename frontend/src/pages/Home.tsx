import { House } from 'lucide-react'

import { TwoWeeks } from '@/components/HomePanels'
import { Page, PageHeader } from '@/components/Page'

export function Home() {
  return (
    <Page>
      <PageHeader title="Home" icon={House} />
      <TwoWeeks />
    </Page>
  )
}
