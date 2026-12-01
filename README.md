# fiapx-notification-service

Consumidor de notificações do **FIAP X Video Processor**: réplica de contato (`user.registered`) e e-mail de falha (`video.failed`) via SES (homolog) ou SMTP/Mailpit (local).

Documentação canônica: [`dinhogt/fiapx-video-service/docs`](https://github.com/dinhogt/fiapx-video-service/tree/develop/docs).

## O que faz

- Consome SQS `user-contacts` → upsert em `notification.user_contacts` (D18)
- Consome SQS `notifications` → busca contato → `EmailSender` → audit em `notification.notifications` (ADR-012)
- Contato ausente: erro e retry (VT 30 s, até DLQ)
- Duplicata de `video.failed`: um único e-mail (inbox + AC-61)
- HTTP só operacional: `/health/live`, `/health/ready`, `/metrics` (porta host `3004`)

## Pré-requisitos

- Node 22 + corepack (yarn 4)
- Docker Compose do `fiapx-video-service` (Postgres, LocalStack, Mailpit)
- Workspace local `packages/contracts` (`@dinhogt/fiapx-contracts`)

## Como rodar (local)

```bash
cd ../fiapx-video-service && make up

cd ../fiapx-notification-service
cp .env.example .env
corepack enable
yarn install
yarn prisma:migrate:deploy
yarn start
# health em http://localhost:3004/health/live
```

Compose multi-repo (profile `apps`) também sobe este serviço via `../fiapx-notification-service`.

## Variáveis principais

| Variável                                              | Descrição                                               |
| ----------------------------------------------------- | ------------------------------------------------------- |
| `DATABASE_URL`                                        | Postgres (`?schema=notification`, `connection_limit=3`) |
| `NOTIFICATIONS_QUEUE_URL` / `USER_CONTACTS_QUEUE_URL` | Filas SQS                                               |
| `EMAIL_PROVIDER`                                      | `smtp` (local) ou `ses` (homolog)                       |
| `EMAIL_FROM`                                          | Remetente (SES: verificado no sandbox)                  |
| `SMTP_HOST` / `SMTP_PORT`                             | Mailpit local (`1025`)                                  |
| `AWS_REGION` / `AWS_ENDPOINT`                         | SDK (LocalStack ou AWS)                                 |

Valores fictícios: [`.env.example`](.env.example).

## Testes e qualidade

```bash
yarn lint
yarn depcruise
yarn test          # unit
yarn test:int      # integration (compose ou Testcontainers)
yarn test:cov      # unit + int, gate ≥ 80%
yarn build
bash scripts/security-gate.sh
```

## Links

- Playbook: fase **F5** no repo canônico
- ADR-012 (notificação), ADR-004 (inbox), T-13 (escape de `fileName`)
- Spec: `docs/05-especificacao-tecnica.md` § B2/B4
