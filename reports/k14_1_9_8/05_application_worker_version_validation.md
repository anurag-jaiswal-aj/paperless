# 05 — Application and Worker Version Validation

`parseReleaseVersion` and `isVersionAtLeast(version, [14, 1, 7])` parse `K.<major>.<minor>.<patch>[.<build>]` and reject `< K.14.1.7`, invalid strings, duplicate `instanceId`s, and non-`running` instances.
