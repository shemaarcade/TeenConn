# TeenConnect Storage & Persistence Architecture

This document explains how **teenConn / TeenConnect** persists user accounts, sessions, posts, reels, stories, messages, and uploaded media safely — both in the current runtime environment and when scaling to Google Firebase Cloud production storage.

## 1. Current Active Storage (Safe Local Store + Media Disk)
Because Google AI Studio Starter-Tier hosted projects do not permit server-side `firebase-admin` IAM writes, TeenConnect persists all data atomically in:
- **Database**: `data/teenconn-db.json` (written via atomic temp-file + rename in `saveDB()` so crashes cannot corrupt existing accounts).
- **Uploaded Media**: `uploads/` (verified by file signature checks and served through `/uploads` with clean 404 handling).
- **Safety Rule**: All migrations in `migrateDB()` are strictly additive and idempotent. Existing user accounts (including `shema_006`) and their content are preserved across upgrades and restarts.

## 2. Content Retention & Privacy Policy
| Content Type | Visibility & Persistence | Expiry / Delete Behavior |
|---|---|---|
| **Accounts & Sessions** | Stored in `accounts[]` and `sessions[]` with salted `scrypt` password hashes and `scrypt` security answer hashes. | Logout revokes session server-side; Lock App keeps session locked until password entry. |
| **Posts & Reels** | Stored permanently with `authorId`, `likesCount`, `likedBy`, `savedBy`, `comments`, `mediaUrl`. | Owner or Admin can delete. Respects `blockedIds` and `isPrivate` accounts. |
| **Stories (Daily Drops)** | Public active stories remain visible for `storageConfig.storyExpiryHours` (default **24 hours**). | Auto-transitions to `status: 'archived'` when `storyArchiveEnabled` is ON (default). Archived stories are private and visible **only to the owner** under **Profile → Archive** (or Admin). |
| **Direct Messages** | Stored inside `conversations[]` with sender metadata, attachments, read receipts, and call logs. | Never read or analyzed by search or personalized feed recommendations. |
| **Engagement Signals** | Lightweight category/author weights (`likedCategories`, `watchedReelCategories`, `savedCategories`, `sharedCategories`). | Controlled by user privacy toggle (`personalizationEnabled`) and resettable anytime from Settings → Privacy. |

## 3. Production Cloud Migration Plan (Firebase Firestore + Cloud Storage)
When deploying to a full GCP/Firebase project with billing/IAM enabled:
1. **Firestore Documents (`firestore.rules` & `firebase-blueprint.json`)**:
   - Store structured metadata only (`users`, `sessions`, `posts`, `reels`, `stories`, `conversations`, `communities`, `auditLogs`, `settings`).
   - **Never store base64 images/videos directly inside Firestore documents** (1 MiB document limit + high read cost).
2. **Firebase Cloud Storage (`storage.rules`)**:
   - Store uploaded images, videos, avatars, and voice notes under scoped paths:
     - `/avatars/{uid}/{fileName}`
     - `/posts/{uid}/{postId}/{fileName}`
     - `/stories/{uid}/{storyId}/{fileName}`
     - `/messages/{conversationId}/{fileName}`
   - Save only the resulting download URL/object path inside Firestore documents.
3. **Backup & Disaster Recovery**:
   - Run automated daily snapshots of `data/teenconn-db.json` (or Firestore scheduled exports) and `uploads/` (or Cloud Storage versioning).
   - Never commit `data/`, `uploads/`, or `backups/` to Git or include them in ZIP source exports.
