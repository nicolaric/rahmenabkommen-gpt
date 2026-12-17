import type { StreamTraceEvent } from '@yeos/data-access/api';
import type { ConversationOutputBlock } from '../streams/stream-state';

export const getStreamingOutput = (traceEvents: StreamTraceEvent[]) =>
  traceEvents
    .flatMap((event) =>
      event.type === 'bash_output'
        ? [event.line ?? event.output ?? event.data ?? '']
        : [],
    )
    .filter((line: string) => line && line.trim().length > 0);

const buildThinkingGroups = (traceEvents: StreamTraceEvent[]) => {
  const groups: Array<{
    id: string;
    blockId: string | null;
    events: StreamTraceEvent[];
    /**
     * The reasoning a model turn starts with, before its text and tool
     * calls; shown before that turn's output rather than after it.
     */
    leading?: boolean;
  }> = [];
  const groupsById = new Map<string, (typeof groups)[number]>();
  // Turns whose reasoning was followed by other work, which goes in the turn's
  // own group after its output.
  const turnsPastReasoning = new Set<string>();
  let currentBlockId: string | null = null;

  traceEvents.forEach((event, index) => {
    const eventBlockId =
      typeof event?.block_id === 'string' ? event.block_id : null;
    const latest = groups[groups.length - 1];
    if (!eventBlockId && latest) {
      // Events without a turn of their own (status, timings) belong with the
      // work just before them; looking them up by the inherited turn would
      // open a second group for a turn that started with reasoning and place
      // it after that turn's text.
      latest.events.push(event);
      return;
    }
    if (eventBlockId) currentBlockId = eventBlockId;
    const blockId = eventBlockId ?? currentBlockId;
    const leading =
      event?.type === 'reasoning' &&
      eventBlockId != null &&
      !turnsPastReasoning.has(eventBlockId);
    if (eventBlockId && !leading) turnsPastReasoning.add(eventBlockId);
    const id = `${blockId ?? 'legacy'}${leading ? ':leading' : ''}`;
    let group = groupsById.get(id);
    if (!group) {
      group = { id: `${id}-${index}`, blockId, events: [], leading };
      groupsById.set(id, group);
      groups.push(group);
    }
    group.events.push(event);
  });

  return groups;
};

// The generation worker stamps text and trace events with turn-<depth>-<step>.
// Some output blocks add a suffix, but still belong to the same model turn.
const parseTurn = (blockId: string | null) => {
  const match = /^turn-(\d+)-(\d+)(?:-|$)/.exec(blockId ?? '');
  return match ? { depth: Number(match[1]), step: Number(match[2]) } : null;
};

export type ThinkingPanelPlacement = {
  key: string;
  events: StreamTraceEvent[];
  /** Output block the panel renders after; null renders it before them all. */
  outputBlockIndex: number | null;
  lastGroupId: string;
};

/**
 * Splits a message's trace into the panels rendered between its output blocks.
 *
 * Answer text is what separates one stretch of work from the next. A run of
 * thinking groups with no text between them is a single stretch, so it renders
 * as one panel with one "worked for" summary covering the whole run, instead of
 * a stack of one-line panels each claiming its own duration. Tool cards between
 * the groups keep their own place; the merged panel lands on the last group's
 * slot, directly before the text that ends the run.
 */
export function buildThinkingPanels(
  traceEvents: StreamTraceEvent[],
  outputBlocks: ConversationOutputBlock[],
) {
  const thinkingGroups = buildThinkingGroups(traceEvents);
  const outputBlockIds: Array<string | null> = outputBlocks.map((block) => {
    if (block.type === 'text') return block.id;
    if (block.type !== 'tool_call') return null;
    return (
      traceEvents.find(
        (event) =>
          (event.type === 'tool_start' || event.type === 'tool_end') &&
          event.tool_call_id &&
          event.tool_call_id === block.id,
      )?.block_id ?? null
    );
  });
  const outputTurns = outputBlockIds.map(parseTurn);
  const latestGroup = thinkingGroups[thinkingGroups.length - 1];
  const placements = thinkingGroups.map((group) => {
    const matchingIndexes: number[] = [];
    if (group.blockId) {
      outputBlockIds.forEach((blockId, blockIndex) => {
        if (blockId === group.blockId) matchingIndexes.push(blockIndex);
      });
    }
    if (matchingIndexes.length > 0) {
      const index = group.leading
        ? matchingIndexes[0] - 1
        : matchingIndexes[matchingIndexes.length - 1];
      return { group, outputBlockIndex: index >= 0 ? index : null };
    }

    const turn = parseTurn(group.blockId);
    if (turn) {
      // A tool-only turn may never get an output block. Anchor it after the
      // previous turn's output, even after newer trace groups have arrived.
      for (let index = outputTurns.length - 1; index >= 0; index--) {
        const output = outputTurns[index];
        if (output?.depth === turn.depth && output.step < turn.step) {
          return { group, outputBlockIndex: index };
        }
      }
      return { group, outputBlockIndex: null };
    }

    const stillThinking = group.leading && group === latestGroup;
    return {
      group,
      outputBlockIndex:
        stillThinking && outputBlocks.length > 0 ? outputBlocks.length - 1 : null,
    };
  });
  const hasInterleavedThinking = placements.some(
    ({ outputBlockIndex }) => outputBlockIndex != null,
  );

  // Only text that actually renders separates two stretches of work. A
  // streamed turn routinely opens an empty text block before the model writes
  // into it; counting that as a separator would stack two panels with nothing
  // visible between them.
  const isVisibleText = (block: ConversationOutputBlock | undefined) =>
    block?.type === 'text' && String(block.text ?? '').trim() !== '';
  const textBlocksThrough = (blockIndex: number) => {
    let count = 0;
    for (let index = 0; index <= blockIndex; index += 1) {
      if (isVisibleText(outputBlocks[index])) count += 1;
    }
    return count;
  };

  const panels: Array<ThinkingPanelPlacement & { segment: number }> = [];
  placements.forEach(({ group, outputBlockIndex }) => {
    const segment =
      outputBlockIndex == null ? 0 : textBlocksThrough(outputBlockIndex);
    const open = panels[panels.length - 1];
    if (open && open.segment === segment) {
      open.events = [...open.events, ...group.events];
      open.outputBlockIndex = outputBlockIndex;
      open.lastGroupId = group.id;
      return;
    }
    panels.push({
      segment,
      key: group.id,
      events: group.events,
      outputBlockIndex,
      lastGroupId: group.id,
    });
  });

  return {
    panels,
    hasInterleavedThinking,
    lastThinkingGroupId: placements[placements.length - 1]?.group.id,
  };
}

/**
 * Seconds a panel itself covers. Every trace event carries the elapsed time
 * since the request started, so a panel spans from the event just before it
 * to its own last timed event, not the whole message's total.
 */
export function getPanelElapsed(
  events: StreamTraceEvent[],
  traceEvents: StreamTraceEvent[],
) {
  const elapsedAt = (event: StreamTraceEvent | undefined) => {
    const value = event?.timings?.response_time;
    return typeof value === 'number' ? value : null;
  };
  let end: number | null = null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    end = elapsedAt(events[index]);
    if (end != null) break;
  }
  if (end == null) return null;

  let start = 0;
  for (let index = traceEvents.indexOf(events[0]) - 1; index >= 0; index -= 1) {
    const value = elapsedAt(traceEvents[index]);
    if (value != null) {
      start = value;
      break;
    }
  }
  return Math.max(0, end - start);
}
