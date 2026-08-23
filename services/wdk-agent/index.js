// services/wdk-agent/index.js
import { Wdk } from '@tetherto/wdk'; 

const RPC_URL = process.env.WDK_RPC_URL;
const WEBHOOK_URL = process.env.BACKEND_WEBHOOK_URL;
const POLLING_INTERVAL = 5000; 
const MOCK_WDK = process.env.MOCK_WDK === 'true';

console.log(" Iniciando Agente WDK de Tether");

async function startAgent() {
    try {
        console.log(`Conectando a la red mediante: ${RPC_URL}`);
        console.log(`Modo Mock WDK: ${MOCK_WDK ? 'ACTIVADO (Simulación)' : 'DESACTIVADO (Real)'}`);

        setInterval(async () => {
            console.log("Buscando nuevas transacciones...");
            
            if (MOCK_WDK) {
                const mockPayment = {
                    order_id: "ORD-123", 
                    product_id: "PRENDA-023",
                    amount: "15",
                    tx_hash: `0xabc123simulacion_${Date.now()}`,
                    token_id: "USDT",
                    timestamp: new Date().toISOString(),
                    buyer_wallet: "0xCompradorPrueba..."
                };

                await notificarBackend(mockPayment);
            } else {
                // Camino Real: Misión del track
                console.log(" [TODO] Aquí consultaremos la blockchain con la librería WDK...");
            }

        }, POLLING_INTERVAL);

    } catch (error) {
        console.error(" Error al iniciar el agente:", error);
    }
}

async function notificarBackend(paymentData) {
    try {
        const response = await fetch(WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(paymentData)
        });
        
        if (response.ok) {
            console.log(` Pago notificado al backend: ${paymentData.tx_hash}`);
        } else {
            console.error(" El backend rechazó la notificación.");
        }
    } catch (error) {
        console.error(" Error de conexión con el backend de Karen:", error.message);
    }
}

startAgent();