import * as React from 'react';

export type AppLabels = {
  label: string;
  reset: string;
  loading: string;
  partialError: string;
};

const DEFAULT_APP_LABELS: AppLabels = {
  label: 'Interactive calculator',
  reset: 'Reset',
  loading: 'Building calculator…',
  partialError: 'Some values could not be calculated.',
};

/** Translated labels for interactive `<app>` blocks, provided by the conversation. */
export const AppLabelsContext =
  React.createContext<AppLabels>(DEFAULT_APP_LABELS);

export type AppActions = {
  /** Sends a prompt as the reader's next message; absent where nobody can send. */
  ask?: (prompt: string) => void;
};

/** What an app's buttons may do in this conversation. */
export const AppActionsContext = React.createContext<AppActions>({});
