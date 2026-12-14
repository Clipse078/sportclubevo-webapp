# Consent public route validation — 15 December 2026

The public route package at 79d73c7 passed 186 native checks, 32 consent database checks, all 71 scoped UI tests, Prisma validation/generation and scoped TypeScript. Route lifecycle and design-system governance also passed. The sole failing CI step was React's prohibition of a synchronous state update in the invitation-entry effect. bde1f39 moves transport startup into an asynchronous browser callback while removing the fragment synchronously before any request.

The authenticated browser could inspect the deployment despite the Vercel connection's missing team grant. Deployment 7HzYdgtCfE8RdchXt5Lr9VgNkfqg compiled successfully, then its full TypeScript worker exhausted the explicit 8192 MB V8 old-space budget. The deployment reported an existing 16 GB, 8-vCPU build machine. No application type error was shown before the heap failure.

The build command now allows 12288 MB of old-space within that existing machine. Full Next.js TypeScript checking remains enabled, the production tsconfig is unchanged, and no paid build-machine configuration is changed. This is a targeted capacity correction based on the observed V8 limit; the replacement deployment still needs verification. It is not evidence of a runtime-performance improvement or completed deployed acceptance.

Vercel access remains unresolved: deployment API returns 403 for the known MD's projects scope, and authorize_team_access returns Team not found for both its ID and slug. Browser read access works. No shared migration, isolated database provisioning, live collection, real email or campaign was performed.
