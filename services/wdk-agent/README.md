# WDK Agent — "¡Mío!"

Agente de pagos (dupla WDK/Infra — Mateo y Leandro). Escucha pagos en
USD₮ sobre la testnet Sepolia usando el WDK de Tether y, cuando detecta
una transacción, le avisa al backend vía webhook con un hash de reserva
(`reservation_hash`) que ata orden + producto + wallet + tx.

## Setup

```bash
cd services/wdk-agent
npm install
cp .env.example .env   # completar valores reales
node index.js
```

## Configuración (`.env`)

| Variable | Qué es |
|---|---|
| `WDK_RPC_URL` | URL RPC de Pimlico o Candide para Sepolia |
| `BACKEND_WEBHOOK_URL` | Webhook del backend (`/api/webhooks/payment`) |
| `MOCK_WDK` | `true` = pagos simulados cada 5s, `false` = consulta la blockchain real |
| `WDK_TESTNET_PRIVATE_KEY` | Seed phrase de la wallet de Sepolia (solo testnet) |

El `.env` real nunca se versiona. Usar únicamente seeds de prueba sin
fondos reales.
