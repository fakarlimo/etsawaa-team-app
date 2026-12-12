// Generated from the configured project. Run npm run db:types after migrations.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }
export interface DatabaseRows {
  chats: { id: string; kind: "direct" | "group" | "team" | "announcement"; title: string | null; photo_path: string | null; description: string | null; team_id: string | null; created_by: string | null; created_at: string; send_policy: "admins" | "all"; edit_policy: "admins" | "all"; add_policy: "admins" | "all"; disappearing_seconds: number | null; direct_first: string | null; direct_second: string | null; pinned_message_id: string | null }
  chat_members: { change_id: string; chat_id: string; user_id: string; role: "member" | "admin"; joined_at: string; left_at: string | null; muted_until: string | null; archived: boolean; pinned: boolean; hidden: boolean; last_read_message_id: string | null; last_read_at: string | null; last_delivered_at: string | null }
  chat_keys: { user_id: string; public_key: Json; encrypted_private_key: string; salt: string; iterations: number; created_at: string; rotated_at: string }
  chat_messages: { id: string; chat_id: string; sender_id: string; kind: "text" | "image" | "video" | "voice" | "file" | "story_reply" | "system"; ciphertext: string | null; iv: string | null; ephemeral_public_key: Json | null; reply_to: string | null; forwarded: boolean; created_at: string; edited_at: string | null; deleted_at: string | null; expires_at: string | null; size: number; system_event: "joined" | "left" | null }
  chat_message_keys: { change_id: string; recipient_public_key: Json; message_id: string; user_id: string; wrapped_key: string }
  chat_reactions: { change_id: string; message_id: string; user_id: string; reaction: "like" | "heart" | "laugh" | "wow" | "sad" | "thanks"; created_at: string }
  chat_hidden_messages: { message_id: string; user_id: string }
  chat_privacy: { user_id: string; last_seen: "all" | "team" | "nobody"; read_receipts: boolean; profile_photo: "all" | "team"; who_can_message: "all" | "team"; who_can_add_to_groups: "all" | "team"; story_audience: "all" | "team" | "except" | "only"; story_except: string[]; story_only: string[]; default_disappearing_seconds: number | null; last_seen_at: string | null }
  chat_blocks: { blocker_id: string; blocked_id: string; created_at: string }
  chat_story_mutes: { user_id: string; muted_user_id: string }
  stories: { id: string; author_id: string; kind: "text" | "image" | "video"; text: string | null; background: string | null; media_path: string | null; media_mime: string | null; merchant_id: string | null; audience: "all" | "team" | "except" | "only" | null; audience_people: string[] | null; created_at: string; expires_at: string }
  story_views: { change_id: string; story_id: string; viewer_id: string; viewed_at: string }
  chat_receipt_updates: { change_id: string; chat_id: string; updated_at: string }
  chat_live_activity: { change_id: string; chat_id: string; user_id: string; mode: "idle" | "typing" | "recording"; expires_at: string }
  employee_notes: { id: string; employee_id: string; author_id: string; body: string | null; created_at: string }
  employee_note_files: { id: string; note_id: string; kind: "photo" | "voice"; storage_path: string; mime_type: string; size_bytes: number; duration_seconds: number | null; width: number | null; height: number | null }
  advances: { id: string; employee_id: string; amount: number; repay_cycle_id: string; given_on: string; reason: string; status: "active" | "cancelled"; cancel_reason: string | null; payout_snapshot: Json | null; receipt_path: string | null; created_by: string; created_at: string; cancelled_by: string | null; cancelled_at: string | null }
  payout_methods: { id: string; profile_id: string; slot: "primary" | "backup"; kind: "wallet" | "instapay"; provider: string | null; account: string; holder_name: string; created_at: string; updated_at: string }
  business_list_meta: { business_id: string; original_owner_id: string; voice_notes: number; photos: number }
  notification_preferences: { user_id: string; event: string; channel: string; enabled: boolean; updated_by: string; updated_at: string }
  business_photo_posts: { id: string; business_id: string; author_id: string; note: string | null; created_at: string }
  business_voice_notes: { id: string; business_id: string; author_id: string; storage_path: string; mime_type: string; size_bytes: number; duration_seconds: number; comment: string | null; created_at: string }
  business_photos: { id: string; post_id: string; storage_path: string; caption: string | null; position: number; width: number; height: number; size_bytes: number; created_at: string }
  daily_ratings: {
      id: string
      employee_id: string
      day: string
      score: number
      note: string | null
      rated_by: string
      updated_at: string
  }
  rating_reviews: {
      id: string
      employee_id: string
      cycle_id: string
      pct: number
      counted_days: number
      outcome: string
      amount: number | null
      adjustment_id: string | null
      approved_by: string
      approved_at: string
  }
  appointment_outcomes: {
      appointment_id: string
      outcome: string
      notes: string
      actor_id: string
      created_at: string
  }
  appointments: {
      id: string
      business_id: string
      employee_id: string
      kind: string
      starts_at: string
      duration_minutes: number
      notes: string
      meeting_url: string | null
      status: string
      version: number
      created_at: string
      meeting_id: string | null
  }
  meetings: {
      id: string
      title: string
      kind: "staff" | "merchant"
      business_id: string | null
      created_by: string
      starts_at: string
      duration_minutes: number
      status: "scheduled" | "live" | "ended" | "cancelled"
      recording_status: "pending" | "recording" | "processing" | "composing" | "ready" | "failed"
      ended_at: string | null
      compose_claimed_at: string | null
      version: number
      created_at: string
  }
  meeting_invitees: {
      meeting_id: string
      profile_id: string
      role: "host" | "member"
      created_at: string
  }
  meeting_parts: {
      meeting_id: string
      part_no: number
      room_name: string
      started_at: string | null
      ended_at: string | null
      end_reason: "ended" | "dropped" | null
      room_closed_at: string | null
      created_at: string
  }
  meeting_sessions: {
      id: string
      meeting_id: string
      part_no: number
      profile_id: string | null
      guest_label: string | null
      participant_identity: string
      joined_at: string
      left_at: string | null
      admitted_at: string | null
  }
  meeting_recordings: {
      id: string
      meeting_id: string
      part_no: number
      kind: "track" | "final"
      storage_path: string
      duration_seconds: number | null
      size_bytes: number | null
      status: "recording" | "saved" | "processing" | "ready" | "failed"
      egress_id: string | null
      started_at: string | null
      created_at: string
  }
  meeting_notes: {
      meeting_id: string
      body: string
      updated_by: string | null
      updated_at: string
  }
  meeting_media: {
      id: string
      meeting_id: string
      uploaded_by: string
      kind: "photo" | "video"
      storage_path: string
      poster_path: string | null
      width: number | null
      height: number | null
      duration_seconds: number | null
      created_at: string
  }
  meeting_comments: {
      id: string
      meeting_id: string
      author_id: string
      parent_id: string | null
      body: string
      created_at: string
  }
  meeting_chat: {
      id: string
      meeting_id: string
      part_no: number
      profile_id: string | null
      guest_label: string | null
      body: string
      created_at: string
  }
  approval_requests: {
      id: string
      kind: string
      employee_id: string
      submitted_by: string
      payload: Json
      status: string
      reviewed_by: string | null
      note: string | null
      created_at: string
      reviewed_at: string | null
  }
  attendance_records: {
      id: string
      employee_id: string
      day: string
      status: string
      note: string
      approved_by: string
      updated_at: string
  }
  audit_logs: {
      id: string
      actor_id: string | null
      action: string
      entity_id: string | null
      before_data: Json | null
      after_data: Json | null
      reason: string | null
      created_at: string
  }
  business_comments: {
      id: string
      business_id: string
      author_id: string
      body: string
      created_at: string
  }
  business_history: {
      id: string
      business_id: string
      actor_id: string | null
      action: string
      before_data: Json | null
      after_data: Json | null
      created_at: string
  }
  business_links: {
      id: string
      business_id: string
      kind: string
      url: string
      normalized_url: string
  }
  business_records: {
      id: string
      kind: string
      owner_id: string
      name: string
      normalized_name: string
      business_type: string
      source: string
      category: string
      governorate: string
      address: string
      status: string
      contact_name: string
      store_url: string | null
      site_vendor_id: string | null
      site_store_slug: string | null
      rejection_reason: string | null
      first_onboarded_on: string | null
      added_on: string
      visible_to: string | null
      hidden: boolean
      added_by: string | null
      added_by_name: string | null
      archived: boolean
      version: number
      created_at: string
      updated_at: string
  }
  employee_filter_visibility: { id: string; employee_id: string; kind: string; filter_key: string; visible: boolean }
  admin_filter_members: { id: string; filter_id: string; business_id: string; hand_picked: boolean }
  workspace_actions: { id: string; actor_id: string; action: string; business_id: string | null; employee_id: string | null; filter_id: string | null; subject: string | null; created_at: string }
  business_threads: { id: string; business_id: string; employee_id: string; created_by: string; anchor_type: string; anchor_id: string | null; created_at: string }
  business_thread_messages: { id: string; thread_id: string; author_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null }
  status_filter_visibility: {
    id: string
    usable: boolean
    employee_ids: string[]
    position: number | null
      kind: string
      status: string
      visible: boolean
      display_name: string | null
  }
  work_list_items: {
      id: string
      employee_id: string
      business_id: string
      starts_on: string
      ends_on: string
      added_by: string
      source_filter_id: string | null
      prev_visible_to: string | null
      prev_hidden: boolean
      ended_at: string | null
      created_at: string
  }
  job_titles: { id: string; name: string; position: number; created_at: string }
  team_event_mentions: { event_id: string; profile_id: string; created_by: string; created_at: string }
  admin_filters: {
    usable: boolean
      id: string
      kind: string
      name: string
      conditions: Json
      audience: string
      employee_ids: string[]
      position: number
      active: boolean
      created_by: string | null
      created_at: string
  }
  daily_list_items: {
      id: string
      day: string
      employee_id: string
      business_id: string
      added_by: string | null
      source_filter_id: string | null
      position: number
      created_at: string
  }
  business_status_changes: {
      id: string
      business_id: string
      actor_id: string | null
      from_status: string
      to_status: string
      comment_id: string | null
      created_at: string
  }
  compensation_rules: {
      pay_mode: string
      commission: number
      id: string
      employee_id: string | null
      effective_on: string
      base_salary: number
      target: number
      reward: number
      created_at: string
      created_by: string | null
  }
  contact_numbers: {
      id: string
      business_id: string
      number: string
      normalized_number: string
      label: string
  }
  duplicate_reviews: {
      id: string
      requester_id: string
      kind: string
      candidate: Json
      reason: string
      status: string
      reviewer_id: string | null
      note: string | null
      created_at: string
  }
  employee_adjustments: {
      id: string
      employee_id: string
      cycle_id: string
      kind: string
      amount: number
      reason: string
      effective_on: string
      approval_id: string
      created_at: string
  }
  employee_cycle_terms: {
      pay_mode: string
      commission: number
      id: string
      employee_id: string
      cycle_id: string
      base_salary: number
      target: number
      reward: number
  }
  employee_training_periods: {
    id: string;
    employee_id: string;
    starts_on: string;
    planned_days: number;
    paid: boolean;
    ended_early_on: string | null;
    ended_by: string | null;
    back_pay: boolean | null;
    cancelled_at: string | null;
    cancelled_by: string | null;
    note: string;
    created_at: string;
    created_by: string;
    ends_on: string;
  };
  employees: {
      id: string
      alerts_from: string | null
      joined_on: string
      ended_on: string | null
      title: string
  }
  expenses: {
      id: string
      name: string
      category: string
      amount: number
      currency: string
      due_on: string
      note: string
      receipt_path: string | null
      created_at: string
  }
  financial_obligations: {
      id: string
      source_kind: string
      source_id: string
      employee_id: string | null
      label: string
      amount: number
      currency: string
      due_on: string
      voided: boolean
      direction: string
  }
  identity_documents: {
      id: string
      employee_id: string
      side: string
      object_path: string
      version: number
      unlocked: boolean
      created_at: string
  }
  job_queue: {
      id: string
      kind: string
      recipient_id: string
      reference_id: string | null
      reference_version: number | null
      payload: Json
      due_at: string
      status: string
      attempts: number
      claimed_at: string | null
      last_error: string | null
      event_key: string
      created_at: string
  }
  lookup_values: {
      id: string
      kind: string
      name: string
      name_ar: string
      active: boolean
  }
  manager_permissions: {
      employee_id: string
      attendance: boolean
      bonus: boolean
      penalty: boolean
      payroll_read: boolean
  }
  merchant_platforms: {
      id: string
      business_id: string
      platform: string
      commission: number | null
  }
  notification_deliveries: {
      id: string
      job_id: string | null
      provider_id: string | null
      success: boolean
      detail: string | null
      created_at: string
      channel: string | null
      status: string | null
      updated_at: string | null
  }
  notifications: {
      id: string
      recipient_id: string
      kind: string
      title: string
      body: string
      href: string
      read_at: string | null
      event_key: string | null
      created_at: string
  }
  packaging_prices: {
      id: string
      product_id: string
      price: number
      min_quantity: number
      effective_on: string
      created_at: string
  }
  packaging_products: {
      id: string
      business_id: string
      name: string
      product_type: string
      material: string
      dimensions: string
      unit: string
      units_per_pack: number
      custom_printing: boolean
      notes: string
  }
  packaging_suppliers: {
      business_id: string
      custom_printing: boolean
      printing_details: string
      samples_available: boolean
      min_order: number
      shipping_cost: number
      shipping_terms: string
  }
  payments: {
      receipt_path: string | null
      payout_snapshot: Json | null
      id: string
      obligation_id: string
      amount: number
      currency: string
      paid_on: string
      method: string
      exchange_rate: number | null
      reference: string
      idempotency_key: string
      created_by: string
      created_at: string
  }
  profiles: {
      job_title: string | null
      job_title_id: string | null
      id: string
      full_name: string
      role: string
      active: boolean
      email: string
      avatar_path: string | null
      birth_date: string | null
      language: string
      theme: string
      created_at: string
      phone: string | null
  }
  settlements: {
      id: string
      statement_id: string
      amount: number
      reason: string
      due_on: string
      created_by: string
      created_at: string
  }
  shipping_companies: {
      business_id: string
      pickup_type: string
      pickup_cost: number
      pickup_min_orders: number
      return_fee: number
  }
  shipping_coverage: {
      id: string
      business_id: string
      governorate: string
      kind: string
  }
  shipping_offers: {
      id: string
      business_id: string
      price: number
      min_orders: number
      governorates: string[]
      notes: string
      effective_on: string
      expires_on: string | null
      created_at: string
  }
  statement_items: {
      id: string
      statement_id: string
      label: string
      amount: number
      reference_id: string | null
  }
  statements: {
      id: string
      employee_id: string
      cycle_id: string
      kind: string
      status: string
      amount: number
      snapshot: Json
      revision: number
      approved_by: string | null
      approved_at: string | null
  }
  subscription_occurrences: {
      id: string
      subscription_id: string
      due_on: string
      amount: number
      currency: string
  }
  subscriptions: {
      id: string
      name: string
      provider: string
      category: string
      amount: number
      currency: string
      starts_on: string
      renews_on: string
      interval_months: number
      reminder_days: number
      auto_renew: boolean
      active: boolean
      note: string
  }
  system_settings: {
      key: string
      value: Json
      updated_at: string
  }
  target_credits: {
      business_id: string
      employee_id: string
      cycle_id: string
      statement_id: string | null
      excluded: boolean
      exclusion_reason: string | null
      settled: boolean
      reviewed_at: string | null
      reviewed_by: string | null
  }
  team_memberships: {
      id: string
      team_id: string
      employee_id: string
      started_on: string
      ended_on: string | null
  }
  teams: {
      id: string
      icon: string
      name: string
      leader_id: string
      archived: boolean
      name_en: string | null
  }
  transfer_items: {
      id: string
      transfer_id: string
      business_id: string
      from_id: string
      to_id: string
      appointment_action: string
  }
  transfer_requests: {
      id: string
      sender_id: string
      recipient_id: string
      status: string
      note: string
      recipient_note: string | null
      created_at: string
      resolved_at: string | null
  }
  wa_senders: {
      id: string
      session_id: string
      label: string
      is_default: boolean
      is_active: boolean
      status: string | null
      checked_at: string | null
      created_by: string | null
      created_at: string
  }
  work_cycles: {
      id: string
      starts_on: string
      ends_on: string
      salary_due_on: string
      incentive_due_on: string
  }
}
