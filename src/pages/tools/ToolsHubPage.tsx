import { AppShell } from '../../components/layout/AppShell';
import { DarHouse } from '../../components/ui/DarHouse';
import { useI18n } from '../../lib/i18n';
import { Page, ToolHero } from './ui';

/** «الدار»: every tool is a room of one Gulf house; tapping the room opens the tool (see DarHouse for the route to room map). */
export function ToolsHubPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'الأدوات' : 'Tools'} />
        <DarHouse />
      </Page>
    </AppShell>
  );
}
