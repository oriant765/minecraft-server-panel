# Exaroton browser worker

This isolated Playwright worker is intentionally limited to login verification for the dedicated test server `w7JWUlYg9Luu5cCW`.

## Deploy on Railway

1. Create a Railway project and deploy this repository from the `experiment/world-generation` branch.
2. Set the service root/build context to the repository root; the Dockerfile is `automation/Dockerfile`.
3. Add variables `AUTOMATION_API_KEY`, `EXAROTON_USERNAME`, and `EXAROTON_PASSWORD`. Use a newly rotated test-account session/password; never reuse cookies or tokens previously pasted into chat.
4. Generate a public HTTPS domain. Health check is `/health`.
5. Add the Railway domain and the same API key to the Vercel Preview environment as `EXAROTON_BROWSER_WORKER_URL` and `EXAROTON_BROWSER_WORKER_KEY`.

The worker does not expose credentials, cookies, browser storage, or screenshots. It stops for CAPTCHA or additional verification. It does not generate, delete, restore, or modify any world. Login state is held in memory and is lost on restart.

## Local

```sh
cd automation
cp .env.example .env
npm install
npm start
```
