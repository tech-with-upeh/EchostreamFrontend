export interface AuthResponse {
  status: string;
  message: string;
}

//LIVE
export interface LiveStatus {
  status: "waiting" | "stopped" | "started" | "failed" | "running" | string;
  username: string | "";
  error: string | null;
}

export type LiveSessionPhase =
  | "idle"
  | "starting"
  | "waiting"
  | "connecting"
  | "live"
  | "stopping"
  | "error";

export type LiveFeedKind =
  | "comment"
  | "gift"
  | "like"
  | "follow"
  | "join"
  | "test";

export interface LiveFeedEvent {
  /** Stable key for list rendering. */
  key: string;
  /** Backend event id, when present. */
  id: string | null;
  kind: LiveFeedKind;
  username: string | null;
  text: string;
  gift: string | null;
  count: number;
  alertType: string;
  phase: "start" | "play" | "end" | "error";
  createdAt: number;
}

// PREFERENCES

export type TtsProvider = "edge" | "fish" | string;

export type AlertType = "tts" | "sound" | "custom_audio" | string;

export type AllowedUserType = "all" | "follower" | "moderator";

export interface EventAlertConfig {
  enabled: boolean;
  alert_type: AlertType;
  tts_template: string;
  tts_provider: TtsProvider;
  voice: string | null;
  fish_voice_id: string | null;
  fish_model: string | null;
  system_sound_id: string | null;
  custom_audio_id: string | null;
  custom_audio_url: string | null;
  volume: number | null;
  speed: number | null;
  pitch: string | null;

  id: string;
  event_type: "follow" | "like" | "gift" | "join";
  gift_id: string | null;
}

export interface PreferenceEvents {
  gift?: EventAlertConfig;
  like?: EventAlertConfig;
  follow?: EventAlertConfig;
  join?: EventAlertConfig;
  [eventKey: string]: EventAlertConfig | undefined;
}

export interface Preferences {
  tiktok_username?: string | null;
  tts_provider?: TtsProvider;
  voice?: string | null;
  fish_voice_id?: string | null;
  fish_model?: string;
  pitch?: string;
  volume?: number;
  speed?: number;
  emoji_to_words?: boolean;
  filter_profanity?: boolean;
  require_command_prefix?: boolean;
  command_prefix?: string;
  max_message_length?: number;
  comment_speech_enabled?: boolean;
  comment_speech_template?: string;
  events?: PreferenceEvents;
  allowed_user_types?: AllowedUserType[];
  minimum_account_age_days?: number;
  blocked_words?: string[];
  spam_protection_enabled?: boolean;
  block_repeated_words?: boolean;
  auto_mute_repeat_offenders?: boolean;
  spam_cooldown_seconds?: number;
  spam_max_requests_per_minute?: number;
}

//TIKTOK

export interface TikTokProfile {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  verified: boolean;
}

export interface TikTokLookupResponse {
  profile: TikTokProfile;
}

export interface TikTokConnectResponse {
  tiktok_username: string;
  tt_image: string | null;
  profile: TikTokProfile;
}

//DASHBOARD

export interface UserProfile {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  is_verified: boolean;
  plan: "starter" | "essential" | "pro";
  subscription_status: string;
  trial_ends_at: string | null;
  tt_image: string | null;
  subscription_ends_at: string | null;
  tiktok_username_changed_at: string | null;
  can_change_tiktok_username: boolean;
  tiktok_username_change_available_at: string | null;
  /** Null until the first-run wizard is finished. */
  onboarded_at: string | null;
  /** Set when the wizard was skipped; the dashboard offers to finish it. */
  onboarding_skipped_at: string | null;
  /** First successful stream; hides the "Finish setting up" card. */
  last_stream_at: string | null;
}

//BILLING

export interface PaymentMethodDetails {
  method: string | null;
  brand: string | null;
  last4: string | null;
  bank: string | null;
  card_type: string | null;
}

export interface SubscriptionManagement {
  type: string;
  plan: string;
  interval: string;
  payment_method: string;
  payment_channel: string | null;
  payment_method_details: PaymentMethodDetails;
  subscription_ends_at: string | null;
  can_cancel: boolean;
  can_renew: boolean;
  management_link: string | null;
  subscription_status?: string;
  link?: string | null;
  subscription_code?: string;
}

