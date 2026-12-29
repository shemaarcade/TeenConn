# TeenConnect Security Specification (Phase 0)

## Data Invariants
1. User PII (email, birth year, cookie preferences, notification prefs) lives strictly inside `/users/{userId}/private/{docId}` readable/writable only by `userId` or verified admin.
2. Admin privileges derive exclusively from verified email `mireilleineza0@gmail.com` (`email_verified == true`) or existence of `/admins/{uid}`. Users can never self-assign admin roles or `isVerified` status.
3. Each user may cast at most one vote per Face-Off at `/faceoffs/{faceoffId}/votes/{uid}` keyed by `request.auth.uid`, and Face-Off options are immutable once created.
4. Posts, reels, stories, moods, comments, memories, and AI threads require `authorId`/`ownerId == request.auth.uid` on create and keep ownership immutable on update.
5. Private memories (`/users/{userId}/memories`), bookmarks (`/users/{userId}/bookmarks`), and Ask Vox AI threads (`/users/{userId}/aiThreads`) are readable and writable solely by `userId`.
6. Conversation messages are accessible only to UIDs present in the parent conversation's `memberIds`.
7. Notifications are listable/readable strictly where `recipientId == request.auth.uid` (or admin).
8. Reports are creatable by authenticated users for themselves (`reporterId == request.auth.uid`) and readable/managed only by admins/moderators.

## Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/private/info`.
2. User Bob reading `/users/alice/private/info`.
3. User Bob creating `/admins/bob` with `{ role: "super_admin" }`.
4. User Bob updating `/users/bob` to inject `{ isVerified: true, status: "active" }`.
5. Spoofed token `{ email: "mireilleineza0@gmail.com", email_verified: false }` updating `/platformSettings/global`.
6. User Bob creating a post with `authorId: "alice"`.
7. User Bob adding a shadow field `{ ghostFlag: true }` on post creation.
8. User Bob casting a duplicate vote at `/faceoffs/fo1/votes/alice`.
9. User Bob altering `options` on `/faceoffs/fo1` after creation.
10. User Bob reading `/users/alice/memories/m1` or `/users/alice/aiThreads/t1`.
11. User Eve (non-member) reading `/conversations/c1/messages/m1`.
12. User Bob deleting `/auditLogs/log1` or updating `/platformSettings/global`.
