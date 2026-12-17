import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ChartLabelsContext } from './generative-ui/chart-block';
import { MapLabelsContext } from './generative-ui/map-block';
import { ChecklistLabelsContext } from './generative-ui/checklist-block';
import { ResourceLabelsContext } from './generative-ui/resource-block';
import { EmailLabelsContext } from './generative-ui/email-block';
import { SwatchLabelsContext } from './generative-ui/swatch-block';
import {
  AppActionsContext,
  AppLabelsContext,
  type AppActions,
} from './generative-ui/app-context';

/**
 * Translated toolbar labels for the cards inside generative UI blocks, and
 * what an app's ask button does: it sends its prompt like a suggested
 * follow-up question, and only while no other answer is on its way.
 */
export function BlockLabelsProvider({
  ask,
  children,
}: {
  ask?: (prompt: string) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('chatKit');
  const chartLabels = React.useMemo(
    () => ({
      showData: t('chart.showData'),
      hideData: t('chart.hideData'),
      copyCsv: t('chart.copyCsv'),
      copied: t('chart.copied'),
      label: t('chart.label'),
    }),
    [t],
  );

  const mapLabels = React.useMemo(
    () => ({
      label: t('map.label'),
      showAll: t('map.showAll'),
      openInOsm: t('map.openInOsm'),
      fullscreen: t('map.fullscreen'),
      closeFullscreen: t('map.closeFullscreen'),
      windowsHelpText: t('map.windowsHelpText'),
      macHelpText: t('map.macHelpText'),
      mobileHelpText: t('map.mobileHelpText'),
    }),
    [t],
  );

  const checklistLabels = React.useMemo(
    () => ({
      label: t('checklist.label'),
      progress: (done: number, total: number) =>
        t('checklist.progress', { done, total }),
      copy: t('checklist.copy'),
      copied: t('checklist.copied'),
    }),
    [t],
  );

  const resourceLabels = React.useMemo(
    () => ({ open: t('resource.open') }),
    [t],
  );

  const appLabels = React.useMemo(
    () => ({
      label: t('app.label'),
      reset: t('app.reset'),
      loading: t('app.loading'),
      partialError: t('app.partialError'),
    }),
    [t],
  );

  const appActions = React.useMemo<AppActions>(() => ({ ask }), [ask]);

  const emailLabels = React.useMemo(
    () => ({
      label: t('email.label'),
      recipient: t('email.recipient'),
      subject: t('email.subject'),
      body: t('email.body'),
      copy: t('email.copy'),
      copied: t('email.copied'),
      openInMail: t('email.openInMail'),
    }),
    [t],
  );

  const swatchLabels = React.useMemo(
    () => ({
      copy: (color: string) => t('swatch.copy', { color }),
      copied: t('swatch.copied'),
    }),
    [t],
  );

  return (
    <ChartLabelsContext.Provider value={chartLabels}>
      <MapLabelsContext.Provider value={mapLabels}>
        <ChecklistLabelsContext.Provider value={checklistLabels}>
          <EmailLabelsContext.Provider value={emailLabels}>
            <ResourceLabelsContext.Provider value={resourceLabels}>
              <AppLabelsContext.Provider value={appLabels}>
                <AppActionsContext.Provider value={appActions}>
                  <SwatchLabelsContext.Provider value={swatchLabels}>
                    {children}
                  </SwatchLabelsContext.Provider>
                </AppActionsContext.Provider>
              </AppLabelsContext.Provider>
            </ResourceLabelsContext.Provider>
          </EmailLabelsContext.Provider>
        </ChecklistLabelsContext.Provider>
      </MapLabelsContext.Provider>
    </ChartLabelsContext.Provider>
  );
}

/** Translated toolbar labels of code blocks. */
export function useMermaidBlockLabels() {
  const { t } = useTranslation('chatKit');
  return React.useMemo(
    () => ({
      label: t('mermaid.label'),
      showCode: t('mermaid.showCode'),
    }),
    [t],
  );
}

export function useCodeBlockLabels() {
  const { t } = useTranslation('chatKit');
  return React.useMemo(
    () => ({
      code: t('codeBlock.code'),
      copy: t('codeBlock.copy'),
      copied: t('codeBlock.copied'),
      wrap: t('codeBlock.wrap'),
    }),
    [t],
  );
}
