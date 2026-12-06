# M62.0 — Decisions Required

1. **Personal Default Workspaces:** *Recommendation:* Auto-provision one personal `Workspace` (`isPersonal: true`) per user via migration and on registration, so all forms live in a workspace uniformly.
2. **Role Granularity:** *Recommendation:* 4-tier hierarchy (`owner > admin > editor > viewer`); defer per-form custom ACLs until post-M62.
3. **Public Form URLs:** *Recommendation:* Keep `/form/:id` unchanged (no workspace slug in public URLs) for 100% backward compatibility.
