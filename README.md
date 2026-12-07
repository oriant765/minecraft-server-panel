# minecraft-server-panel

## Panel login

Set `PANEL_PASSWORD_HASH` to a scrypt hash, not a plaintext password. Generate one locally:

```bash
node -e "const c=require('crypto'); const s=c.randomBytes(16).toString('hex'); console.log(s+':'+c.scryptSync(process.argv[1],s,64).toString('hex'))" "choose-a-long-password"
```

Also set a random `APP_SESSION_SECRET` of at least 32 characters. Use HTTPS in deployment. The session cookie is HTTP-only, Secure in production, and SameSite=Strict.

## Exaroton setup

Generate an API token in your exaroton account settings and set it as `EXAROTON_API_TOKEN` in the deployment's secret manager. The app resolves the server by the exact configured hostname and checks that any saved server ID matches it. Link a cloud backup account to the server in the exaroton website before using backups.

The official API documents start/stop, status, logs, commands, backups, and WebSocket console streaming. World reset is deliberately not enabled yet: deleting world/player data requires additional verification of the server's file-tree behavior and a tested recovery workflow.
