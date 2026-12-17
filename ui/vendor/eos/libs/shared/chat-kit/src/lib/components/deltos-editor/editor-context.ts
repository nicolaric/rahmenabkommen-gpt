import { createContext, useContext } from 'react';
import type { ImageResolver } from '../generative-ui/image-block';
import type { MarkdownComponents } from '../message-content';

/** What the block views need from the page: the chat's renderers. */
export type DeltosEditorContextValue = {
  components: MarkdownComponents;
  citations: unknown[];
  citationContextVersion: unknown;
  resolveImage: ImageResolver;
  organizationId?: string;
  workspaceId?: string;
  /** Puts a block into the composer to change it in the chat. */
  onAsk?: (passage: string) => void;
};

export const DeltosEditorContext =
  createContext<DeltosEditorContextValue | null>(null);

export function useDeltosEditorContext(): DeltosEditorContextValue {
  const value = useContext(DeltosEditorContext);
  if (!value) throw new Error('Block views render inside the deltos editor.');
  return value;
}
