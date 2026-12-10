// The social domain's entry point: the indexer an app holds, the answers it gives and the types an app reads of them.

export {
  CAPABILITIES,
  CAPABILITY_IDS,
  type CapabilityClass,
  type CapabilityContext,
  capabilityFor,
  type CapabilityId,
  isCapabilityId,
} from './capabilities.ts';
export type { NexusRequest, NexusResponse } from './nexusRouter.ts';
export { postKnownAbsent } from './queries/presence.ts';
export { InvalidQueryError, UnavailableQueryError } from './queries/queries.errors.ts';
export type { MoreHint } from './queries/queries.types.ts';
export { createSocialDomain, SOCIAL_ACTIVITY } from './social.domain.ts';
export type {
  FeedName,
  FeedStats,
  HomeserverHealth,
  HomeserverStats,
  HopStats,
  NextHopStats,
  PersonState,
  PersonStats,
  RecordCounts,
  SocialStats,
  SocialStatsSummary,
  VisitKindStats,
} from './social.stats.ts';
export type { AuthorRecords, Membership, SocialData, UserData } from './social.types.ts';
export { buildSocialView, type History, type SocialPost, type SocialView } from './social.view.ts';
export {
  type BackfillOutcome,
  createSocialIndexer,
  type SocialChange,
  type SocialDiagnostics,
  type SocialIndexer,
  type SocialIndexerParams,
} from './socialIndexer.ts';
export { type Interaction, type Ties, tiesWith, type TieTag } from './ties.ts';
