# Chat

The chat page of the PRISM wireframe v0.5: `/assistant` for a new chat, `/assistant/conversations/{id}` for one conversation. It is separate from Pixie, the workspace chat in the panel beside a project. It lists the chats Pixie saved, and old links to `/workspace?view=chats` open here.

Search (`/assistant/search`) is hidden for now: its address opens the chat, and its code stays in [`search/`](search/). `next.config.ts` says how to show it again. The sidebar can be dragged wider or closed. **Save** under an answer keeps it as a note, an artifact, or evidence in a plan.

| Part | Where |
| --- | --- |
| The page and its state | [`chat/chat-screen.tsx`](chat/chat-screen.tsx), [`chat/use-chat.ts`](chat/use-chat.ts) |
| The contract's types (API spec v0.5) | [`chat/chat-types.ts`](chat/chat-types.ts) |
| Calls to the API | [`chat/chat-service.ts`](chat/chat-service.ts), through [`app/api/assistant/`](../api/assistant/) which adds the token |
| Search (hidden) and the guided approach | [`search/`](search/) |
| Ask PRISM, until the backend has chat | [`chat/prism-service.ts`](chat/prism-service.ts) |

The layout, sidebar, backdrop, robot and message box come from the Report-FE chat page. Its report builder and World Bank data code were left out.

## An answer

The reply is a stream of events: `status`, then `text` with each piece of the answer, then `message` with the finished answer, or `error`. `text` is not in the API spec v0.5. A new `status` starts the text over, and a backend that sends no `text` still works. The backend sends text only once it cites a record. [`chat/typist.ts`](chat/typist.ts) shows it at a steady pace, because a fast model sends it in bursts.

Key figures (`metric` blocks) go under the opening sentences; charts and tables go under the text. The backend makes them from its records, never from the model's words.

## Until the backend has chat

The page asks for the conversations first. If the backend has no chat yet (501, or a 404 without an error code, or no API token), it uses Ask PRISM: requests to open a page ("Open the documents for P156634"; asking about a project never leaves the chat), and answers from the reports when the backend can give them. If it cannot, the page says so. Nothing is made up. As soon as the backend serves `/v1/assistant/conversations`, the page uses it with no change here. Any other failure shows as an error.

Before live chats are used by more than one person, the backend needs to know who is asking. The server sends one shared token, so everyone would see the same conversations.

## Not included yet

- Maps: the contract sends place names and codes without shapes, so places show as a table.
- Line, area, pie, scatter, stacked and grouped charts show as tables. Bars and ranges are drawn.
- Rename, archive and delete, which Report-FE has: the API spec has no endpoints for them.
