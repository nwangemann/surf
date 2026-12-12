/** The creator's worker: `handle` behind a message port, off the page's thread. */
import { handle } from './creator.ts';
import type { CreatorRequest, CreatorResponse } from './protocol.ts';

/** The worker's own side of its port, which the page's types do not describe. */
const port = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<CreatorRequest>) => void): void;
  postMessage(response: CreatorResponse): void;
};

port.addEventListener('message', (event) =>
  handle(event.data, (response) => port.postMessage(response)),
);
