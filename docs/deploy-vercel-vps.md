# Deploying on Vercel + a Bluehost VPS

The shape:

| Where | What |
|---|---|
| **Vercel** | The web app (`apps/web`) and the landing page (`apps/landing`) |
| **Bluehost VPS, Singapore, 2 vCPU / 4 GB** | The render worker and Redis, with Docker Compose (`infra/vps`) |
| **Neon, Singapore** | Postgres, unchanged |
| **Google Cloud Storage** | Uploads and renders, unchanged |

Vercel's functions run in Singapore (`apps/web/vercel.json`), so the app, the database, Redis
and the worker are all in one region.

Redis has two doors. The worker uses a plain one inside Docker that the internet cannot see.
Vercel uses an encrypted one on port 6380 that needs a password. Postgres stays the record;
Redis is only the queue (docs/deployment.md §1).

Commands below are run on the VPS unless they say "on your machine". Replace anything in
`<angle brackets>`.

---

## 1. Buy the VPS

On Bluehost, choose the VPS with **2 vCPU and 4 GB RAM**, and at checkout:

- **Data centre: Singapore.** Check the order page says so before paying. If Singapore is not
  offered, stop here: the database is in Singapore, and a server far from it makes the app
  slow.
- **Operating system: Ubuntu 24.04 LTS.** If only AlmaLinux or Rocky is offered, the steps
  are the same apart from the package commands; ask before continuing.
- **No control panel** (no cPanel/WHM). It costs extra and uses memory the worker needs.
- **Self-managed / root access.** You need root to install Docker.
- If it asks for an **SSH key**, paste your public key (step 2.1). Otherwise note the root
  password it gives you; you will turn password login off in step 2.

Write down the server's **public IP address**.

## 2. First login and hardening

### 2.1 An SSH key (on your machine, once)

```powershell
ssh-keygen -t ed25519 -C "lumex-vps"
```

Your public key is in `C:\Users\<you>\.ssh\id_ed25519.pub`.

### 2.2 A user for yourself

```bash
ssh root@<ip>
adduser lumex
usermod -aG sudo lumex
mkdir -p /home/lumex/.ssh
nano /home/lumex/.ssh/authorized_keys      # paste the contents of id_ed25519.pub
chown -R lumex:lumex /home/lumex/.ssh
chmod 700 /home/lumex/.ssh && chmod 600 /home/lumex/.ssh/authorized_keys
```

Open a **second** terminal and check `ssh lumex@<ip>` works before going on.

### 2.3 Turn off password and root login

```bash
sudo nano /etc/ssh/sshd_config
```

Set:

```
PermitRootLogin no
PasswordAuthentication no
```

```bash
sudo systemctl restart ssh
```

### 2.4 Updates, swap, firewall

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install unattended-upgrades git ufw
sudo dpkg-reconfigure -plow unattended-upgrades

# 2 GB of swap as a safety net for long renders
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system

# SSH, port 80 for certificate renewals, 6380 for Redis over TLS. Nothing else.
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 6380/tcp
sudo ufw enable
```

Bluehost may also have a firewall in its own panel. If so, open the same three ports there.

## 3. Docker

Docker's own repository (from docs.docker.com, "Install Docker Engine on Ubuntu"):

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update
sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker lumex
```

Log out and back in, then check `docker compose version` prints a version.

## 4. The code on the server

The server reads the repository with a **read-only deploy key**, so it can pull but never push.

```bash
sudo mkdir -p /opt/lumex/secrets && sudo chown -R lumex:lumex /opt/lumex
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "lumex-vps-deploy"
cat ~/.ssh/github_deploy.pub
```

