# Search and Chat

The chat page of the PRISM wireframe v0.5: `/assistant` for a new chat, `/assistant/conversations/{id}` for one conversation. It is separate from Pixie, the workspace chat in the panel beside a project. It lists the chats Pixie saved, and old links to `/workspace?view=chats` open here.

Search is part of the same page: `/assistant/search` shows the results beside the chats. The field in the sidebar filters chats as you type, and Enter searches PRISM. The sidebar can be dragged wider or closed. **Save** under an answer keeps it as a note, an artifact, or evidence in a plan.

| Part | Where |
| --- | --- |
| The page and its state | [`chat/chat-screen.tsx`](chat/chat-screen.tsx), [`chat/use-chat.ts`](chat/use-chat.ts) |
| The contract's types (API spec v0.5) | [`chat/chat-types.ts`](chat/chat-types.ts) |
| Calls to the API | [`chat/chat-service.ts`](chat/chat-service.ts), through [`app/api/assistant/`](../api/assistant/) which adds the token |
| Search | [`search/`](search/) |
| Ask PRISM, until the backend has chat | [`chat/prism-service.ts`](chat/prism-service.ts) |

The layout, sidebar, backdrop, robot and message box come from the Report-FE chat page. Its report builder and World Bank data code were left out.

## Until the backend has chat

The page asks for the conversations first. If the backend has no chat yet (501, or a 404 without an error code, or no API token), it uses Ask PRISM: page commands, and answers from the reports when the backend can give them. If it cannot, the page says so. Nothing is made up. As soon as the backend serves `/v1/assistant/conversations`, the page uses it with no change here. Any other failure shows as an error.

Before live chats are used by more than one person, the backend needs to know who is asking. The server sends one shared token, so everyone would see the same conversations.

## Not included yet

- Maps: the contract sends place names and codes without shapes, so places show as a table.
- Line, area, pie, scatter, stacked and grouped charts show as tables. Bars and ranges are drawn.
- Rename, archive and delete, which Report-FE has: the API spec has no endpoints for them.
