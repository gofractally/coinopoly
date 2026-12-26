import {chatGuard} from './chat-guard.js'
import {homeModels, reviewWithHome} from './home-ai.js'

// Only the provider and model travel between devices. Resolve both against
// fresh Home permissions, ignoring any copied session or connection fields.
export function resolveReview(saved,shared) {
  if(!saved)return null
  const {provider,model}=saved
  const matches=shared.filter(m=>m.provider===provider && m.model===model)
  return matches.length===1 ? matches[0] : {provider,model,label:provider+' · '+model,unavailable:true}
}

export async function restoreReview(saved) {
  if(!saved)return null
  let shared=[]
  try {shared=await homeModels(false)} catch { /* Remain paused until explicitly resolved. */ }
  return resolveReview(saved,shared)
}

function missingModel() {
  throw Error('Share the saved model in Home or choose another review mode.')
}

export function applyReview(model,policy) {
  chatGuard.configure(model,model?.unavailable?missingModel:reviewWithHome,policy)
}
