// Only the installed Home entry imports this module. The preview transport
// has no @ai service and a host-provided chat adapter takes precedence.
import { clientPlugin } from '@psibase/common-lib'
import { attachLocalChat } from './local-chat.js'

type Methods = {
  ai_status: { args: Record<string, never>; result: string }
  ai_submit: { args: { connection: string; model: string; prompt: string }; result: string }
  ai_poll: { args: { id: string }; result: string }
  ai_cancel: { args: { id: string }; result: void }
}

attachLocalChat(globalThis, () => clientPlugin<Methods, Record<string, never>>())
