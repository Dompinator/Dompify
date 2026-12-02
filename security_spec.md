# RDS Firestore Security Specification

## 1. Data Invariants
1. A standard user (`planTier == 'standard'`) can own at most 1 RadioChannel (`channelCount <= 1`), enforced atomically via `getAfter` on `/users/{uid}`.
2. A PRO user (`planTier == 'pro'`) can own at most 3 RadioChannels (`channelCount <= 3`), enforced atomically via `getAfter`.
3. Non-admin users cannot self-assign `planTier == 'pro'` on user registration or update.
4. Uploaded `AudioTrack` documents MUST strictly have `.mp3` or `.m4a` filenames and matching allowed MIME types (`audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/aac`). `.wav` files are unconditionally rejected by both client validation and Firestore security rules.
5. Tracks with `visibility == 'channel_only'` cannot be attached to a different owner's channel (`playlistItems`), while `visibility == 'public'` tracks can be attached by any channel owner to their own channel.
6. `ownerId` and `createdAt` are immutable across all updates; `createdAt == request.time` on create and `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-PRO Escalation**: `{ uid: "u1", displayName: "Hack", planTier: "pro", channelCount: 0 }` on create by non-admin -> DENIED.
2. **Channel Quota Bypass**: Creating a 2nd channel when `users/u1.planTier == 'standard'` without incrementing or exceeding `channelCount > 1` -> DENIED.
3. **WAV File Smuggling**: Creating a track with `fileName: "studio.wav"`, `mimeType: "audio/wav"` -> DENIED.
4. **Shadow Field Injection**: Updating `/channels/c1` with `{ name: "New", isOfficial: true }` -> DENIED by `hasOnly` and strict key check.
5. **Owner Spoofing**: Creating `/channels/c2` with `ownerId: "victim_uid"` -> DENIED.
6. **Private Track Theft**: Attaching another user's `visibility == 'channel_only'` track to my channel's `playlistItems` -> DENIED.
7. **ID Poisoning**: Creating `/channels/bad$id!!` or 500-char ID -> DENIED by `isValidId()`.
8. **Blanket List Scraping**: Listing `/users` as a non-admin -> DENIED.
9. **Private Channel Read**: Reading another user's `isPublic == false` channel -> DENIED.
10. **Invalid Layout Pattern Block**: Updating `layoutPattern` to `["song", "virus"]` -> DENIED by `hasOnly(['song', 'talk', 'ad_break'])`.
11. **Timestamp Forgery**: Creating a channel with backdated `createdAt` -> DENIED (`createdAt == request.time`).
12. **Email Spoof**: Admin email claim with `email_verified: false` -> DENIED by `isVerified()`.