export interface PaymentHistoryItem {
  id: number;
  payment_id: string;
  receipt_number: string;
  provider: string;
  provider_reference: string;
  billing_type: string;
  method: string | null;
  method_brand: string | null;
  method_last4: string | null;
  reference: string;
  plan: string;
  interval: string | null;
  amount_minor: number | null;
  currency: string;
  usd_anchor_minor: number | null;
  refunded_amount_minor: number | null;
  refunded_at: string | null;
  revoked_at: string | null;
  status: string;
  event: string;
  paid_at: string | null;
  created_at: string;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  data: { screen?: string; reference?: string | null } | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationList {
  items: AppNotification[];
  total: number;
  unread: number;
  page: number;
  per_page: number;
}

export interface PaymentHistoryResponse {
  items: PaymentHistoryItem[];
  total: number;
  page: number;
  per_page: number;
}

export interface PaymentReceiptResponse {
  customer: { name: string; email: string };
  payment: {
    payment_id: string;
    receipt_number: string;
    provider: string;
    provider_reference: string;
    plan: string;
    interval: string | null;
    billing_type: string;
    method: string | null;
    amount_minor: number | null;
    currency: string;
    usd_anchor_minor: number | null;
    refunded_amount_minor: number | null;
    refunded_at: string | null;
    status: string;
    paid_at: string | null;
  };
  subscription: { starts_at: string | null; ends_at: string | null };
  issued_at: string;
}

//VOICES
export interface EdgeVoice {
  id: string;
  name: string;
  short_name: string;
  gender: "Male" | "Female";
  locale: string;
}

export interface FishVoice {
  id: string;
  name: string;
  provider: string;
  voice_type: string;
  description: string;
  languages: string[];
  gender: string;
  age: string;
  coverimage: string;
  locale: string;
  visibility: string;
}
export interface VoicesResponse {
  edge: EdgeVoice[];
  fish: FishVoice[];
}

export interface TTSRequest {
  text: string;
  provider?: "edge" | "fish";
  voice?: string;
  speed?: number;
  fish_model?: "s2-pro" | "s2.1-pro-free";
}

// TTS--- GIFT
export interface Gift {
  id: string;
  name: string;
  diamond_count: number;
  type: number;
  image_url: string;
}

export type GiftsResponse = Gift[];

export type GiftsPreference = EventAlertConfig[];

// Admin Sound Alert

export interface SystemSound {
  id: number;
  name: string;
  public_url: string;
  created_at: string;
  updated_at: string;
}

export type SystemSoundsResponse = SystemSound[];

//USER Sound Alert
export type UserSoundResponse = SystemSound[];

export type UserSoundUploadResponse = {
  id: number;
  name: string;
  public_url: string;
  size: number;
};

//Clone Voice
export interface ClonedVoice {
  id: string;
  name: string;
  provider: string;
  voice_type: string;
  description: string;
  language: [];
  gender: string;
  age: string;
  coverimage: string;
  locale: string;
  visibility: string;
}
export type UserClonedResponse = ClonedVoice[];

export interface CloneResponse {
  voice_id: string;
  provider: string;
  message: string;
}

//Notifications
export type RegisterDeviceResponse = {
  id: number;
  platform: string;
  is_active: boolean;
};

export type NotificationPreferenceResponse = {
  push_enabled: boolean;
  subscription_enabled: boolean;
  streaming_reminders_enabled: boolean;
  account_security_enabled: boolean;
  product_updates_enabled: boolean;
};

//HELP CENTER

export interface HelpCategory {
  id: number;
  slug: string;
  title: string;
  description: string;
  icon: string;
  sort_order: number;
  article_count: number;
}

export interface HelpArticleSummary {
  id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  icon: string | null;
  category_slug: string;
  category_title: string;
  is_featured: boolean;
}

export interface HelpSearchResponse {
  results: HelpArticleSummary[];
  query: string;
  total: number;
}

export interface HelpArticleResponse {
  id: number;
  category_id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  icon: string | null;
  tags: string[];
  search_keywords: string | null;
  sort_order: number;
  is_featured: boolean;
  is_published: boolean;
  category_slug: string;
  category_title: string;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
}

// HELP CHAT / SUPPORT

export interface HelpConversation {
  id: string;
  title: string | null;
  status: "active" | "closed";
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HelpMessage {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  model: string | null;
  provider: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number | null;
  created_at: string;
}

export interface HelpConversationDetail extends HelpConversation {
  messages: HelpMessage[];
}

export interface HelpSource {
  id: number;
  slug: string;
  title: string;
  category_slug: string;
  category_title: string;
}

export interface HelpChatResponse {
  user_message: HelpMessage;
  assistant_message: HelpMessage;
  sources: HelpSource[];
  needs_human_support: boolean;
}
