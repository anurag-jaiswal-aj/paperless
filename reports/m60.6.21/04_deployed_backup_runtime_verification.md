# M60.6.21 — Deployed Backup Runtime Verification

- **Container**: `/paperless-backup-1` (`691d91aadd08b97813a9fa38d2013ef7c9147ea3500d2ee2f28ab57b5dced9a3`, `running`)
- **Image**: `sha256:0ca541b99e768672e3946101085b0afe68279b2f26b0a16495407ad9eb5c26ab` (created `2026-12-05T09:50:54Z`)
- **Deployed `/backup/scripts/backup.mjs` SHA-256**: `33446922b3230b85a9523af583b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`
- **Local `backup/scripts/backup.mjs` SHA-256**: `87a42e6020bb883c19145d2b34f0ba6acaa62003acd86668de058cbffbe4d675`
- **Finding**: **MISMATCH — STALE BACKUP RUNTIME**. The deployed `paperless-backup-1` image does not contain M60.6.17 or M60.6.20.