On GitHub: the repository → **Settings → Deploy keys → Add deploy key**. Paste the key and
leave **Allow write access** unticked.

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_deploy
EOF
git clone git@github.com:<owner>/<repo>.git /opt/lumex/app
chmod +x /opt/lumex/app/infra/vps/*.sh
```

The server deploys `main`. To deploy another branch, set `DEPLOY_BRANCH`, for example
`DEPLOY_BRANCH=feat/video-captions /opt/lumex/app/infra/vps/deploy.sh`.

## 5. A certificate for Redis

Vercel connects to Redis over TLS, so Redis needs a certificate for a hostname.

- **With a domain:** add a DNS **A record** `redis.<yourdomain>` → `<ip>`, and use
  `redis.<yourdomain>` below.
- **Without one yet:** use the hostname Bluehost gave the server (shown under the plan name,
  for example `lhk.vbj.mybluehost.me`), once `nslookup` shows it points at the server's IP.
  Failing that, `<ip-with-dashes>.sslip.io`, for example `203-0-113-5.sslip.io`.
  It points at your IP with no setup. Move to your own subdomain once you have a domain.

```bash
echo "<redis host>" > /opt/lumex/redis-host
sudo apt -y install certbot
sudo certbot certonly --standalone -d "$(cat /opt/lumex/redis-host)" --agree-tos -m <your email> --no-eff-email
sudo cp /opt/lumex/app/infra/vps/renew-hook.sh /etc/letsencrypt/renewal-hooks/deploy/lumex-redis.sh
sudo /etc/letsencrypt/renewal-hooks/deploy/lumex-redis.sh
sudo certbot renew --dry-run
```

Certbot renews the certificate on its own every couple of months, and the hook restarts Redis
to load it.

## 6. Secrets

### 6.1 Redis password

```bash
openssl rand -hex 32
cp /opt/lumex/app/infra/vps/users.acl.example /opt/lumex/secrets/users.acl
nano /opt/lumex/secrets/users.acl         # replace CHANGE_ME with the password
sudo chown 999:999 /opt/lumex/secrets/users.acl && sudo chmod 600 /opt/lumex/secrets/users.acl
```

Keep the password in your password manager. It goes into the worker's file below and into
Vercel.

### 6.2 Production keys, generated once (on your machine)

New ones for production; never reuse the ones from your `.env`.

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

That is `AUTH_SECRET`, for Vercel only.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

That is `TOKEN_ENCRYPTION_KEY`, for Vercel **and** the worker. Store both in your password
manager: losing `TOKEN_ENCRYPTION_KEY` means every user has to reconnect their accounts.

### 6.3 The worker's environment

```bash
cp /opt/lumex/app/infra/vps/worker.env.example /opt/lumex/worker.env
chmod 600 /opt/lumex/worker.env
nano /opt/lumex/worker.env
```

Fill in every empty value, and the Redis password in `REDIS_URL`. The comments say which
values must match Vercel.

## 7. Start the worker and Redis

Create the database tables and the catalog first, from inside the worker's image, against the
`DATABASE_URL` in `worker.env` (make sure that is the production database):

```bash
cd /opt/lumex/app/infra/vps
docker compose build worker
docker compose run --rm worker pnpm db:migrate
docker compose run --rm -e SEED_OWNER_EMAIL=<your email> worker pnpm db:seed
```

Then start both:

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f worker
```

The worker logs `worker started` when it is taking jobs. The first build takes a few minutes.

Check Redis answers over TLS from **your machine**. Any Redis client with TLS works, for
example `redis-cli`:

```bash
redis-cli --tls -h <redis host> -p 6380 --user lumex --pass <password> ping
```

It should answer `PONG`. Without the password it should refuse.

## 8. The database (on your machine, once)

Point at the **production** Neon database, not the one in your `.env`:

```bash
DATABASE_URL="<production neon url>" pnpm db:migrate
```

```bash
DATABASE_URL="<production neon url>" SEED_OWNER_EMAIL="<you@yourdomain>" pnpm db:seed
```

Run `db:migrate` again before deploying any change that adds a migration.

## 9. Vercel: the web app

New Project → import the repository. Use the settings in docs/deployment.md §2.4: root
directory `apps/web` with "Include source files outside of the Root Directory" ticked, the
install and build commands, Node 24, and `ENABLE_EXPERIMENTAL_COREPACK=1`.

`apps/web/vercel.json` already pins functions to Singapore (`sin1`).

Environment variables, under Production:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `LOG_LEVEL` | `info` |
| `DATABASE_URL` | same as the worker |
| `REDIS_URL` | `rediss://lumex:<password>@<redis host>:6380` (two s's, port 6380) |
| `AUTH_SECRET` | from 6.2 |
| `TOKEN_ENCRYPTION_KEY` | same as the worker |
| `APP_URL` | the Vercel URL or your domain, exactly, with no trailing slash |
| `PROVIDERS`, `MODERATION`, `PUBLISHING` | same as the worker |
| `GCS_BUCKET`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CREDENTIALS_B64` | same as the worker |
| `RESEND_API_KEY` or `SMTP_URL`, and `EMAIL_FROM` | your mail service |
| `INSTAGRAM_*`, `LINKEDIN_*` | if set on the worker |

Deploy, then on your machine:

```bash
curl -s https://<app url>/api/health
```

It should answer `{"ok":true,"service":"web",...}`.

**Plan:** Vercel's free Hobby plan is for non-commercial use. Move to Pro before charging
customers.

## 10. Vercel: the landing page

A second Vercel project from the same repository:

| Setting | Value |
|---|---|
| Root Directory | `apps/landing`, with "Include source files outside of the Root Directory" ticked |
| Install Command | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm turbo run build --filter=@cgp/landing` |
| Node.js version | 24 |
| Environment variable | `ENABLE_EXPERIMENTAL_COREPACK=1` |

It needs no other variables.

## 11. End-to-end check

1. Sign in on the app. The link arrives by email.
2. Generate something small in the Studio. The ledger should move, and on the VPS
   `docker compose logs -f worker` should show the job.
3. Upload a short video under Captions and burn captions in. That is the heaviest job, so
   watch the memory while it runs:

```bash
docker stats --no-stream
```

The worker should stay under its 3 GB limit.

## 12. Day to day

| Task | How |
|---|---|
| Deploy the web or landing page | Push to `main`; Vercel deploys on its own |
| Deploy the worker | `ssh lumex@<ip>`, then `/opt/lumex/app/infra/vps/deploy.sh` |
| Worker logs | `cd /opt/lumex/app/infra/vps && docker compose logs -f worker` |
| Restart everything | `docker compose restart` in the same folder |
| After a reboot | Nothing to do; both containers restart on their own |
| Disk space | `df -h` and `docker system df`; `docker image prune -f` frees old builds |

Backups: Redis holds only queued work and is saved to disk. A lost Redis loses jobs that were
waiting, and Postgres still has their record. Back up Neon (Neon's own branching and history),
not the VPS.

Worth adding soon: a free uptime check (for example UptimeRobot) on `https://<app url>/api/health`.
